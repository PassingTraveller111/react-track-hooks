import { createCollectors } from '../browser/lifecycle'

// 旧入口按需共享一组页面监听。每个 Hook 只释放自己的绑定。
let current: ReturnType<typeof createCollectors> | undefined
let bindings = 0

export function bindCollectors(enabled: boolean, bind: (collectors: ReturnType<typeof createCollectors>) => () => void) {
    const collectors = current ??= createCollectors({
        enabled, now: () => performance.now(), session: new Set<string>(),
    })
    bindings++
    function release() {
        if (--bindings === 0) {
            collectors.destroy()
            current = undefined
        }
    }
    try {
        const stop = bind(collectors)
        return () => { stop(); release() }
    } catch (error) {
        release()
        throw error
    }
}

export function setCollectorsEnabled(enabled: boolean) {
    current?.setEnabled(enabled)
}
