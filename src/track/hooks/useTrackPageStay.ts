import { bindCollectors } from '../../compat/collectors'
import { deliveryOptions, useCommitEffect, useCommitted, useOptionalTracker } from '../../react/context'
import { TrackConfig, TrackType } from '../../types'
import { getTrackGlobalConfig } from '../config'
import { sendTrack } from '../core/sendTrack'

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
    const { trackUrl, batchTrackUrl, enableBatch, stayKey } = config
    const latest = useCommitted(customParams)

    // Layout cleanup settles the previous binding before useCommitted publishes
    // the next parameters. Ordinary parameter updates keep the active clock.
    useCommitEffect(() => {
        if (!enabled) return
        const options = { eventName, timeout, minDuration, maxDuration }
        const delivery = { trackUrl, batchTrackUrl, enableBatch }
        if (tracker) return tracker.stay.observe({
            ...options, params: () => latest.current, delivery: deliveryOptions(delivery),
        })
        return bindCollectors(getTrackGlobalConfig().enable !== false, collectors => collectors.stay.observe(
            options, (stayTime, _segment, hidden) => {
                void sendTrack({ ...latest.current, eventName, type: TrackType.PAGE_STAY, stayTime },
                    hidden ? { ...delivery, enableBatch: false } : delivery)
            },
        ))
    }, [tracker, page, enabled, eventName, stayKey, trackUrl, batchTrackUrl, enableBatch,
        timeout, minDuration, maxDuration, latest])
}
