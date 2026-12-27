import type { Properties, Tracker, TrackerConfig, TrackOptions, TrackResult } from '../core'
import type { TrackGlobalConfig } from '../types'

export type Params = Properties | (() => Properties)
export interface ClickOptions {
    eventName: string
    delivery?: TrackOptions
    params?: Properties
}

export type ExposureOptions = {
    eventName: string
    delivery?: TrackOptions
    params?: Params
    threshold?: number
    duration?: number
    root?: Element | null
    rootMargin?: string
} & (
    | { scope: 'page' | 'session', exposureKey: string }
    | { scope?: 'element' | 'none', exposureKey?: string }
)

export interface StayOptions {
    eventName: string
    delivery?: TrackOptions
    params?: Params
    timeout?: number
    minDuration?: number
    maxDuration?: number
}

export interface BrowserTrackerConfig extends TrackerConfig, Pick<TrackGlobalConfig, 'exposureConfig' | 'pageStayConfig'> {
    pageViewId?: string
    /** 指定稳定且独占的命名空间以支持刷新后补报和会话去重。 */
    namespace?: string
}

export interface BrowserTracker extends Tracker {
    readonly pageViewId: string
    click: { capture(event: MouseEvent, options: ClickOptions): TrackResult }
    exposure: {
        /** 字符串式 Hook 也需要在绑定前确定是否只上报一次。 */
        readonly defaults?: Readonly<BrowserTrackerConfig['exposureConfig']>
        observe(element: Element, options: ExposureOptions, legacy?: {
            repeatCallback: boolean
            onAccepted(): void
        }): () => void
    }
    stay: { observe(options: StayOptions): () => void }
    beginPage(pageViewId: string): void
    resetSession(): void
    /** Register adapter cleanup. Returns a function that cancels the registration. */
    onDestroy(cleanup: () => void): () => void
}
