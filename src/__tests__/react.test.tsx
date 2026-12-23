import { StrictMode, Suspense, startTransition, useState } from 'react'
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
    TrackerProvider, useTracker, useTrackClick, useTrackExposure, useTrackCustom, useTrackFirstRender, useTrackPageStay,
    setTrackGlobalConfig,
} from '../index'
import { createBrowserTracker, type BrowserTracker } from '../browser'
import { resetTrackGlobalConfig } from '../track/config'
import { MockIntersectionObserver as IO } from './setup'

const trackers: BrowserTracker[] = []
function make(name = 'main') {
    const tracker = createBrowserTracker({ trackUrl: '/' + name, pageViewId: name })
    trackers.push(tracker)
    return tracker
}
const rows = () => vi.mocked(fetch).mock.calls.map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) }))
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const io = () => IO.instances.at(-1)!
const show = (target: Element, observer = io()) => observer.trigger([{ target, isIntersecting: true, intersectionRatio: 0.8 }])
const defaults = { eventName: 'card', scope: 'page' as const, threshold: 0.5, duration: 1000 }
function Card({ id = 'A', position = 1, node = 1, duration = 1000 }) {
    const ref = useTrackExposure<HTMLDivElement>({ ...defaults, duration, exposureKey: id, params: { position } })
    return <div key={node} ref={ref} data-card={id} />
}

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    resetTrackGlobalConfig()
})
afterEach(async () => {
    cleanup()
    for (const tracker of trackers.splice(0)) await tracker.destroy()
    resetTrackGlobalConfig()
    vi.useRealTimers()
})

it('R1 StrictMode keeps one active subscription, latest committed fields and one first render', async () => {
    const tracker = make()
    function Page({ position }: { position: number }) {
        useTrackFirstRender('mounted')
        useTrackPageStay('stay', { position }, { pageStayConfig: { minDuration: 2000 } })
        return <Card position={position} />
    }
    const tree = (position: number) => <StrictMode><TrackerProvider tracker={tracker}>
        <Page position={position} /></TrackerProvider></StrictMode>
    const view = render(tree(1))
    const observer = io()
    show(view.container.firstElementChild!)
    await tick(600)
    view.rerender(tree(1))
    view.rerender(tree(2))
    expect(io()).toBe(observer)
    await tick(400)
    await tick(1200)
    fireEvent.mouseDown(window)
    view.unmount()
    expect(rows().map(r => r.body)).toMatchObject([
        { eventName: 'mounted' }, { eventName: 'card', timestamp: 1000, position: 2 },
        { eventName: 'stay', stayTime: 2200, position: 2 },
    ])
    expect(observer.disconnect).toHaveBeenCalledOnce()
    expect(tracker.track('after-unmount').accepted).toBe(true)
    await tracker.destroy()
    expect(vi.getTimerCount()).toBe(0)
})

it('R1 detaches replaced nodes, invalidates stale timers and resets on key, rule and page changes', async () => {
    const tracker = make()
    const tree = (node: number, id = 'A', duration = 1000) => <TrackerProvider tracker={tracker}>
        <Card node={node} id={id} duration={duration} /></TrackerProvider>
    const view = render(tree(1))
    const first = io(), a = view.container.firstElementChild!
    show(a)
    await tick(600)
    view.rerender(tree(2))
    expect(first.unobserve).toHaveBeenCalledWith(a)
    show(a, first)
    const b = view.container.firstElementChild!
    show(b)
    await tick(600)
    view.rerender(tree(2, 'B'))
    show(b)
    await tick(600)
    view.rerender(tree(2, 'B', 800))
    show(b)
    await tick(799)
    expect(rows()).toHaveLength(0)
    await tick(1)
    view.rerender(tree(3, 'B'))
    expect(rows()).toHaveLength(1)
    tracker.beginPage('next')
    view.rerender(tree(3, 'B'))
    show(view.container.firstElementChild!)
    await tick(1000)
    expect(rows().map(r => r.body)).toMatchObject([
        { exposureKey: 'B', pageViewId: 'main', timestamp: 2600 },
        { exposureKey: 'B', pageViewId: 'next', timestamp: 3600 },
    ])
})

it('R1 ignores props from a suspended render when the active exposure matures', async () => {
    const tracker = make()
    const pending = new Promise<void>(() => {})
    let update!: (v: number) => void
    function Content() {
        const [position, setPosition] = useState(1)
        update = setPosition
        const ref = useTrackExposure({ ...defaults, exposureKey: 'A', params: () => ({ position }) })
        if (position === 9) throw pending
        return <div ref={ref} />
    }
    const view = render(<TrackerProvider tracker={tracker}><Suspense fallback={null}><Content /></Suspense></TrackerProvider>)
    show(view.container.firstElementChild!)
    await tick(600)
    act(() => startTransition(() => update(9)))
    await tick(400)
    expect(rows()[0].body.position).toBe(1)
})

it('R1 uses the nearest tracker, native event, latest click params and explicit overrides without touching defaults', () => {
    setTrackGlobalConfig({ enable: false })
    const a = make('a'), b = make('b')
    const capture = vi.spyOn(b.click, 'capture')
    function Button({ n }: { n: number }) {
        const tracker = useTracker()
        const click = useTrackClick('click', { n })
        const custom = useTrackCustom('action', { n }, { enableBatch: false, trackUrl: '/special' })
        return <button onClick={e => { click(e, { extra: true }); custom(); tracker.track('success') }}><i /></button>
    }
    const tree = (n: number) => <TrackerProvider tracker={a}><Button n={n} />
        <TrackerProvider tracker={b}><Button n={n} /></TrackerProvider></TrackerProvider>
    const view = render(tree(1))
    view.rerender(tree(2))
    view.container.querySelectorAll('i').forEach(icon => fireEvent.click(icon, { clientX: 7 }))
    expect(capture.mock.calls[0][0]).toBeInstanceOf(MouseEvent)
    expect(rows().map(r => r.url)).toEqual(['/a', '/special', '/a', '/b', '/special', '/b'])
    expect(rows()[3].body).toMatchObject({ clientX: 7, extra: true, n: 2, pageViewId: 'b' })
    b.setEnabled(false)
    fireEvent.click(view.container.querySelectorAll('i')[1])
    expect(rows()).toHaveLength(6)
})

it('R1 moves subscriptions to a replacement instance, leaving both owners alive', async () => {
    const a = make('a'), b = make('b')
    const tree = (tracker: BrowserTracker) => <TrackerProvider tracker={tracker}><Card /></TrackerProvider>
    const view = render(tree(a))
    show(view.container.firstElementChild!)
    await tick(700)
    view.rerender(tree(b))
    show(view.container.firstElementChild!)
    await tick(1000)
    expect(rows().map(r => r.url)).toEqual(['/b'])
    expect(a.track('ok').accepted).toBe(true)
})

it('preserves legacy object refs, once per Hook and repeated callbacks under a provider', () => {
    const tracker = make()
    let bound: React.RefObject<HTMLDivElement>
    function Old({ node, once }: { node: number, once: boolean }) {
        bound = useTrackExposure<HTMLDivElement>('old', {}, { exposureOnce: once })
        return <div key={node} ref={bound} />
    }
    const tree = (node: number, once = true) => <TrackerProvider tracker={tracker}>
        <Old node={node} once={once} /></TrackerProvider>
    const view = render(tree(1))
    expect(bound!.current).toBe(view.container.firstElementChild)
    show(bound!.current!)
    view.rerender(tree(2))
    expect(IO.instances).toHaveLength(1)
    view.rerender(tree(2, false))
    show(bound!.current!)
    show(bound!.current!)
    expect(rows().map(r => r.url)).toEqual(['/main', '/main', '/main'])
    view.unmount()
    expect(bound!.current).toBeNull()
})

it('fails clearly for provider-only APIs outside a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const expected = (event: ErrorEvent) => {
        if (event.message.includes('TrackerProvider')) event.preventDefault()
    }
    window.addEventListener('error', expected)
    try {
        expect(() => renderHook(() => useTracker())).toThrow('TrackerProvider')
        expect(() => render(<Card />)).toThrow('TrackerProvider')
    } finally { window.removeEventListener('error', expected) }
})

it('R1 reads new committed parameters when a shared observer immediately replays a sample on rebinding', () => {
    const tracker = make()
    const tree = (id: string, position: number) => <TrackerProvider tracker={tracker}>
        <Card id={id} position={position} duration={0} /></TrackerProvider>
    const view = render(tree('A', 1))
    const element = view.container.firstElementChild!
    const stop = tracker.exposure.observe(element, { eventName: 'other', duration: 10000 })
    show(element)
    view.rerender(tree('B', 2))
    expect(rows().map(r => r.body)).toMatchObject([
        { exposureKey: 'A', position: 1 }, { exposureKey: 'B', position: 2 },
    ])
    stop()
})
