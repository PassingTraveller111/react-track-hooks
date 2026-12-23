import { createDelivery } from '../core/delivery'
import type { FailedEvent, FailureStore, TrackEvent } from '../core'
import type { FailedTrackParams, TrackGlobalConfig, TrackType } from '../types'
import { getEventId } from '../utils'

const key = 'failedTracks'
const context = () => ({ url: window.location.href, referrer: document.referrer, userAgent: navigator.userAgent })

export function writeFailures(rows: FailedTrackParams[]) {
    localStorage.setItem(key, JSON.stringify(rows))
}

export function readFailures(): FailedTrackParams[] {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    let rows
    try { rows = JSON.parse(raw) } catch { return [] }
    if (!Array.isArray(rows)) {
        writeFailures([])
        return []
    }
    return rows.filter(row => row && typeof row.eventName === 'string')
}

type Metadata = Omit<TrackEvent, 'eventName' | 'properties'>
const idOf = (row: FailedTrackParams) => row.__delivery?.eventId ?? row.id

function legacyStore(config: () => TrackGlobalConfig): FailureStore {
    // 1.0.8 没有保存投递目标和原页面。只对这些旧缓存使用当前配置兜底。
    function migrate(row: FailedTrackParams): Metadata {
        const { enableBatch, batchTrackUrl, trackUrl } = config()
        return {
            eventId: row.id, occurredAt: row.timestamp ?? row.retryTime, context: context(),
            protocol: enableBatch ? 'batch' : 'single',
            destination: enableBatch ? batchTrackUrl ?? trackUrl : trackUrl,
        }
    }

    return {
        list() {
            const rows = readFailures()
            let changed = false
            const result: FailedEvent[] = []
            for (const row of rows) {
                if (!row.id && !row.__delivery) {
                    row.id = getEventId(row.eventName)
                    changed = true
                }
                const { eventName, retryTime, retryCount = 0, __delivery, ...properties } = row
                const meta = __delivery ?? migrate(row)
                if (!meta.eventId || !meta.destination || !['single', 'batch'].includes(meta.protocol)) {
                    console.warn('跳过投递信息不完整的失败记录')
                    continue
                }
                result.push({ event: { ...meta, eventName, properties }, retryTime, retryCount })
            }
            if (changed) writeFailures(rows)
            return result
        },
        put({ event, retryTime, retryCount }) {
            const { eventName, properties, ...metadata } = event
            const row: FailedTrackParams = { id: event.eventId, ...properties, type: properties.type as TrackType,
                eventName, retryTime, retryCount, __delivery: metadata }
            const rows = readFailures()
            const index = rows.findIndex(r => idOf(r) === event.eventId)
            if (index === -1) rows.push(row)
            else rows[index] = row
            writeFailures(rows)
        },
        remove(id) {
            // 请求期间其他事件可能已写入，始终基于最新记录只删除本次确认的 ID。
            writeFailures(readFailures().filter(row => idOf(row) !== id))
        },
    }
}

export function createDefaultDelivery(config: () => TrackGlobalConfig) {
    let stopped = false
    let cancelIdle: (() => void) | undefined
    function scheduleRetry() {
        if (stopped || cancelIdle) return
        const check = () => {
            cancelIdle = undefined
            void delivery.retry()
        }
        if (window.requestIdleCallback) {
            const cancel = window.cancelIdleCallback?.bind(window)
            const handle = window.requestIdleCallback(check, { timeout: 2000 })
            cancelIdle = () => cancel?.(handle)
        } else {
            const handle = setTimeout(check, 1000)
            cancelIdle = () => clearTimeout(handle)
        }
    }

    const delivery = createDelivery(config, {
        context,
        createId: getEventId,
        storage: legacyStore(config),
        onDiagnostic: reason => {
            if (reason !== 'disabled') console.warn('埋点投递异常', reason)
        },
        async transport({ destination, body }) {
            const response = await fetch(destination, {
                method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body,
            })
            if (!response.ok) return 'retry'
            scheduleRetry()
        },
    })
    return {
        ...delivery,
        destroy() {
            stopped = true
            cancelIdle?.()
            return delivery.destroy()
        },
    }
}
