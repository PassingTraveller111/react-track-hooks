import { useCallback, type MouseEvent as ReactMouseEvent } from 'react'
import { clickProperties } from '../../browser/collectors/click'
import { deliveryOptions, useCommitted, useOptionalTracker } from '../../react/context'
import { TrackConfig, TrackType } from '../../types'
import { useTrack } from './useTrack'

export function useTrackClick(eventName: string, customParams: Record<string, any> = {}, config: TrackConfig = {}) {
    const tracker = useOptionalTracker()
    const latest = useCommitted({ eventName, customParams, config })
    const { triggerTrack } = useTrack({ eventName, type: TrackType.CLICK, ...customParams }, config)
    return useCallback((event?: ReactMouseEvent, extraParams = {}) => {
        const native = event?.nativeEvent
        const { eventName, customParams, config } = latest.current
        if (config.enable === false) return
        if (tracker && native) {
            tracker.click.capture(native, {
                eventName, params: { ...customParams, ...extraParams }, delivery: deliveryOptions(config),
            })
        } else triggerTrack(clickProperties(native ?? event, extraParams))
    }, [tracker, latest, triggerTrack])
}
