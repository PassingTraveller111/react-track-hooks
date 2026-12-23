import { useEffect, useRef } from 'react'
import type { Product, Trial } from '../Screen'
import { plugin, sdk } from '../sensors'

export function Card({ id }: Product) {
    const ref = useRef<HTMLElement>(null)
    useEffect(() => {
        const node = ref.current!
        plugin.addExposureView(node, { eventName: 'card_exposure', properties: { cardId: id } })
        return () => plugin.removeExposureView(node)
    }, [id])
    return <article ref={ref}>{id}</article>
}

export function Button({ id }: Trial) {
    return <button onClick={() => sdk.track('trial_click', { buttonId: id })}><i>{id}</i></button>
}
