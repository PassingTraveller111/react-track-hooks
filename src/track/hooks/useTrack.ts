import { useCallback } from 'react'
import type { TrackConfig, TrackParams } from '../../types'
import { deliveryOptions, useCommitted, useOptionalTracker } from '../../react/context'
import { sendTrack } from '../core/sendTrack'

export const useTrack = (params: TrackParams, config: TrackConfig = {}) => {
    const tracker = useOptionalTracker()
    const latest = useCommitted({ params, config })
    const triggerTrack = useCallback((extra = {}) => {
        const { params, config } = latest.current
        const merged = { ...params, ...extra }
        if (!tracker) return void sendTrack(merged, config)
        if (config.enable === false) return
        const { eventName, ...properties } = merged
        tracker.track(eventName, properties, deliveryOptions(config))
    }, [tracker, latest])
    return { triggerTrack }
}
