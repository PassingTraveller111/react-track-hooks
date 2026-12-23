// @vitest-environment node
import { expect, it } from 'vitest'
import { createTracker } from '../core'
import { createReceiver } from '../../pilot/receiver.mjs'

it.each([false, true])('T2: checks duplicate writes after ACK loss with eventId protocol = %s', async withId => {
    const receiver = createReceiver({ 1: { drop: true } })
    const tracker = createTracker({ trackUrl: '/track' }, {
        transport: async ({ destination, body, events }) => {
            const data = JSON.parse(body)
            if (withId) data.eventId = events[0].eventId
            await receiver.accept({ caseId: 'T2', destination, body: data })
        },
    })
    tracker.track('trial_success', { requestId: 'req-2' })
    await tracker.flush()
    await tracker.retry(true)
    expect(receiver.received).toHaveLength(2)
    expect(receiver.written).toHaveLength(withId ? 1 : 2)
})

it('T2: retries a 503 batch, then only the unconfirmed ID, with no second write after ACK loss', async () => {
    const receiver = createReceiver({ 1: { status: 503 }, 2: { reject: ['B'], omit: ['C'] } })
    const reasons: string[][] = []
    const attempts: string[][] = []
    const tracker = createTracker({ trackUrl: '/track', batchTrackUrl: '/batch' }, {
        createId: name => name,
        onDiagnostic: (reason, id) => reasons.push([reason, id!]),
        transport: async ({ events, destination }) => {
            attempts.push(events.map(e => e.eventId))
            const tracks = events.map(({ eventName, eventId, occurredAt }) => ({ eventName, eventId, timestamp: occurredAt }))
            const receipt = await receiver.accept({ caseId: 'T2', destination, body: { tracks, receipt: true } })
            return receipt === 503 ? 'retry' : receipt
        },
    })
    for (const id of ['A', 'B', 'C']) tracker.track(id)
    await tracker.flush()
    await tracker.retry(true)
    await tracker.retry(true)
    await tracker.retry(true)
    expect(attempts).toEqual([['A', 'B', 'C'], ['A', 'B', 'C'], ['C']])
    expect(reasons).toEqual([['rejected', 'B']])
    expect(receiver.written.map(r => r.event.eventId)).toEqual(['A', 'C'])
})
