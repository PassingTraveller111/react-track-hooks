import { useEffect } from 'react'
import { bindCollectors } from '../../compat/collectors'
import { deliveryOptions, useCommitted, useOptionalTracker } from '../../react/context'
import { TrackConfig, TrackType } from '../../types'
import { getTrackGlobalConfig } from '../config'
import { useTrack } from './useTrack'

export function useTrackPageStay(
    eventName: string,
    customParams: Record<string, any> = {},
    config: TrackConfig = {},
) {
    const tracker = useOptionalTracker()
    const page = tracker?.pageViewId
    const defaults = tracker ? undefined : getTrackGlobalConfig().pageStayConfig
    const enabled = config.enable !== false
    const { timeout, minDuration, maxDuration } = { ...defaults, ...config.pageStayConfig }
    const params = { ...customParams, eventName, type: TrackType.PAGE_STAY }
    const latest = useCommitted({ customParams, config })
    const { triggerTrack } = useTrack(params, config)
    const { triggerTrack: immediate } = useTrack(params, { ...config, enableBatch: false })

    useEffect(() => {
        if (!enabled) return
        const options = { eventName, timeout, minDuration, maxDuration }
        if (tracker) return tracker.stay.observe({
            ...options, params: () => latest.current.customParams,
            get delivery() { return deliveryOptions(latest.current.config) },
        })
        return bindCollectors(getTrackGlobalConfig().enable !== false, collectors => collectors.stay.observe(
            options, (stayTime, _segment, hidden) => (hidden ? immediate : triggerTrack)({ stayTime }),
        ))
    }, [tracker, page, enabled, eventName, timeout, minDuration, maxDuration, immediate, triggerTrack, latest])
}
