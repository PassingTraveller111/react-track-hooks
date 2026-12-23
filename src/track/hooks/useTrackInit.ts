import { useEffect } from 'react'
import type { TrackGlobalConfigInput } from '../../types'
import { setTrackGlobalConfig } from '../config'
import { DestroyBatchTracker, InitBatchTracker } from '../core/sendBatchTrack'
import { useTrackRetryListener } from '../listeners/useTrackRetryListener'

export function useTrackInit(config: TrackGlobalConfigInput) {
    useEffect(() => { setTrackGlobalConfig(config) }, [config])
    const batch = config.enableBatch ?? true
    useEffect(() => {
        if (!batch) return
        InitBatchTracker()
        return DestroyBatchTracker
    }, [batch])
    useTrackRetryListener()
}
