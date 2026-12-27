import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBrowserTracker, type BrowserTracker, type BrowserTrackerConfig } from '../browser'
import { MockIntersectionObserver as Observer } from './setup'

const instances: BrowserTracker[] = []
const card = () => document.body.appendChild(document.createElement('article'))
const observer = () => Observer.instances.at(-1)!
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const rows = () => vi.mocked(fetch).mock.calls.flatMap(([, init]) => {
    const body = JSON.parse(String(init?.body))
    return body.tracks ?? [body]
})
function setup(config: Partial<BrowserTrackerConfig> = {}) {
    const tracker = createBrowserTracker({ trackUrl: '/track', pageViewId: 'first', ...config })
    instances.push(tracker)
    return tracker
}
function visibility(value: DocumentVisibilityState) {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
}
function show(target: Element, intersectionRatio: number, io = observer()) {
    io.trigger([{ target, intersectionRatio, isIntersecting: intersectionRatio > 0 }])
}
const exposure = { eventName: 'card', exposureKey: 'A', scope: 'page', duration: 1000 } as const

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    visibility('visible')
    sessionStorage.clear()
})

afterEach(async () => {
    for (const tracker of instances.splice(0)) await tracker.destroy()
    document.body.replaceChildren()
    history.replaceState({}, '', '/')
})

it('C1 captures native coordinates from nested clicks, without DOM data, and separates business results', () => {
    const tracker = setup()
    const button = document.createElement('button')
    button.innerHTML = '<span data-secret="DO_NOT_CAPTURE">DO_NOT_CAPTURE</span>'
    const icon = button.firstElementChild!
    let action = 0
    button.addEventListener('click', event => tracker.click.capture(event, {
        eventName: 'trial_click', params: { buttonId: 'trial', action: ++action },
    }))
    const completed = new Set<string>()
    function respond(id: string, ok: boolean) {
        if (!ok || completed.has(id)) return
        completed.add(id)
        tracker.track('trial_success', { requestId: id })
    }
    for (const id of [1, 2]) {
        icon.dispatchEvent(new MouseEvent('click', { clientX: 20, clientY: 12, bubbles: true }))
        respond(String(id), id === 2)
    }
    respond('2', true)
    document.createElement('button').click()
    expect(rows()).toMatchObject([
        { eventName: 'trial_click', action: 1, clientX: 20, clientY: 12 },
        { eventName: 'trial_click', action: 2 }, { eventName: 'trial_success', requestId: '2' },
    ])
    expect(JSON.stringify(rows())).not.toContain('DO_NOT_CAPTURE')
})

it.each([[0.1, 2000, 0], [0.49, 2000, 0], [0.5, 999, 0], [0.5, 1000, 1]])(
    'E1 ratio %f for %i ms produces %i exposures', async (ratio, ms, expected) => {
        const tracker = setup()
        const target = card()
        const stop = tracker.exposure.observe(target, exposure)
        show(target, ratio)
        await advance(ms)
        stop()
        await advance(2000)
        expect(rows()).toHaveLength(expected)
    })

it('rejects invalid options and ignores non-intersections and zero-area targets', () => {
    const tracker = setup()
    const target = card()
    for (const options of [{ threshold: NaN }, { duration: -1 }, { exposureKey: ' ' }]) {
        expect(() => tracker.exposure.observe(target, { ...exposure, ...options })).toThrow()
    }
    tracker.exposure.observe(target, { eventName: 'card' })
    observer().trigger([
        { target, isIntersecting: false, intersectionRatio: 1 },
        { target, isIntersecting: true, intersectionRatio: 1, boundingClientRect: new DOMRect() },
    ])
    expect(rows()).toEqual([])
})

it('E2 requires a fresh foreground sample and ignores callbacks queued before hiding', async () => {
    const tracker = setup()
    const target = card()
    tracker.exposure.observe(target, exposure)
    const old = observer()
    show(target, 0.1)
    await advance(200)
    show(target, 0.6)
    await advance(600)
    visibility('hidden')
    expect(old.disconnect).toHaveBeenCalledOnce()
    await advance(1200)
    visibility('visible')
    show(target, 1, old)
    show(target, 0.7)
    await advance(999)
    expect(rows()).toEqual([])
    await advance(1)
    await advance(2000)
    expect(rows()).toMatchObject([{ timestamp: 3000, intersectionRatio: 0.7, visibleDuration: 1000 }])
})

it('E3 resets on node reuse, reads fresh params without restarting, deduplicates remounts and resets on navigation', async () => {
    const tracker = setup()
    const node = card()
    const stop = tracker.exposure.observe(node, exposure)
    const old = observer()
    show(node, 1)
    await advance(600)
    stop()
    let position = 1
    const b = { ...exposure, exposureKey: 'B', params: () => ({ position }) }
    const stopB = tracker.exposure.observe(node, b)
    show(node, 1, old)
    show(node, 0.6)
    await advance(600)
    position = 2
    show(node, 0.8)
    await advance(400)
    stopB()
    tracker.exposure.observe(card(), b)
    await advance(1000)
    expect(rows()).toMatchObject([{ timestamp: 1600, position: 2, exposureKey: 'B', pageViewId: 'first' }])
    const pending = card()
    tracker.exposure.observe(pending, exposure)
    show(pending, 1)
    history.pushState({}, '', '/next')
    tracker.beginPage('second')
    tracker.exposure.observe(node, b)
    show(node, 1)
    await advance(1000)
    expect(rows()).toMatchObject([{ pageViewId: 'first' }, { pageViewId: 'second', exposureKey: 'B', url: location.href }])
})

it('shares normalized observers but separates roots and thresholds, and drains queued records before a deadline', async () => {
    const tracker = setup()
    const a = card(), b = card(), root = card()
    const stopA = tracker.exposure.observe(a, { ...exposure, rootMargin: '0px 0px' })
    const stopB = tracker.exposure.observe(b, { ...exposure, exposureKey: 'B', rootMargin: '0px 0px 0px 0px' })
    const io = observer()
    const extra = tracker.exposure.observe(a, { eventName: 'extra', duration: 3000 })
    expect(Observer.instances).toHaveLength(1)
    expect(io.observe).toHaveBeenCalledTimes(2)
    const other = tracker.exposure.observe(a, { ...exposure, root })
    const high = tracker.exposure.observe(a, { ...exposure, threshold: 0.9 })
    expect(Observer.instances).toHaveLength(3)
    show(a, 1, io)
    show(b, 1, io)
    io.takeRecords.mockReturnValueOnce([{
        target: b, intersectionRatio: 0.1, isIntersecting: true, time: 999,
        boundingClientRect: new DOMRect(0, 0, 100, 100),
    } as IntersectionObserverEntry])
    await advance(1000)
    expect(rows()).toMatchObject([{ exposureKey: 'A' }])
    stopA()
    expect(io.unobserve).not.toHaveBeenCalledWith(a)
    extra()
    extra()
    stopB()
    other()
    high()
    expect(io.unobserve).toHaveBeenCalledTimes(2)
    for (const item of Observer.instances) expect(item.disconnect).toHaveBeenCalledOnce()
    await advance(3000)
    expect(rows()).toHaveLength(1)
})

it('restarts a full exposure interval when queued records contain both exit and re-entry', async () => {
    const tracker = setup()
    const target = card()
    tracker.exposure.observe(target, exposure)
    show(target, 1)
    observer().takeRecords.mockReturnValueOnce([0.2, 0.8].map((intersectionRatio, index) => ({
        target, time: 998 + index, isIntersecting: true, intersectionRatio,
        boundingClientRect: new DOMRect(0, 0, 100, 100),
    } as IntersectionObserverEntry)))
    await advance(1999)
    expect(rows()).toHaveLength(0)
    await advance(1)
    expect(rows()).toMatchObject([{ visibleDuration: 1000, timestamp: 2000, intersectionRatio: 0.8 }])
})

it('none reports once per continuous segment, and a rejected event cannot consume the page key', async () => {
    const tracker = setup({ maxPending: 1 })
    const target = card()
    tracker.track('occupy')
    tracker.exposure.observe(target, { ...exposure, duration: 0 })
    show(target, 1)
    await tracker.flush()
    show(target, 1)
    await tracker.flush()
    tracker.exposure.observe(target, { eventName: 'repeat', scope: 'none' })
    show(target, 1)
    await tracker.flush()
    show(target, 0.9)
    show(target, 0)
    show(target, 1)
    expect(rows().map(e => e.eventName)).toEqual(['occupy', 'card', 'repeat', 'repeat'])
})

it('deduplicates concurrent cards by key and keeps session keys across pages and tracker recreation only in one namespace', async () => {
    const first = setup({ namespace: 'catalog' })
    const a = card(), b = card()
    const options = { ...exposure, scope: 'session' as const, duration: 0 }
    first.exposure.observe(a, options)
    first.exposure.observe(b, options)
    show(a, 1)
    show(b, 1)
    first.beginPage('other')
    first.exposure.observe(b, options)
    await first.destroy()
    const next = setup({ namespace: 'catalog' })
    next.exposure.observe(b, options)
    expect(Observer.instances).toHaveLength(1)
    next.resetSession()
    next.exposure.observe(b, options)
    show(b, 1)
    const isolated = setup({ namespace: 'other' })
    isolated.exposure.observe(a, options)
    show(a, 1)
    expect(rows()).toHaveLength(3)
})

it('retains session deduplication in memory when session storage is not writable', () => {
    const onDiagnostic = vi.fn()
    const tracker = createBrowserTracker({ trackUrl: '/track', namespace: 'limited' }, { onDiagnostic })
    instances.push(tracker)
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    try {
        const target = card()
        const options = { ...exposure, scope: 'session' as const, duration: 0 }
        tracker.exposure.observe(target, options)
        show(target, 1)
        tracker.beginPage('new')
        tracker.exposure.observe(target, options)
        show(target, 1)
        expect(rows()).toHaveLength(1)
        expect(onDiagnostic).toHaveBeenCalledExactlyOnceWith('storage')
        tracker.resetSession()
        tracker.exposure.observe(target, options)
        show(target, 1)
        expect(rows()).toHaveLength(2)
    } finally { write.mockRestore() }
})

it.each(['hide', 'timeout', 'stop'])('S1 settles exactly once on %s followed by cleanup', async reason => {
    const tracker = setup({ batchTrackUrl: '/batch' })
    const stop = tracker.stay.observe({ eventName: 'stay', timeout: 5000 })
    await advance(3000)
    window.dispatchEvent(new Event('mousedown'))
    if (reason === 'hide') {
        visibility('hidden')
        window.dispatchEvent(new Event('pagehide'))
        expect(rows()).toHaveLength(1)
    }
    if (reason === 'timeout') await advance(5000)
    stop()
    stop()
    await tracker.flush()
    expect(rows()).toMatchObject([{ stayTime: 3000, segment: 1, pageViewId: 'first' }])
})

it('S1 ignores short and hidden intervals, then settles the old page before replacing its identity', async () => {
    const tracker = setup()
    const stop = tracker.stay.observe({ eventName: 'stay' })
    await advance(1900)
    window.dispatchEvent(new Event('keydown'))
    visibility('hidden')
    await advance(8000)
    window.dispatchEvent(new Event('keydown'))
    visibility('visible')
    await advance(2000)
    window.dispatchEvent(new Event('touchstart'))
    tracker.beginPage('second')
    stop()
    expect(rows()).toMatchObject([{ stayTime: 2000, segment: 1, pageViewId: 'first' }])
})

it('T4 pauses collection and retries across visibility and online events, then cleans up idempotently', async () => {
    const tracker = setup({ batchTrackUrl: '/batch' })
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'))
    tracker.track('failed', {}, { immediate: true })
    await tracker.flush()
    const target = card()
    tracker.exposure.observe(target, exposure)
    tracker.stay.observe({ eventName: 'stay' })
    show(target, 1)
    tracker.track('queued')
    tracker.setEnabled(false)
    vi.mocked(fetch).mockClear()
    visibility('hidden')
    visibility('visible')
    window.dispatchEvent(new Event('online'))
    await tracker.retry(true)
    await advance(31000)
    expect(fetch).not.toHaveBeenCalled()
    tracker.setEnabled(true)
    await tracker.flush()
    expect(rows().map(e => e.eventName)).toEqual(['failed', 'queued'])
    show(target, 1)
    await tracker.destroy()
    await tracker.destroy()
    await advance(31000)
    visibility('hidden')
    expect(rows()).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
    expect(observer().disconnect).toHaveBeenCalledOnce()
})

it('restores due failures only from the selected namespace and keeps the original page after reopening', async () => {
    const first = setup({ namespace: 'stable' })
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'))
    const result = first.track('saved')
    await first.flush()
    await first.destroy()
    await advance(1000)
    setup({ namespace: 'other' })
    expect(rows()).toHaveLength(1)
    const next = setup({ namespace: 'stable', pageViewId: 'reopen', trackUrl: '/changed' })
    await next.flush()
    expect(rows()).toMatchObject([{ pageViewId: 'first' }, { pageViewId: 'first', retryCount: 1 }])
    expect(result).toEqual({ accepted: true, eventId: rows()[0].eventId })
    expect(rows()[1].eventId).toBe(rows()[0].eventId)
    expect(vi.mocked(fetch).mock.calls[1][0]).toBe('/track')
})
