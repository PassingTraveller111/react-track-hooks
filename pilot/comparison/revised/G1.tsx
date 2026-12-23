import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Product, Trial } from '../Screen'
import { completed, plugin, sdk, seen } from '../sensors'

export function Card({ id, position }: Product) {
    const ref = useRef<HTMLElement>(null)
    const latest = useRef(position)
    useLayoutEffect(() => { latest.current = position }, [position])
    useEffect(() => {
        const node = ref.current!
        plugin.addExposureView(node, {
            eventName: 'card_exposure', properties: { cardId: id, exposureKey: id },
            listener: { shouldExpose(_, props) {
                if (seen.has(id)) return false
                seen.add(id)
                props.position = latest.current
                return true
            } },
        })
        return () => plugin.removeExposureView(node)
    }, [id])
    return <article ref={ref}>{id}</article>
}

export function Button({ id, submit }: Trial) {
    return <button onClick={() => {
        sdk.track('trial_click', { buttonId: id })
        submit(requestId => {
            if (completed.has(requestId)) return
            completed.add(requestId)
            sdk.track('trial_success', { requestId })
        })
    }}><i>{id}</i></button>
}
