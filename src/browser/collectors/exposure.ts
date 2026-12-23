import type { ExposureOptions } from '../types'

// Browsers convert timer delays to signed 32-bit integers. Recheck longer intervals in chunks.
const maxTimerDelay = 0x7fffffff

interface Subscription {
    update(entry: IntersectionObserverEntry): void
    reset(): void
    stop(): void
}

interface Target {
    subscriptions: Set<Subscription>
    boundAt: number
    latest?: IntersectionObserverEntry
}

interface Pool {
    observer?: IntersectionObserver
    targets: Map<Element, Target>
    options: IntersectionObserverInit
}

type Sample = { intersectionRatio: number, visibleDuration: number, boundingClientRect: DOMRectReadOnly }

function normalizeMargin(raw: string) {
    const parts = raw.trim().split(/\s+/)
    if (parts.length > 4 || parts.some(part => !/^-?(?:\d+\.?\d*|\.\d+)(?:px|%)$/.test(part))) {
        throw new TypeError('rootMargin must contain 1–4 px or % values')
    }
    const [top, right = top, bottom = top, left = right] = parts
    return [top, right, bottom, left].join(' ')
}

export interface SessionKeys {
    has(key: string): boolean
    add(key: string): void
    clear(): void
}

export function createExposures(now: () => number, active: () => boolean, session: SessionKeys) {
    const roots = new Map<Element | null, Map<string, Pool>>()
    const page = new Set<string>()

    function dispatch(pool: Pool, entries: IntersectionObserverEntry[]) {
        for (const entry of entries) {
            const target = pool.targets.get(entry.target)
            if (!target || entry.time < target.boundAt || !active()) continue
            target.latest = entry
            for (const sub of Array.from(target.subscriptions)) sub.update(entry)
        }
    }

    function connect(pool: Pool) {
        if (pool.observer || !active()) return
        const observer = new IntersectionObserver(entries => {
            if (pool.observer === observer) dispatch(pool, entries)
        }, pool.options)
        pool.observer = observer
        for (const element of pool.targets.keys()) observer.observe(element)
    }

    function observe(element: Element, options: ExposureOptions, emit: (sample: Sample) => boolean, repeatCallback = false) {
        const { root = null, threshold = 0.5, duration = 0, eventName, exposureKey, scope = 'element' } = options
        if (!eventName.trim() || !Number.isFinite(threshold) || threshold < 0 || threshold > 1 ||
            !Number.isSafeInteger(duration) || duration < 0 || !['element', 'page', 'session', 'none'].includes(scope) ||
            ((scope === 'page' || scope === 'session') && !exposureKey?.trim())) {
            throw new TypeError('Invalid exposure options')
        }
        if (typeof IntersectionObserver === 'undefined') return () => {}
        const rootMargin = normalizeMargin(options.rootMargin ?? '0px')
        const key = JSON.stringify([eventName, exposureKey])
        const seen = scope === 'page' ? page : scope === 'session' ? session : undefined
        if (seen?.has(key)) return () => {}
        const pools = roots.get(root) ?? new Map<string, Pool>()
        const signature = JSON.stringify([rootMargin, threshold])
        const pool: Pool = pools.get(signature) ?? { targets: new Map(), options: { root, rootMargin, threshold } }
        connect(pool)
        roots.set(root, pools)
        pools.set(signature, pool)
        const boundAt = now()
        const target: Target = pool.targets.get(element) ?? { subscriptions: new Set(), boundAt }
        let start: number | undefined
        let timer: ReturnType<typeof setTimeout> | undefined
        let reported = false, stopped = false

        function reset() {
            clearTimeout(timer)
            timer = undefined
            start = undefined
            reported = false
        }

        function stop() {
            if (stopped) return
            stopped = true
            reset()
            target.subscriptions.delete(sub)
            if (target.subscriptions.size) return
            pool.observer?.unobserve(element)
            pool.targets.delete(element)
            if (pool.targets.size) return
            pool.observer?.disconnect()
            pool.observer = undefined
            pools.delete(signature)
            if (!pools.size) roots.delete(root)
        }

        function check() {
            // 分发积压记录时保留本次定时器标记。中途退出再进入会启动另一段计时。
            const pending = timer
            if (duration && pool.observer) dispatch(pool, pool.observer.takeRecords())
            if (timer !== pending) return
            timer = undefined
            if (stopped || !active() || start === undefined || reported || !target.latest) return
            const elapsed = now() - start
            if (elapsed < duration) {
                timer = setTimeout(check, Math.min(maxTimerDelay, Math.ceil(duration - elapsed)))
                return
            }
            if (seen?.has(key)) return stop()
            const { intersectionRatio, boundingClientRect } = target.latest
            if (emit({ intersectionRatio, boundingClientRect, visibleDuration: Math.floor(elapsed) })) {
                seen?.add(key)
                if (scope !== 'none') stop()
                else reported = !repeatCallback
            }
        }

        function update(entry: IntersectionObserverEntry, initial = false) {
            if (stopped || (!initial && entry.time < boundAt)) return
            const { width, height } = entry.boundingClientRect ?? entry.target.getBoundingClientRect()
            if (!entry.isIntersecting || !(width > 0 && height > 0) || !(entry.intersectionRatio >= threshold)) {
                reset()
                return
            }
            if (reported || timer !== undefined) return
            start ??= now()
            if (duration === 0) check()
            else timer = setTimeout(check, Math.min(maxTimerDelay, duration))
        }

        const sub = { reset, stop, update }
        target.subscriptions.add(sub)
        if (!pool.targets.has(element)) {
            pool.targets.set(element, target)
            pool.observer?.observe(element)
        } else if (target.latest && active()) {
            // 同节点后注册的独立订阅从此刻计时，不继承前一个订阅的可见时长。
            update(target.latest, true)
        }
        return stop
    }

    function suspend() {
        for (const pools of roots.values()) for (const pool of pools.values()) {
            pool.observer?.disconnect()
            pool.observer = undefined
            for (const target of pool.targets.values()) {
                target.latest = undefined
                for (const sub of target.subscriptions) sub.reset()
            }
        }
    }
    function resume() {
        for (const pools of roots.values()) for (const pool of pools.values()) connect(pool)
    }
    function clear() {
        for (const pools of roots.values()) for (const pool of pools.values()) {
            for (const target of pool.targets.values()) for (const sub of target.subscriptions) sub.stop()
        }
        page.clear()
    }
    return { observe, suspend, resume, clear }
}
