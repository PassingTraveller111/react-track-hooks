import type { Properties, Tracker, TrackerConfig, TrackOptions, TrackResult } from '../core'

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

export interface BrowserTrackerConfig extends TrackerConfig {
    pageViewId?: string
    /** 指定稳定且独占的命名空间以支持刷新后补报和会话去重。 */
    namespace?: string
}

export interface BrowserTracker extends Tracker {
    readonly pageViewId: string
    click: { capture(event: MouseEvent, options: ClickOptions): TrackResult }
    exposure: {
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
