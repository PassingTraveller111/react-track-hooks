import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TrackerProvider, useTrackClick } from '../index'
import { createBrowserTracker, type BrowserTracker } from '../browser'
import { enableDeclarativeTracking as enable } from '../browser/declarative'
import { MockIntersectionObserver as IO } from './setup'

let tracker: BrowserTracker
let root: HTMLElement
const next = () => vi.advanceTimersByTimeAsync(0)
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const io = () => IO.instances.at(-1)!
const show = (target: Element, ratio = 1, observer = io()) =>
    observer.trigger([{ target, intersectionRatio: ratio, isIntersecting: ratio > 0 }])
const rows = () => vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
const markup = '<article data-track-exposure="card" data-track-duration="1000" data-track-scope="page" ' +
    'data-track-key="A" data-track-id="A" data-track-position="1"></article>'

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    tracker = createBrowserTracker({ trackUrl: '/only', pageViewId: 'first' })
    root = document.body.appendChild(document.createElement('section'))
})

afterEach(async () => {
    cleanup()
    await tracker.destroy()
    document.body.replaceChildren()
    vi.useRealTimers()
})

it('D2 does no work when off, and delegates clicks without scanning or observing DOM changes', () => {
    const scan = vi.spyOn(root, 'querySelectorAll')
    const watch = vi.spyOn(MutationObserver.prototype, 'observe')
    const listen = vi.spyOn(root, 'addEventListener')
    const remove = vi.spyOn(root, 'removeEventListener')
    // An untyped caller can pass both switches off.
    enable(tracker, { root, click: false, exposure: false } as never)()
    expect(listen).not.toHaveBeenCalled()
    const dispose = enable(tracker, { root, click: true })
    root.innerHTML = '<button data-track-click="try"><i>go</i></button>'
    const icon = root.firstElementChild!.firstElementChild!
    fireEvent.click(icon, { clientX: 7, clientY: 9 })
    expect(rows()).toMatchObject([{ eventName: 'try', clientX: 7, clientY: 9 }])
    expect(listen).toHaveBeenCalledExactlyOnceWith('click', expect.any(Function))
    expect(scan).not.toHaveBeenCalled()
    expect(watch).not.toHaveBeenCalled()
    expect(IO.instances).toHaveLength(0)
    dispose()
    dispose()
    fireEvent.click(icon)
    expect(remove).toHaveBeenCalledExactlyOnceWith('click', listen.mock.calls[0][1])
    expect(rows()).toHaveLength(1)
})

it('C1 only uses the nearest marker within the root, including the root itself and text targets', () => {
    const outer = document.createElement('div')
    outer.dataset.trackClick = 'outside'
    document.body.append(outer)
    outer.append(root)
    root.innerHTML = '<button data-track-click="trial"><i>Try</i></button><span>other</span>'
    const button = root.querySelector('button')!
    const icon = button.firstElementChild!
    enable(tracker, { root, click: true })
    fireEvent.click(root.lastElementChild!)
    root.dataset.trackClick = 'outer'
    icon.firstChild!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    fireEvent.click(root)
    button.dataset.trackClick = ' '
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fireEvent.click(icon)
    expect(warning).toHaveBeenCalledOnce()
    button.addEventListener('click', event => event.stopPropagation())
    button.dataset.trackClick = 'stopped'
    fireEvent.click(icon)
    expect(rows().map(r => r.eventName)).toEqual(['trial', 'outer'])
})

it('D2 permits only approved names and fields, and ignores markup attempting to override transport or identity', async () => {
    root.innerHTML = '<button data-track-click="blocked" data-track-exposure="seen" data-track-id="007" ' +
        'data-track-position="03" data-track-enable="false" data-track-url="/evil" data-track-event-id="private" ' +
        'data-track-params="private" data-track-token="private">private<input value="private"></button>'
    const node = root.firstElementChild!
    const onWarning = vi.fn()
    enable(tracker, { root, click: true, exposure: true, allowedEvents: ['seen', 'ok'], onWarning })
    show(node)
    fireEvent.click(node)
    node.setAttribute('data-track-click', 'ok')
    fireEvent.click(node.firstElementChild!)
    expect(onWarning).toHaveBeenCalledOnce()
    expect(rows()).toMatchObject([
        { eventName: 'seen', id: '007', position: '03' }, { eventName: 'ok', id: '007', position: '03' },
    ])
    expect(JSON.stringify(rows())).not.toContain('private')
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/only', '/only'])
    tracker.setEnabled(false)
    node.setAttribute('data-track-enable', 'true')
    fireEvent.click(node)
    await tick(1000)
    expect(rows()).toHaveLength(2)
})

it.each([
    ['threshold', ''], ['threshold', '  '], ['threshold', 'NaN'], ['threshold', 'Infinity'],
    ['threshold', '1.1'], ['threshold', '-0.1'], ['threshold', '0x1'], ['duration', ''],
    ['duration', '-1'], ['duration', '1.5'], ['duration', '9007199254740992'],
    ['scope', 'unknown'], ['scope', ''], ['scope', 'page'], ['scope', 'session'], ['exposure', '  '],
])('D2 rejects invalid %s=%j without suppressing a valid click', (attr, value) => {
    root.dataset.trackClick = 'trial'
    root.dataset.trackExposure = 'card'
    root.dataset.trackKey = '  '
    root.setAttribute('data-track-' + attr, value)
    const onWarning = vi.fn()
    enable(tracker, { root, click: true, exposure: true, onWarning })
    fireEvent.click(root)
    expect(rows()).toMatchObject([{ eventName: 'trial' }])
    expect(IO.instances).toHaveLength(0)
    expect(onWarning).toHaveBeenCalledOnce()
})

it('D2 keeps large valid durations within the browser timer range', () => {
    root.dataset.trackExposure = 'long'
    root.dataset.trackDuration = '3000000000'
    const dispose = enable(tracker, { root, exposure: true })
    const timer = vi.spyOn(globalThis, 'setTimeout')
    try {
        show(root)
        expect(timer).toHaveBeenLastCalledWith(expect.any(Function), 0x7fffffff)
    } finally {
        timer.mockRestore()
        dispose()
    }
})

it('D1 disposal cancels queued mutations but preserves events already accepted by Core', async () => {
    const batch = createBrowserTracker({ trackUrl: '/one', batchTrackUrl: '/batch' })
    try {
        root.dataset.trackExposure = 'accepted'
        const dispose = enable(batch, { root, exposure: true })
        show(root)
        root.innerHTML = markup
        dispose()
        await next()
        expect(IO.instances).toHaveLength(1)
        expect(rows()).toHaveLength(0)
        await batch.flush()
        expect(rows()).toMatchObject([{ tracks: [{ eventName: 'accepted' }] }])
    } finally { await batch.destroy() }
})

it('D1 scans root and descendants, merges changes and preserves an interval across a move and param edits', async () => {
    root.dataset.trackExposure = 'root'
    root.innerHTML = '<div>' + markup + '</div><aside></aside>'
    const node = root.querySelector('article')!
    const subscribe = vi.spyOn(tracker.exposure, 'observe')
    const scan = vi.spyOn(root, 'querySelectorAll')
    enable(tracker, { root, exposure: true })
    const observer = io()
    expect(observer.observe).toHaveBeenCalledTimes(2)
    show(root)
    show(node)
    await tick(600)
    root.lastElementChild!.append(node)
    node.dataset.trackId = 'updated'
    node.dataset.trackPosition = '2'
    node.dataset.trackDuration = '01000'
    node.className = 'ignored'
    await tick(400)
    expect(rows()).toMatchObject([
        { eventName: 'root' }, { eventName: 'card', id: 'updated', position: '2', visibleDuration: 1000, timestamp: 1000 },
    ])
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(scan).toHaveBeenCalledOnce()
})

it('D1 deduplicates insertions, restarts on key or rule changes, and drops pending events when removed', async () => {
    const subscribe = vi.spyOn(tracker.exposure, 'observe')
    enable(tracker, { root, exposure: true })
    const list = document.createElement('div')
    root.append(list)
    list.innerHTML = markup
    const node = list.firstElementChild!
    node.setAttribute('data-track-threshold', '.5')
    await next()
    expect(subscribe).toHaveBeenCalledTimes(1)
    const old = io()
    show(node)
    await tick(600)
    node.setAttribute('data-track-key', 'B')
    node.setAttribute('data-track-id', 'B')
    node.setAttribute('data-track-exposure', 'new')
    await next()
    expect(old.disconnect).toHaveBeenCalledOnce()
    expect(subscribe).toHaveBeenCalledTimes(2)
    show(node, 1, old)
    show(node)
    await tick(999)
    expect(rows()).toHaveLength(0)
    await tick(1)
    expect(rows()).toMatchObject([{ eventName: 'new', exposureKey: 'B', id: 'B', timestamp: 1600 }])
    node.setAttribute('data-track-key', 'C')
    await next()
    show(node)
    await tick(600)
    node.setAttribute('data-track-duration', '500')
    await next()
    show(node)
    await tick(499)
    list.remove()
    node.removeAttribute('data-track-exposure')
    await tick(1500)
    expect(io().disconnect).toHaveBeenCalledOnce()
    expect(rows()).toHaveLength(1)
})

it('D1 observes late markers and cancels invalidated, unmarked and detached nodes', async () => {
    const node = root.appendChild(document.createElement('div'))
    const onWarning = vi.fn()
    enable(tracker, { root, exposure: true, onWarning })
    for (const action of ['invalid', 'unmarked', 'removed']) {
        node.dataset.trackExposure = 'test'
        node.dataset.trackDuration = '200'
        await next()
        show(node)
        if (action === 'invalid') node.dataset.trackDuration = '-1'
        if (action === 'unmarked') delete node.dataset.trackExposure
        if (action === 'removed') document.body.append(node)
        await tick(250)
    }
    expect(onWarning).toHaveBeenCalledOnce()
    expect(rows()).toHaveLength(0)
    expect(IO.instances).toHaveLength(3)
    for (const observer of IO.instances) expect(observer.disconnect).toHaveBeenCalledOnce()
})

it('D1 disposes outstanding work, preserves page keys across remount, and accepts a new visit', async () => {
    root.innerHTML = markup
    const node = root.firstElementChild!
    const bind = () => enable(tracker, { root, exposure: true })
    const release = bind()
    show(node)
    await tick(1000)
    release()
    bind()()
    expect(IO.instances).toHaveLength(1)
    tracker.beginPage('second')
    const dispose = bind()
    show(node)
    await tick(1000)
    dispose()
    expect(rows().map(r => r.pageViewId)).toEqual(['first', 'second'])
    expect(tracker.track('still-active').accepted).toBe(true)
})

it('D2 rejects duplicate and overlapping roots in either direction while keeping other instances independent', async () => {
    const nested = root.appendChild(document.createElement('button'))
    nested.dataset.trackClick = 'ok'
    const release = enable(tracker, { root, click: true })
    for (const overlap of [root, nested, document]) {
        expect(() => enable(tracker, { root: overlap, exposure: true })).toThrow(/overlap/)
    }
    const other = createBrowserTracker({ trackUrl: '/two' })
    try {
        enable(other, { root, click: true })
        fireEvent.click(nested)
        expect(rows()).toHaveLength(2)
        release()
        enable(tracker, { click: true })()
        enable(tracker, { root: nested, exposure: true })()
    } finally { await other.destroy() }
})

it('D1 destroy releases the delegate, mutation observer, queued changes and scheduled exposures', async () => {
    root.innerHTML = markup
    root.dataset.trackClick = 'click'
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
    const capture = vi.spyOn(tracker.click, 'capture')
    const dispose = enable(tracker, { root, click: true, exposure: true })
    const old = io()
    show(root.firstElementChild!)
    root.append(root.firstElementChild!.cloneNode(true))
    await tracker.destroy()
    dispose()
    enable(tracker, { root, click: true, exposure: true })()
    fireEvent.click(root)
    await tick(2000)
    expect(capture).not.toHaveBeenCalled()
    expect(old.disconnect).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(IO.instances).toHaveLength(1)
    expect(rows()).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
})

it('D2 shares one tracker with Hooks while assigning the click only to React', () => {
    function Card() {
        const onClick = useTrackClick('trial')
        return <button data-track-exposure="impression" onClick={onClick}><i /></button>
    }
    const view = render(<TrackerProvider tracker={tracker}><Card /></TrackerProvider>, { container: root })
    const dispose = enable(tracker, { root, exposure: true, click: true })
    show(view.container.firstElementChild!)
    fireEvent.click(view.container.querySelector('i')!)
    dispose()
    fireEvent.click(view.container.querySelector('i')!)
    expect(rows().map(r => r.eventName)).toEqual(['impression', 'trial', 'trial'])
})
