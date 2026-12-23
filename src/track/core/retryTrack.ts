import { readFailures, writeFailures } from '../../compat/defaultDelivery'
import type { FailedTrackParams } from '../../types'
import { isClient } from '../../utils'
import { getDefaultDelivery } from '../config'

export function getFailedTracks(): FailedTrackParams[] {
    if (!isClient()) return []
    try { return readFailures() } catch { return [] }
}

export function saveFailedTracks(tracks: FailedTrackParams[]) {
    if (!isClient()) return
    try { writeFailures(tracks) } catch { console.warn('保存失败埋点数据失败') }
}

export async function retryFailedTracks(force = false) {
    if (isClient()) await getDefaultDelivery().retry(force)
}
