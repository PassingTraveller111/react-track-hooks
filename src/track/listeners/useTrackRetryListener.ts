import { useEffect } from 'react'
import { retryFailedTracks } from '../core/retryTrack'

let subscribers = 0
let dispose: (() => void) | undefined

function subscribe() {
    function restore() {
        if (document.visibilityState === 'visible') void retryFailedTracks()
    }
    const startup = setTimeout(restore, 3000)
    let idle: number | undefined
    const timer = setInterval(() => {
        if (window.requestIdleCallback) {
            if (idle !== undefined) return
            idle = window.requestIdleCallback(() => {
                idle = undefined
                restore()
            }, { timeout: 30000 })
        } else restore()
    }, 30000)
    document.addEventListener('visibilitychange', restore)
    window.addEventListener('online', restore)
    return () => {
        clearTimeout(startup)
        clearInterval(timer)
        if (idle !== undefined) window.cancelIdleCallback?.(idle)
        document.removeEventListener('visibilitychange', restore)
        window.removeEventListener('online', restore)
    }
}

/** 多个订阅共用监听，最后一个卸载时释放定时器和事件。 */
export function useTrackRetryListener() {
    useEffect(() => {
        if (++subscribers === 1) dispose = subscribe()
        return () => {
            if (--subscribers === 0) {
                dispose?.()
                dispose = undefined
            }
        }
    }, [])
}
