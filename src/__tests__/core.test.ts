// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { createTracker, type DeliveryRequest } from '../core'

afterEach(() => vi.useRealTimers())

it('T1: isolates destinations and instances, freezing context, properties and time at acceptance', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10)
    let url = '/original'
    const requests: DeliveryRequest[] = []
    const deps = {
        context: () => ({ url }),
        transport: async (request: DeliveryRequest) => { requests.push(request) },
    }
    const config = { trackUrl: '/s', batchTrackUrl: '/batch' }
    const first = createTracker(config, deps)
    const second = createTracker(config, deps)
    const product = { id: 'business', nested: { value: 1 } }
    const accepted = first.track('A', product, { destination: '/a' })
    first.track('B', {}, { destination: '/b' })
    first.track('C', {}, { destination: '/a' })
    second.track('D', {}, { destination: '/a' })
    product.nested.value = 9
    url = '/next'
    vi.setSystemTime(500)
    await first.flush()
    expect(requests.map(r => [r.destination, r.events.map(e => e.eventName)])).toEqual([
        ['/a', ['A', 'C']], ['/b', ['B']],
    ])
    expect(accepted).toEqual({ accepted: true, eventId: requests[0].events[0].eventId })
    expect(requests[0].events[0].eventId).not.toBe('business')
    expect(requests[0].sentAt).toBe(500)
    expect(JSON.parse(requests[0].body).tracks[0]).toEqual({
        eventName: 'A', eventId: requests[0].events[0].eventId,
        id: 'business', nested: { value: 1 }, url: '/original', timestamp: 10,
    })
    await second.flush()
    expect(requests[2].events.map(e => e.eventName)).toEqual(['D'])
})

it('keeps the last-event debounce and the optional first-event deadline independent per destination', async () => {
    vi.useFakeTimers()
    const transport = vi.fn(async () => {})
    const tracker = createTracker({
        trackUrl: '/s', batchTrackUrl: '/b', batchConfig: { batchInterval: 1000, maxWait: 1500 },
    }, { transport })
    tracker.track('A')
    await vi.advanceTimersByTimeAsync(800)
    tracker.track('B')
    tracker.track('C', {}, { destination: '/c' })
    await vi.advanceTimersByTimeAsync(699)
    expect(transport).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport).toHaveBeenCalledWith(expect.objectContaining({ destination: '/b' }))
    await vi.advanceTimersByTimeAsync(300)
    expect(transport).toHaveBeenCalledTimes(2)
})

it('uses UTF-8 bytes for the whole batch envelope and rejects an oversized item', async () => {
    const clock = { now: () => 1, setTimeout, clearTimeout }
    const requests: DeliveryRequest[] = []
    const body = JSON.stringify({ tracks: [{ label: '中文', eventName: 'A', eventId: 'id-A', timestamp: 1 }] })
    const maxBytes = Buffer.byteLength(body)
    const tracker = createTracker({ trackUrl: '/s', batchTrackUrl: '/b', batchConfig: { maxBytes } },
        { clock, createId: name => 'id-' + name, transport: async r => { requests.push(r) } })
    for (const name of ['A', 'B']) expect(tracker.track(name, { label: '中文' }).accepted).toBe(true)
    expect(tracker.track('C', { label: '中文！' })).toEqual({ accepted: false, reason: 'invalid' })
    await tracker.flush()
    expect(requests.map(r => Buffer.byteLength(r.body))).toEqual([maxBytes, maxBytes])
    expect(requests[0].body).toBe(body)
})

it('T2: retries a transient failure with unchanged identity, original route and time, then terminates a rejection', async () => {
    vi.useFakeTimers()
    const onDiagnostic = vi.fn()
    const requests: DeliveryRequest[] = []
    const tracker = createTracker({ trackUrl: '/s' }, {
        createId: () => 'internal',
        onDiagnostic,
        transport: async r => {
            requests.push(r)
            if (requests.length === 1) throw new Error('response lost')
            return 'rejected'
        },
    })
    tracker.track('A', { id: 'user' }, { destination: '/custom' })
    await tracker.flush()
    await tracker.retry()
    expect(requests).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    await tracker.retry()
    await tracker.retry(true)
    expect(requests).toHaveLength(2)
    expect(requests[1].events).toEqual(requests[0].events)
    expect(requests[1].destination).toBe('/custom')
    expect(onDiagnostic).toHaveBeenCalledWith('rejected', 'internal')
})

it('T3: reports storage degradation, overflow, invalid data and exhaustion without breaking delivery', async () => {
    const onDiagnostic = vi.fn()
    const unavailable = () => { throw new Error('quota') }
    const transport = vi.fn(async () => 'retry' as const)
    const tracker = createTracker({ trackUrl: '/s', maxFailures: 1, maxPending: 1, retryConfig: { maxRetryTimes: 1 } }, {
        transport, storage: { list: () => [], put: unavailable, remove: unavailable },
        createId: name => name, onDiagnostic,
    })
    expect(tracker.track(' ')).toEqual({ accepted: false, reason: 'invalid' })
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(tracker.track('bad', cyclic).accepted).toBe(false)
    tracker.track('A')
    expect(tracker.track('too soon')).toEqual({ accepted: false, reason: 'full' })
    await tracker.flush()
    tracker.track('B')
    await tracker.flush()
    await tracker.retry(true)
    await tracker.retry(true)
    expect(transport).toHaveBeenCalledTimes(3)
    expect(onDiagnostic).toHaveBeenCalledWith('storage')
    expect(onDiagnostic).toHaveBeenCalledWith('evicted', 'A')
    expect(onDiagnostic).toHaveBeenCalledWith('exhausted', 'B')
})

it('T4: suspends pending work, resumes without rerouting and makes destruction final', async () => {
    vi.useFakeTimers()
    const transport = vi.fn(async () => {})
    const tracker = createTracker({ trackUrl: '/s', batchTrackUrl: '/b' }, { transport })
    tracker.track('queued')
    tracker.setEnabled(false)
    expect(tracker.track('ignored')).toEqual({ accepted: false, reason: 'disabled' })
    await tracker.flush()
    await vi.advanceTimersByTimeAsync(10000)
    expect(transport).not.toHaveBeenCalled()
    tracker.setEnabled(true)
    await tracker.flush()
    expect(transport).toHaveBeenCalledTimes(1)
    tracker.track('pending')
    await tracker.destroy()
    await tracker.destroy()
    tracker.setEnabled(true)
    expect(tracker.track('late')).toEqual({ accepted: false, reason: 'destroyed' })
    await vi.runAllTimersAsync()
    expect(transport).toHaveBeenCalledTimes(1)
})

it('T4: checks the switch before each byte-limited chunk, retaining unsent items', async () => {
    const names: string[] = []
    const tracker = createTracker({ trackUrl: '/s', batchTrackUrl: '/b', batchConfig: { maxBytes: 80 } }, {
        createId: name => name,
        transport: async ({ events }) => {
            names.push(...events.map(e => e.eventName))
            tracker.setEnabled(false)
        },
    })
    tracker.track('A')
    tracker.track('B')
    await tracker.flush()
    expect(names).toEqual(['A'])
    tracker.setEnabled(true)
    await tracker.flush()
    expect(names).toEqual(['A', 'B'])
})

it('T4: disabling during a forced retry keeps subsequent failures for recovery', async () => {
    let online = false
    const attempts: string[] = []
    const tracker = createTracker({ trackUrl: '/s' }, {
        transport: async ({ events }) => {
            if (!online) throw new Error('offline')
            attempts.push(events[0].eventName)
            tracker.setEnabled(false)
        },
    })
    tracker.track('A')
    tracker.track('B')
    await tracker.flush()
    online = true
    await tracker.retry(true)
    await tracker.retry(true)
    expect(attempts).toEqual(['A'])
    tracker.setEnabled(true)
    await tracker.retry(true)
    expect(attempts).toEqual(['A', 'B'])
})

it('T3: a failed retry of an evicted record cannot evict a more recent failure', async () => {
    let finish!: (result: 'retry') => void
    const attempts: string[] = []
    const tracker = createTracker({ trackUrl: '/track', maxFailures: 1 }, {
        transport: async ({ events }) => {
            attempts.push(events[0].eventName)
            if (attempts.length === 2) return new Promise<'retry'>(resolve => { finish = resolve })
            return 'retry'
        },
    })
    tracker.track('A')
    await tracker.flush()
    const retry = tracker.retry(true)
    tracker.track('B')
    await Promise.resolve()
    finish('retry')
    await retry
    await tracker.retry(true)
    expect(attempts).toEqual(['A', 'A', 'B', 'B'])
})
