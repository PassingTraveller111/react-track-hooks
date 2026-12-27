import { createTracker, type TrackerDependencies } from '../core'
import { getEventId, isClient } from '../utils'
import { clickProperties } from './collectors/click'
import { createCollectors } from './lifecycle'
import { browserFailures, sessionKeys } from './storage'
import type { BrowserTracker, BrowserTrackerConfig, Params } from './types'

export type * from './types'

const read = (params?: Params) => typeof params === 'function' ? params() : params

export function createBrowserTracker(config: BrowserTrackerConfig,
    deps: Partial<TrackerDependencies> = {}): BrowserTracker {
    if (!isClient()) throw new Error('createBrowserTracker requires a browser')
    const namespace = config.namespace?.trim()
    const exposureDefaults = Object.freeze({ ...config.exposureConfig })
    const stayDefaults = { ...config.pageStayConfig }
    let pageViewId = config.pageViewId ?? getEventId('page')
    let url = location.href
    let destroyed = false
    const cleanups = new Set<() => void>()
    const core = createTracker(config, {
        ...deps,
        createId: deps.createId ?? getEventId,
        context: () => ({ ...deps.context?.(), url, pageViewId }),
        storage: deps.storage ?? (namespace ? browserFailures(namespace) : undefined),
        transport: deps.transport ?? (async ({ destination, body }) => {
            const response = await fetch(destination, {
                method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body,
            })
            if (!response.ok) return 'retry'
        }),
    })
    const session = sessionKeys(namespace, () => deps.onDiagnostic?.('storage'))
    const restore = () => { void core.retry() }
    const collectors = createCollectors({
        enabled: config.enable !== false,
        session,
        now: () => performance.now(),
        onHide: () => { void core.flush() },
        onRestore: restore,
    })
    if (document.visibilityState === 'visible') restore()
    const retryTimer = setInterval(() => {
        if (document.visibilityState === 'visible') restore()
    }, 30000)
    return {
        ...core,
        get pageViewId() { return pageViewId },
        click: {
            capture(event, options) {
                return core.track(options.eventName, { ...clickProperties(event, options.params), type: 'click' }, options.delivery)
            },
        },
        exposure: {
            defaults: exposureDefaults,
            observe(element, options, legacy) {
                if (destroyed) return () => {}
                const rules = { ...options, threshold: options.threshold ?? exposureDefaults.exposureThreshold }
                if (rules.scope === undefined && exposureDefaults.exposureOnce === false) rules.scope = 'none'
                return collectors.exposure.observe(element, rules, ({ intersectionRatio, visibleDuration, boundingClientRect }) => {
                    const result = core.track(options.eventName, {
                        ...read(options.params), type: 'exposure', exposureKey: options.exposureKey,
                        intersectionRatio, visibleDuration,
                        ...(legacy && { boundingClientRect, exposureTime: Date.now() }),
                    }, options.delivery)
                    if (result.accepted) legacy?.onAccepted()
                    return result.accepted
                }, legacy?.repeatCallback)
            },
        },
        stay: {
            observe(options) {
                if (destroyed) return () => {}
                const rules = {
                    eventName: options.eventName,
                    timeout: options.timeout ?? stayDefaults.timeout,
                    minDuration: options.minDuration ?? stayDefaults.minDuration,
                    maxDuration: options.maxDuration ?? stayDefaults.maxDuration,
                }
                return collectors.stay.observe(rules, (stayTime, segment) => {
                    core.track(options.eventName, { ...read(options.params), type: 'page_stay', stayTime, segment }, options.delivery)
                })
            },
        },
        beginPage(id) {
            if (destroyed || id === pageViewId) return
            if (!id.trim()) throw new TypeError('pageViewId cannot be empty')
            collectors.clear(true)
            pageViewId = id
            url = location.href
        },
        resetSession() { if (!destroyed) session.clear() },
        setEnabled(value) {
            if (destroyed) return
            core.setEnabled(value)
            collectors.setEnabled(value)
        },
        onDestroy(cleanup) {
            if (destroyed) cleanup()
            else cleanups.add(cleanup)
            return () => { cleanups.delete(cleanup) }
        },
        destroy() {
            destroyed = true
            clearInterval(retryTimer)
            core.setEnabled(false)
            for (const cleanup of cleanups) {
                cleanups.delete(cleanup)
                try { cleanup() } catch { console.warn('[react-track-hooks] Adapter cleanup failed') }
            }
            collectors.destroy()
            return core.destroy()
        },
    }
}
