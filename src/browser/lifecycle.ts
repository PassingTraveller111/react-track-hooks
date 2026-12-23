import { createExposures, type SessionKeys } from './collectors/exposure'
import { createStays } from './collectors/stay'

export function createCollectors(options: {
    enabled: boolean
    now: () => number
    session: SessionKeys
    onHide?: () => void
    onRestore?: () => void
}) {
    let enabled = options.enabled
    let away = false
    let disposed = false
    const active = () => !disposed && enabled && !away && document.visibilityState === 'visible'
    let running = active()
    const exposure = createExposures(options.now, active, options.session)
    const stay = createStays(options.now, active)

    function sync() {
        if (running === active()) return
        running = active()
        if (running) {
            exposure.resume()
            stay.resume()
            options.onRestore?.()
        } else {
            exposure.suspend()
            stay.suspend(enabled)
            if (enabled) options.onHide?.()
        }
    }
    function leave() { away = true; sync() }
    function enter() { away = false; sync() }
    function online() { if (active()) options.onRestore?.() }
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', enter)
    window.addEventListener('online', online)

    function clear(report: boolean) {
        exposure.clear()
        stay.clear(report)
    }
    function destroy() {
        if (disposed) return
        disposed = true
        document.removeEventListener('visibilitychange', sync)
        window.removeEventListener('pagehide', leave)
        window.removeEventListener('pageshow', enter)
        window.removeEventListener('online', online)
        clear(false)
    }
    return { exposure, stay, clear, destroy, setEnabled(value: boolean) { enabled = value; sync() } }
}
