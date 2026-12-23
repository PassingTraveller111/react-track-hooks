import type { TrackConfig, TrackParams } from '../../types'
import { isClient } from '../../utils'
import { getDefaultDelivery, getTrackGlobalConfig } from '../config'

export function submitTrack(params: TrackParams, config: TrackConfig = {}) {
    if (!isClient() || config.enable === false) return {
        result: { accepted: false, reason: 'disabled' } as const, completion: undefined,
    }
    const global = getTrackGlobalConfig()
    const batch = config.enableBatch ?? global.enableBatch ?? true
    const destination = batch
        ? config.batchTrackUrl ?? global.batchTrackUrl ?? global.trackUrl
        : config.trackUrl ?? global.trackUrl
    const { eventName, ...properties } = params
    return getDefaultDelivery().submit(eventName, properties, {
        destination, immediate: !batch, batch,
    })
}

export async function sendTrack(params: TrackParams, config: TrackConfig = {}) {
    const { completion } = submitTrack(params, config)
    // 旧单发调用等待首次请求完成，批量调用只等待入队。
    await completion
}
