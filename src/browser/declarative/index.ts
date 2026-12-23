import type { BrowserTracker, ExposureOptions } from '../types'
import { createParser, properties, type WarningHandler } from './attributes'

declare const process: { env: { NODE_ENV?: string } }

type Root = Document | Element
export type DeclarativeOptions = {
    root?: Root
    /** Optional application allowlist, evaluated independently for each event type. */
    allowedEvents?: readonly string[]
    onWarning?: WarningHandler
} & (
    | { click: true, exposure?: boolean }
    | { click?: boolean, exposure: true }
)

const roots = new WeakMap<BrowserTracker, Set<Root>>()
const selector = '[data-track-exposure]'
const attributes = ['data-track-exposure', 'data-track-scope', 'data-track-key', 'data-track-threshold', 'data-track-duration']
const noop = () => {}

function warn(reason: string) {
    const dev = typeof process !== 'undefined' ? process.env.NODE_ENV !== 'production' :
        typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    if (dev) {
        console.warn('[react-track-hooks]', reason)
    }
}

function sameRule(a: ExposureOptions, b: ExposureOptions) {
    return a.eventName === b.eventName && a.scope === b.scope && a.exposureKey === b.exposureKey &&
        a.threshold === b.threshold && a.duration === b.duration
}

/** Opt in at mount time. The returned disposer owns only this root's bindings. */
export function enableDeclarativeTracking(tracker: BrowserTracker, options: DeclarativeOptions): () => void {
    const click = options?.click === true
    const exposure = options?.exposure === true
    if (!click && !exposure) return noop
    const root = options.root ?? document
    const active = roots.get(tracker) ?? new Set<Root>()
    for (const other of active) {
        if (other.contains(root) || root.contains(other)) {
            throw new Error('Declarative tracking roots cannot overlap on the same tracker')
        }
    }

    const parse = createParser(options.allowedEvents, options.onWarning ?? warn)
    const bindings = new Map<Element, { rule: ExposureOptions, stop: () => void }>()
    let observer: MutationObserver | undefined
    let disposed = false
    let unregister = noop

    function handleClick(event: Event) {
        if (disposed) return
        const target = event.target as Node | null
        if (!target || !root.contains(target)) return
        for (let node: Node | null = target; node; node = node.parentNode) {
            if (node.nodeType === 1 && (node as Element).hasAttribute('data-track-click')) {
                const element = node as Element
                const eventName = parse.event(element, 'click')
                if (eventName) tracker.click.capture(event as MouseEvent, { eventName, params: properties(element) })
                return
            }
            if (node === root) return
        }
    }

    function sync(element: Element) {
        if (disposed) return
        const previous = bindings.get(element)
        const rule = root.contains(element) ? parse.exposure(element) : undefined
        if (previous) {
            if (rule && sameRule(rule, previous.rule)) return
            previous.stop()
            bindings.delete(element)
        }
        if (!rule || disposed) return
        const stop = tracker.exposure.observe(element, rule)
        if (disposed) stop()
        else bindings.set(element, { rule, stop })
    }

    function changes(records: MutationRecord[]) {
        if (disposed) return
        // Reconcile final membership once per batch. Moving inside the root keeps
        // the original subscription even when removal was reported first.
        const affected = new Set<Element>()
        const subtrees = new Set<Element>()
        for (const record of records) {
            if (record.type === 'attributes') affected.add(record.target as Element)
            else {
                for (const list of [record.removedNodes, record.addedNodes]) {
                    list.forEach(node => { if (node.nodeType === 1) subtrees.add(node as Element) })
                }
            }
        }
        for (const branch of subtrees) {
            let parent = branch.parentElement
            while (parent && !subtrees.has(parent)) parent = parent.parentElement
            if (parent) continue
            affected.add(branch)
            // Detached descendants may already have lost their marker.
            if (root.contains(branch)) branch.querySelectorAll(selector).forEach(node => affected.add(node))
            else branch.querySelectorAll('*').forEach(node => {
                if (bindings.has(node)) affected.add(node)
            })
        }
        affected.forEach(sync)
    }

    function dispose() {
        if (disposed) return
        disposed = true
        if (click) root.removeEventListener('click', handleClick)
        observer?.disconnect()
        for (const { stop } of bindings.values()) stop()
        bindings.clear()
        active.delete(root)
        if (!active.size) roots.delete(tracker)
        unregister()
    }

    active.add(root)
    roots.set(tracker, active)
    try {
        unregister = tracker.onDestroy(dispose)
        if (disposed) return noop
        if (click) root.addEventListener('click', handleClick)
        if (exposure) {
            observer = new MutationObserver(changes)
            // id and position are read lazily at emission, not observation rules.
            observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: attributes })
            if (root.nodeType === 1) sync(root as Element)
            root.querySelectorAll(selector).forEach(sync)
        }
        return dispose
    } catch (error) {
        dispose()
        throw error
    }
}
