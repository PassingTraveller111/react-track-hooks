import type { RefObject } from 'react'
import { TrackerProvider, useTracker, useTrackClick, useTrackExposure, useTrackPageStay } from '../src'
import type { BrowserTracker } from '../src/browser'
import { Panel, type Props } from './Pilot'
import { button, card } from './scenarios'

export type Fallback = {
    target?: RefObject<HTMLElement>
    click?: ReturnType<typeof useTrackClick>
    success?: (params: { requestId: string, result: string }) => void
}

function Stay() {
    useTrackPageStay('page_stay')
    return null
}

function Recommendation({ fallback, ...props }: Props & { fallback?: Fallback }) {
    const tracker = useTracker()
    const params = card(props.cardId)
    const target = useTrackExposure({
        eventName: 'card_exposure', exposureKey: params.exposureKey, params,
        threshold: 0.5, duration: 1000, scope: 'page',
    })
    const click = useTrackClick('trial_click', button)
    return <Panel {...props} target={fallback?.target ?? target} click={fallback?.click ?? click}
        success={fallback?.success ?? (fields => { tracker.track('trial_success', fields) })} />
}

export function ReactPilot({ tracker, stay, ...props }: Props & {
    tracker: BrowserTracker, stay: boolean, fallback?: Fallback,
}) {
    return <TrackerProvider tracker={tracker}>
        {stay && <Stay />}
        <Recommendation {...props} />
    </TrackerProvider>
}
