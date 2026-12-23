import { useTrackClick, useTrackExposure, useTracker } from '../../../src'
import type { Product, Trial } from '../Screen'

const completed = new Set<string>()

export function Card({ id, position }: Product) {
    const ref = useTrackExposure({
        eventName: 'card_exposure', params: { cardId: id, position }, threshold: 0.5, duration: 1000,
        scope: 'page', exposureKey: id,
    })
    return <article ref={ref}>{id}</article>
}

export function Button({ id, submit }: Trial) {
    const tracker = useTracker()
    const click = useTrackClick('trial_click', { buttonId: id })
    return <button onClick={e => {
        click(e)
        submit(requestId => {
            if (completed.has(requestId)) return
            completed.add(requestId)
            tracker.track('trial_success', { requestId })
        })
    }}><i>{id}</i></button>
}
