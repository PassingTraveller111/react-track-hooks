import { useCallback, useRef, type RefCallback, type RefObject } from 'react'
import type { ExposureOptions } from '../../browser'
import { bindCollectors } from '../../compat/collectors'
import { deliveryOptions, useCommitEffect, useCommitted, useOptionalTracker } from '../../react/context'
import { TrackConfig, TrackType } from '../../types'
import { getTrackGlobalConfig } from '../config'
import { submitTrack } from '../core/sendTrack'

export function useTrackExposure<T extends HTMLElement = HTMLElement>(options: ExposureOptions): RefCallback<T>
export function useTrackExposure<T extends HTMLElement = HTMLElement>(
    eventName: string, customParams?: Record<string, any>, config?: TrackConfig,
): RefObject<T>
export function useTrackExposure<T extends HTMLElement = HTMLElement>(
    input: string | ExposureOptions, customParams: Record<string, any> = {}, config: TrackConfig = {},
) {
    const tracker = useOptionalTracker()
    const page = tracker?.pageViewId
    const legacy = typeof input === 'string'
    const defaults = legacy ? (tracker ? tracker.exposure.defaults : getTrackGlobalConfig().exposureConfig) : undefined
    const once = config.exposureOnce ?? defaults?.exposureOnce ?? true
    const options: ExposureOptions = legacy ? {
        eventName: input, params: customParams, scope: once ? 'element' : 'none',
        threshold: config.exposureThreshold ?? defaults?.exposureThreshold,
        duration: config.exposureDuration, exposureKey: config.exposureKey,
    } : input
    const { eventName, exposureKey, threshold, duration = 0, root = null, rootMargin = '0px', scope } = options
    const latest = useCommitted({ options, config })
    const target = useRef<T | null>(null)
    const reported = useRef<{ key?: string }>()
    const enabled = config.enable !== false

    // Compare only binding identity and observation rules. Parameters are read at emission.
    const bind = useCallback((node: T) => {
        if (reported.current?.key !== exposureKey) reported.current = undefined
        if (!enabled || (legacy && once && reported.current)) return
        const params = () => {
            const value = latest.current.options.params
            return (typeof value === 'function' ? value() : value) ?? {}
        }
        const rules = { eventName, exposureKey, root, rootMargin, threshold, duration, scope, params,
            get delivery() {
                return legacy ? deliveryOptions(latest.current.config) : latest.current.options.delivery
            },
        } as ExposureOptions
        const repeatCallback = !once && duration === 0
        const onAccepted = () => { if (once) reported.current = { key: exposureKey } }
        if (tracker) return tracker.exposure.observe(node, rules, legacy ? { repeatCallback, onAccepted } : undefined)
        return bindCollectors(getTrackGlobalConfig().enable !== false, collectors => collectors.exposure.observe(
            node, rules, ({ intersectionRatio, boundingClientRect, visibleDuration }) => {
                const { result } = submitTrack({
                    ...params(), eventName, type: TrackType.EXPOSURE,
                    intersectionRatio, boundingClientRect, exposureTime: Date.now(),
                    ...(duration > 0 && { visibleDuration }), ...(exposureKey && { exposureKey }),
                }, latest.current.config)
                if (result.accepted) onAccepted()
                return result.accepted
            }, repeatCallback,
        ))
    }, [tracker, page, legacy, enabled, once, eventName, exposureKey, threshold, duration, root, rootMargin, scope, latest])

    const binding = useRef<{ node: T, bind: typeof bind, stop?: () => void }>()
    const sync = useCallback((node: T | null) => {
        const previous = binding.current
        if (previous && previous.node === node && previous.bind === bind) return
        previous?.stop?.()
        binding.current = node ? { node, bind, stop: bind(node) } : undefined
    }, [bind])

    // A pooled observer can immediately replay its latest sample. Wait until the
    // new props have committed before binding, but cancel removed nodes at once.
    const committed = useRef<typeof bind>()
    const attach = useCallback((node: T | null) => {
        target.current = node
        if (!node || committed.current === bind) sync(node)
    }, [bind, sync])
    useCommitEffect(() => {
        committed.current = bind
        sync(target.current)
    })
    useCommitEffect(() => () => {
        committed.current = undefined
        sync(null)
    }, [sync])

    if (!legacy && !tracker) throw new Error('Object useTrackExposure requires a TrackerProvider')
    return legacy ? target : attach
}
