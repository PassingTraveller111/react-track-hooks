// @vitest-environment node
import { expect, it } from 'vitest'
import { createTracker } from '../core'
import { createReceiver } from '../../pilot/receiver.mjs'

it.each([false, true])('T2: the default body preserves each event ID after ACK loss (batch=%s)', async batch => {
    const receiver = createReceiver({ 1: { drop: true } })
    const tracker = createTracker({ trackUrl: '/track', enableBatch: batch }, {
        context: () => ({ eventId: 'not-the-sdk-id' }),
        transport: async ({ destination, body }) => {
            await receiver.accept({ caseId: 'T2', destination, body: JSON.parse(body) })
        },
    })
    const ids = Array.from({ length: batch ? 10 : 1 }, () => {
        const result = tracker.track('trial_success', { id: 'business', eventId: 'overridden' })
        if (!result.accepted) throw new Error(result.reason)
        return result.eventId
    })
    await tracker.flush()
    await tracker.retry(true)
    await tracker.retry(true)
    expect(new Set(ids).size).toBe(ids.length)
    expect(receiver.received.map(r => r.event.eventId)).toEqual([...ids, ...ids])
    expect(receiver.received.every(r => r.event.id === 'business')).toBe(true)
    expect(receiver.written.map(r => r.event.eventId)).toEqual(ids)
})

it('T2: retries a 503 batch, then only the unconfirmed ID, with no second write after ACK loss', async () => {
    const receiver = createReceiver({ 1: { status: 503 }, 2: { reject: ['B'], omit: ['C'] } })
    const reasons: string[][] = []
    const attempts: string[][] = []
    const tracker = createTracker({ trackUrl: '/track', batchTrackUrl: '/batch' }, {
        createId: name => name,
        onDiagnostic: (reason, id) => reasons.push([reason, id!]),
        transport: async ({ events, destination, body }) => {
            attempts.push(events.map(e => e.eventId))
            const receipt = await receiver.accept({ caseId: 'T2', destination, body: { ...JSON.parse(body), receipt: true } })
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
