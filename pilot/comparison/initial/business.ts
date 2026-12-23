import { useEffect, useRef } from 'react'
import { plugin, sdk } from '../sensors'

export function useCard(id: string) {
    const ref = useRef<HTMLElement>(null)
    useEffect(() => {
        const node = ref.current!
        plugin.addExposureView(node, { eventName: 'card_exposure', properties: { cardId: id } })
        return () => plugin.removeExposureView(node)
    }, [id])
    return ref
}

export function useTrial(id: number) {
    return () => sdk.track('trial_click', { buttonId: id })
}
