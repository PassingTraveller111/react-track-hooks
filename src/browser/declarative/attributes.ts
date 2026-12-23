import type { ExposureOptions } from '../types'

export type WarningHandler = (reason: string) => void

export function properties(element: Element) {
    const id = element.getAttribute('data-track-id')
    const position = element.getAttribute('data-track-position')
    return {
        ...(id !== null && { id }),
        ...(position !== null && { position }),
    }
}

export function createParser(allowed: readonly string[] | undefined, warn: WarningHandler) {
    const names = allowed && new Set(allowed)

    function event(element: Element, type: 'click' | 'exposure') {
        const attribute = 'data-track-' + type
        const raw = element.getAttribute(attribute)
        if (raw === null) return
        const name = raw.trim()
        if (name && (!names || names.has(name))) return name
        warn(attribute + ' must specify an allowed, nonempty event name')
    }

    function number(element: Element, key: string, fallback: number) {
        const value = element.getAttribute('data-track-' + key)?.trim()
        if (value === undefined) return fallback
        return /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN
    }

    function exposure(element: Element): ExposureOptions | undefined {
        const eventName = event(element, 'exposure')
        if (!eventName) return
        const threshold = number(element, 'threshold', 0.5)
        const duration = number(element, 'duration', 0)
        const scope = element.getAttribute('data-track-scope')?.trim() ?? 'element'
        const exposureKey = element.getAttribute('data-track-key')?.trim() || undefined
        if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
            warn('data-track-threshold must be between 0 and 1')
            return
        }
        if (!Number.isSafeInteger(duration) || duration < 0) {
            warn('data-track-duration must be a nonnegative integer in milliseconds')
            return
        }
        const common = { eventName, threshold, duration, params: () => properties(element) }
        if (scope === 'element' || scope === 'none') return { ...common, scope, exposureKey }
        if (scope === 'page' || scope === 'session') {
            if (exposureKey) return { ...common, scope, exposureKey }
            warn('data-track-key is required for page or session scope')
            return
        }
        warn('data-track-scope must be element, page, session or none')
    }
    return { event, exposure }
}
