import { createContext, createElement, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { BrowserTracker } from '../browser'
import type { TrackConfig } from '../types'
import type { TrackOptions } from '../core'

const Context = createContext<BrowserTracker | null>(null)

export interface TrackerProviderProps {
    tracker: BrowserTracker
    children?: ReactNode
}

/** The application owns this instance. A React subtree only owns its subscriptions. */
export function TrackerProvider({ tracker, children }: TrackerProviderProps) {
    return createElement(Context.Provider, { value: tracker }, children)
}

export function useOptionalTracker() {
    return useContext(Context)
}

export function useTracker(): BrowserTracker {
    const tracker = useOptionalTracker()
    if (!tracker) throw new Error('useTracker requires a TrackerProvider')
    return tracker
}

export const useCommitEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// A suspended or discarded render must not change callbacks on the committed tree.
export function useCommitted<T>(value: T) {
    const ref = useRef(value)
    useCommitEffect(() => { ref.current = value })
    return ref
}

export function deliveryOptions(config: TrackConfig): TrackOptions {
    return {
        batch: config.enableBatch,
        destination: config.enableBatch === false ? config.trackUrl : config.batchTrackUrl ?? config.trackUrl,
    }
}
