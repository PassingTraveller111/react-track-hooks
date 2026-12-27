export type Properties = Readonly<Record<string, unknown>>
export type TrackResult =
    | { accepted: true, eventId: string }
    | { accepted: false, reason: 'disabled' | 'invalid' | 'full' | 'destroyed' }

export interface TrackOptions {
    batch?: boolean
    destination?: string
    immediate?: boolean
}

export interface TrackerConfig {
    trackUrl: string
    batchTrackUrl?: string
    enable?: boolean
    enableBatch?: boolean
    batchConfig?: { batchSize?: number, batchInterval?: number, maxWait?: number, maxBytes?: number }
    retryConfig?: { maxRetryTimes?: number, initialDelay?: number, delayMultiplier?: number }
    maxPending?: number
    maxFailures?: number
}

export interface TrackEvent {
    readonly eventId: string
    readonly eventName: string
    readonly properties: Properties
    readonly context: Properties
    readonly occurredAt: number
    readonly destination: string
    readonly protocol: 'single' | 'batch'
}

export interface FailedEvent {
    event: TrackEvent
    retryTime: number
    retryCount: number
}

export interface FailureStore {
    list(): FailedEvent[]
    put(record: FailedEvent): void
    remove(eventId: string): void
}

export interface DeliveryRequest {
    destination: string
    protocol: TrackEvent['protocol']
    sentAt: number
    events: readonly TrackEvent[]
    /** 单条 JSON 或 { tracks: [...] }。每条事件的 eventId 在首发和补报时保持一致。 */
    body: string
}

export type Diagnostic = 'invalid' | 'disabled' | 'full' | 'destroyed' | 'storage' | 'exhausted' | 'evicted' | 'rejected'

/** 显式逐条回执。未列出的 ID 暂未确认，保留到下一次重试。 */
export interface DeliveryReceipt {
    confirmed: readonly string[]
    rejected?: readonly string[]
}
export type DeliveryResult = void | 'retry' | 'rejected' | DeliveryReceipt

export interface TrackerDependencies {
    /** 无返回值代表整批确认，也可按 ID 回执。异常或 retry 可补报，rejected 为永久拒收。 */
    transport(request: DeliveryRequest): Promise<DeliveryResult>
    storage?: FailureStore
    context?: () => Properties
    createId?: (name: string) => string
    clock?: {
        now(): number
        setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>
        clearTimeout(timer: ReturnType<typeof setTimeout>): void
    }
    onDiagnostic?: (reason: Diagnostic, eventId?: string) => void
}

export interface Tracker {
    track(name: string, properties?: Properties, options?: TrackOptions): TrackResult
    flush(): Promise<void>
    retry(force?: boolean): Promise<void>
    setEnabled(enabled: boolean): void
    destroy(): Promise<void>
}
