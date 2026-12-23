import { useEffect, useLayoutEffect, useRef } from 'react'
import { completed, plugin, sdk, seen } from '../sensors'
import type { Trial } from '../Screen'

export function useCard(id: string, position: number) {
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
    return ref
}

export function useTrial({ id, submit }: Trial) {
    return () => {
        sdk.track('trial_click', { buttonId: id })
        submit(requestId => {
            if (completed.has(requestId)) return
            completed.add(requestId)
            sdk.track('trial_success', { requestId })
        })
    }
}
