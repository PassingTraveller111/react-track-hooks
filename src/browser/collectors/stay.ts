import type { StayOptions } from '../types'

const activity = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart']
interface Stay {
    mark(): void
    finish(report: boolean, hidden: boolean): void
    stop(report?: boolean): void
}

export function createStays(now: () => number, active: () => boolean) {
    const subscriptions = new Set<Stay>()
    function mark() {
        if (active()) for (const stay of subscriptions) stay.mark()
    }
    function observe(options: StayOptions, emit: (duration: number, segment: number, hidden: boolean) => void) {
        const { timeout = 1800000, minDuration = 2000, maxDuration = 3600000 } = options
        if (!options.eventName.trim() || ![timeout, minDuration, maxDuration].every(Number.isFinite) ||
            timeout <= 0 || minDuration < 0 || maxDuration < minDuration) throw new TypeError('Invalid stay options')

        let start: number | undefined
        let last = 0, segment = 0
        let timer: ReturnType<typeof setTimeout> | undefined
        function finish(report: boolean, hidden: boolean) {
            if (start === undefined) return
            const duration = Math.min(maxDuration, Math.floor(last - start))
            start = undefined
            clearTimeout(timer)
            timer = undefined
            if (report && duration >= minDuration) emit(duration, ++segment, hidden)
        }
        function checkIdle() {
            if (start === undefined) return
            const remaining = timeout - (now() - last)
            if (remaining > 0) timer = setTimeout(checkIdle, Math.ceil(remaining))
            else finish(true, false)
        }
        const sub: Stay = {
            mark() {
                const current = now()
                // 页面繁忙时超时回调可能晚于下一次操作。
                if (start !== undefined && current - last >= timeout) finish(true, false)
                last = current
                if (start === undefined) {
                    start = current
                    timer = setTimeout(checkIdle, timeout)
                }
            },
            finish,
            stop(report = true) {
                if (!subscriptions.delete(sub)) return
                if (!subscriptions.size) for (const type of activity) window.removeEventListener(type, mark, true)
                finish(report, false)
            },
        }
        if (!subscriptions.size) for (const type of activity) window.addEventListener(type, mark, { capture: true, passive: true })
        subscriptions.add(sub)
        if (active()) sub.mark()
        return () => sub.stop()
    }
    return {
        observe, resume: mark,
        suspend(report: boolean) { for (const sub of subscriptions) sub.finish(report, true) },
        clear(report: boolean) { for (const sub of subscriptions) sub.stop(report) },
    }
}
