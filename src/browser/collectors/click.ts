import type { Properties } from '../../core'

export function clickProperties(event: Pick<MouseEvent, 'clientX' | 'clientY'> | undefined, params?: Properties) {
    return { clientX: event?.clientX ?? 0, clientY: event?.clientY ?? 0, ...params }
}
