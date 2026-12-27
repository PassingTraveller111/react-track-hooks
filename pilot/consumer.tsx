// Compiled against the unpacked npm package, not source aliases.
import {
    TrackerProvider, useTracker, useTrack, useTrackExposure, useTrackPageStay, useTrackClick, useTrackCustom,
    useTrackFirstRender, useTrackRetryListener, setTrackGlobalConfig, getTrackGlobalConfig,
    InitBatchTracker, DestroyBatchTracker, saveFailedTracks, getFailedTracks, retryFailedTracks, TrackType,
} from 'react-track-hooks'
import { createBrowserTracker } from 'react-track-hooks/browser'

export function ExistingPage() {
    useTrackRetryListener()
    const ref = useTrackExposure<HTMLDivElement>('card', { id: 42 }, { exposureThreshold: 0.5, exposureOnce: true })
    const current: HTMLDivElement | null = ref.current
    const click = useTrackClick('click', {}, { enableBatch: false })
    const success = useTrackCustom('success')
    const { triggerTrack } = useTrack({ eventName: 'custom', type: TrackType.CUSTOM })
    useTrackFirstRender('impression')
    useTrackPageStay('stay', {}, { stayKey: 'trip', pageStayConfig: { timeout: 1000 } })
    return <div ref={ref} onClick={e => { click(e); success(); triggerTrack({ current: !!current }) }} />
}

export function ExistingEntry() {
    setTrackGlobalConfig(getTrackGlobalConfig())
    InitBatchTracker()
    saveFailedTracks(getFailedTracks())
    void retryFailedTracks(true)
    DestroyBatchTracker()
}

function Card() {
    const tracker = useTracker()
    const ref = useTrackExposure<HTMLButtonElement>({ eventName: 'card', exposureKey: '42', scope: 'page' })
    // @ts-expect-error object options return a callback, unlike the legacy ref
    void ref.current
    // @ts-expect-error page-wide deduplication needs a business key
    useTrackExposure({ eventName: 'invalid', scope: 'page' })
    return <button ref={ref} onClick={() => tracker.track('save')} />
}

export function clientTracker() {
    return createBrowserTracker({
        trackUrl: '/track', batchConfig: { batchSize: 4 },
        exposureConfig: { exposureThreshold: 0.9 }, pageStayConfig: { minDuration: 5000 },
    })
}

export function ClientEntry({ tracker }: { tracker: ReturnType<typeof clientTracker> }) {
    return <TrackerProvider tracker={tracker}><Card /></TrackerProvider>
}
