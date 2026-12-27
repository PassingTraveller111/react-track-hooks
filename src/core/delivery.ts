import { failures } from './failures'
import type { DeliveryResult, FailedEvent, Properties, TrackEvent, TrackerConfig, TrackerDependencies, TrackOptions, TrackResult } from './types'

const systemClock = {
    now: () => Date.now(),
    setTimeout: (fn: () => void, delay: number) => setTimeout(fn, delay),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
}

const batchOverhead = '{"tracks":[]}'.length

function snapshot(value: Properties): Properties {
    const copy = JSON.parse(JSON.stringify(value))
    if (!copy || typeof copy !== 'object' || Array.isArray(copy)) throw new TypeError('Invalid properties')
    return copy
}

function encode(event: TrackEvent, retry?: FailedEvent) {
    return JSON.stringify({
        ...(retry && { id: event.eventId }),
        ...event.properties, ...event.context,
        eventName: event.eventName, eventId: event.eventId, timestamp: event.occurredAt,
        ...(retry && { retryCount: retry.retryCount + 1, retryTime: retry.retryTime }),
    })
}

interface Item {
    event: TrackEvent
    json: string
    retry?: FailedEvent
}

interface Queue {
    items: Item[]
    timer?: ReturnType<typeof setTimeout>
    deadline: number
}

function positive(value: number | undefined, fallback: number) {
    return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

// 仅兼容入口需要动态配置、单发完成通知和页面监听的暂停/恢复。
export function createDelivery(config: () => TrackerConfig, deps: TrackerDependencies) {
    const clock = deps.clock ?? systemClock
    const failed = failures(deps, positive(config().maxFailures, 100))
    const queues = new Map<string, Queue>()
    const inFlight = new Set<Promise<void>>()
    let enabled = config().enable !== false
    let destroyed = false
    let retrying = false
    let pending = 0
    let sequence = 0
    const canSend = () => enabled && !destroyed
    const batchSize = () => positive(config().batchConfig?.batchSize, 10)
    const maxBytes = () => positive(config().batchConfig?.maxBytes, Infinity)
    const maxRetries = () => config().retryConfig?.maxRetryTimes ?? 3

    async function deliver(items: Item[]) {
        const { destination, protocol } = items[0].event
        const body = protocol === 'batch' ? '{"tracks":[' + items.map(i => i.json).join(',') + ']}' : items[0].json
        let result: DeliveryResult
        try {
            result = await deps.transport({
                destination, protocol, body, sentAt: clock.now(), events: items.map(i => i.event),
            })
        } catch { result = 'retry' }
        const confirmed = typeof result === 'object' ? new Set(result.confirmed) : undefined
        const rejected = typeof result === 'object' ? new Set(result.rejected) : undefined
        for (const { event, retry } of items) {
            let outcome = result
            if (confirmed) {
                outcome = confirmed.has(event.eventId) ? undefined : 'retry'
                if (rejected?.has(event.eventId)) outcome = 'rejected'
            }
            const count = retry ? retry.retryCount + 1 : 0
            if (outcome === 'retry' && count < maxRetries()) {
                failed.put({ event, retryTime: clock.now(), retryCount: count })
            } else {
                if (retry) failed.remove(event.eventId)
                if (outcome) deps.onDiagnostic?.(outcome === 'retry' ? 'exhausted' : 'rejected', event.eventId)
            }
        }
    }

    function start(items: Item[]) {
        // 注入的传输可能在第一片发出时同步暂停实例。未发出的补报仍在存储中。
        if (!canSend()) {
            if (!destroyed && !items[0].retry) {
                const destination = items[0].event.destination
                const queue = queues.get(destination) ?? { items: [], deadline: clock.now() }
                queue.items.push(...items)
                queues.set(destination, queue)
            }
            return Promise.resolve()
        }
        const task = deliver(items).finally(() => {
            inFlight.delete(task)
            if (!items[0].retry) pending -= items.length
        })
        inFlight.add(task)
        return task
    }

    function sendBatches(items: Item[]) {
        const limit = maxBytes()
        const encoder = Number.isFinite(limit) ? new TextEncoder() : undefined
        const tasks: Promise<void>[] = []
        let batch: Item[] = [], bytes = 0
        for (const item of items) {
            const size = encoder ? encoder.encode(item.json).length : 0
            if (size + batchOverhead > limit) {
                // A changed limit or the extra retry fields can make a previously valid item too large.
                if (item.retry) failed.remove(item.event.eventId)
                else pending--
                deps.onDiagnostic?.('rejected', item.event.eventId)
                continue
            }
            if (batch.length && (batch.length >= batchSize() || bytes + size + batchOverhead > limit)) {
                tasks.push(start(batch))
                batch = []
                bytes = 0
            }
            batch.push(item)
            bytes += size + 1 // 含分隔符，最后一项不需要逗号
        }
        if (batch.length) tasks.push(start(batch))
        return tasks
    }

    function drain(destination: string) {
        const queue = queues.get(destination)
        if (!queue || !canSend()) return
        queues.delete(destination)
        if (queue.timer !== undefined) clock.clearTimeout(queue.timer)
        sendBatches(queue.items)
    }

    function schedule(destination: string, queue: Queue, active = true) {
        if (queue.timer !== undefined) clock.clearTimeout(queue.timer)
        queue.timer = undefined
        if (!canSend() || !active) return
        const interval = positive(config().batchConfig?.batchInterval, 5000)
        const delay = Math.max(0, Math.min(interval, queue.deadline - clock.now()))
        queue.timer = clock.setTimeout(() => drain(destination), delay)
    }

    function submit(name: string, properties: Properties = {}, options: TrackOptions = {}):
        { result: TrackResult, completion?: Promise<void> } {
        function reject(reason: 'destroyed' | 'disabled' | 'invalid' | 'full') {
            deps.onDiagnostic?.(reason)
            return { result: { accepted: false, reason } as const }
        }
        if (!canSend()) return reject(destroyed ? 'destroyed' : 'disabled')
        const cfg = config()
        const batch = !options.immediate && (options.batch ?? cfg.enableBatch ?? !!cfg.batchTrackUrl)
        const destination = options.destination ?? (batch ? cfg.batchTrackUrl ?? cfg.trackUrl : cfg.trackUrl)
        if (typeof name !== 'string' || !name.trim() || typeof destination !== 'string' || !destination.trim()) {
            return reject('invalid')
        }
        if (pending >= positive(cfg.maxPending, 1000)) return reject('full')
        const occurredAt = clock.now()
        let event: TrackEvent
        try {
            event = {
                eventName: name, occurredAt, destination, protocol: batch ? 'batch' : 'single',
                eventId: deps.createId?.(name) ?? [name, occurredAt, ++sequence, Math.random().toString(36).slice(2)].join('_'),
                properties: snapshot(properties), context: snapshot(deps.context?.() ?? {}),
            }
        } catch { return reject('invalid') }
        if (typeof event.eventId !== 'string' || !event.eventId.trim()) return reject('invalid')
        if (!canSend()) return reject(destroyed ? 'destroyed' : 'disabled')
        const item = { event, json: encode(event) }
        if (batch && Number.isFinite(maxBytes()) && new TextEncoder().encode(item.json).length + batchOverhead > maxBytes()) {
            return reject('invalid')
        }
        const result = { accepted: true, eventId: event.eventId } as const
        pending++
        if (!batch) return { result, completion: start([item]) }
        const queue = queues.get(destination) ?? {
            items: [], deadline: occurredAt + positive(cfg.batchConfig?.maxWait, Infinity),
        }
        queue.items.push(item)
        queues.set(destination, queue)
        if (queue.items.length >= batchSize()) drain(destination)
        else schedule(destination, queue)
        return { result }
    }

    async function retry(force = false) {
        if (retrying || !canSend()) return
        retrying = true
        try {
            const { initialDelay = 1000, delayMultiplier = 2 } = config().retryConfig ?? {}
            const batches = new Map<string, Item[]>()
            for (const record of failed.list()) {
                if (!canSend()) break
                const { event, retryTime, retryCount } = record
                if (retryCount >= maxRetries()) {
                    failed.remove(event.eventId)
                    deps.onDiagnostic?.('exhausted', event.eventId)
                    continue
                }
                if (!force && clock.now() - retryTime < initialDelay * delayMultiplier ** retryCount) continue
                const item = { event, retry: record, json: encode(event, record) }
                if (event.protocol === 'single') {
                    await start([item])
                } else {
                    const group = batches.get(event.destination) ?? []
                    group.push(item)
                    batches.set(event.destination, group)
                }
            }
            for (const items of batches.values()) {
                if (!canSend()) break
                await Promise.all(sendBatches(items))
            }
        } finally { retrying = false }
    }

    function setEnabled(value: boolean) {
        if (destroyed || enabled === value) return
        enabled = value
        for (const [destination, queue] of queues) schedule(destination, queue)
    }

    function setBatchTimers(active: boolean) {
        // 只清理已注册的定时器，后续调用仍可独立入队（兼容 1.0.8）。
        for (const [destination, queue] of queues) schedule(destination, queue, active)
    }

    async function flush() {
        if (!canSend()) return
        for (const destination of Array.from(queues.keys())) drain(destination)
        await Promise.all(inFlight)
    }

    async function destroy() {
        setEnabled(false)
        destroyed = true
        queues.clear()
        await Promise.all(inFlight)
    }

    return { submit, flush, setEnabled, setBatchTimers, retry, destroy }
}
