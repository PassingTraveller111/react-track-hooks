import type { TrackConfig } from '../../types'
import { isClient } from '../../utils'
import { getDefaultDelivery } from '../config'

/** 目标在入队时已确定，保留旧调用签名，刷新时不能改投。 */
export async function processBatchQueue(_config: TrackConfig = {}) {
    if (isClient()) await getDefaultDelivery().flush()
}

function onVisibilityChange() {
    if (document.visibilityState === 'hidden') void processBatchQueue()
}

function onPageHide() { void processBatchQueue() }

export function InitBatchTracker(_config: TrackConfig = {}) {
    if (!isClient()) return
    getDefaultDelivery().setBatchTimers(true)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
}

export function DestroyBatchTracker() {
    if (!isClient()) return
    getDefaultDelivery().setBatchTimers(false)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', onPageHide)
}
