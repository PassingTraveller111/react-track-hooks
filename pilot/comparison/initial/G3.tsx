import { useTrackClick, useTrackExposure } from '../../../src'
import type { Product, Trial } from '../Screen'

export function Card({ id }: Product) {
    const ref = useTrackExposure({
        eventName: 'card_exposure', params: { cardId: id }, threshold: 0.5, duration: 1000,
        scope: 'page', exposureKey: id,
    })
    return <article ref={ref}>{id}</article>
}

export function Button({ id }: Trial) {
    const click = useTrackClick('trial_click', { buttonId: id })
    return <button onClick={click}><i>{id}</i></button>
}
