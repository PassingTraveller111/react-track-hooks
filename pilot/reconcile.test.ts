import { expect, it, vi } from 'vitest'
import { compareMarkup, reconcile } from './reconcile.mjs'
import { createReceiver } from './receiver.mjs'

it('locates missing, duplicate, unexpected, mistimed, mistyped and misrouted events separately', () => {
    const rows = ['A', 'B', 'C', 'D', 'E'].map(eventName => ({
        caseId: 'test', destination: '/a', event: { eventName, timestamp: 1, position: 1 },
    }))
    const [a, b, c, d, e] = rows
    const diff = reconcile(rows, [a, a, { ...c, event: { ...c.event, position: '1' } },
        { ...d, destination: '/b' }, { ...e, event: { ...e.event, timestamp: 0 } },
        { ...b, event: { ...b.event, eventName: 'X' } }])
    expect(diff.map(d => [d.kind, d.field])).toEqual([
        ['duplicate', ''], ['field', 'position'], ['target', 'destination'], ['time', 'timestamp'],
        ['unexpected', ''], ['missing', undefined],
    ])
    expect(diff.at(-1)!.id).toContain('"B"')
})

it('distinguishes a 503, delayed acknowledgement and lost acknowledgement, deduplicating only explicit IDs', async () => {
    vi.useFakeTimers()
    const server = createReceiver({ 1: { status: 503 }, 2: { drop: true }, 3: { delay: 100 } })
    const request = { caseId: 'T2', destination: '/a', body: { tracks: [{ eventName: 'A', eventId: 'id' }] } }
    expect(await server.accept(request)).toBe(503)
    expect(server.written).toHaveLength(0)
    await expect(server.accept(request)).rejects.toThrow('ack lost')
    const ack = vi.fn()
    const delayed = server.accept(request).then(ack)
    await vi.advanceTimersByTimeAsync(99)
    expect(ack).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await delayed
    expect(ack).toHaveBeenCalledWith(200)
    expect(server.received).toHaveLength(3)
    expect(server.written).toHaveLength(1)
})

it('compares markup without inventing click ordinals or coercing malformed positions', () => {
    const events = [
        { caseId: 'C1', event: { eventName: 'trial_click', id: 'cta', timestamp: 10 } },
        { caseId: 'C1', event: { eventName: 'trial_click', id: 'cta', timestamp: 11 } },
        { caseId: 'E1', event: { eventName: 'card_exposure', id: 'A', position: '1x' } },
    ]
    const rows = compareMarkup(events, [{ caseId: 'C1', at: 10, action: 2 }])
    expect(rows[0].event).toMatchObject({ buttonId: 'cta', action: 2 })
    expect(rows[1].event.action).toBeUndefined()
    expect(rows[2].event.position).toBeNull()
    expect(events[0].event).not.toHaveProperty('action')
})
