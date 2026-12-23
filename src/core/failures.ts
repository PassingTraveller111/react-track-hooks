import type { FailedEvent, TrackerDependencies } from './types'

/** 存储读写失败后保留本实例的内存副本，避免下一次读取旧内容覆盖新失败项。 */
export function failures(deps: TrackerDependencies, limit: number) {
    let store = deps.storage
    let records = new Map<string, FailedEvent>()
    function degrade() {
        store = undefined
        deps.onDiagnostic?.('storage')
    }
    function list() {
        if (store) {
            try {
                records = new Map(store.list().map(item => [item.event.eventId, item]))
            } catch { degrade() }
        }
        return Array.from(records.values())
    }
    function remove(id: string) {
        records.delete(id)
        try { store?.remove(id) } catch { degrade() }
    }
    function put(item: FailedEvent) {
        list()
        const id = item.event.eventId
        // 在途补报可能已被容量策略淘汰或被调用方主动清除，不得挤掉后来写入的记录。
        if (item.retryCount > 0 && !records.has(id)) return
        records.set(id, item)
        try { store?.put(item) } catch { degrade() }
        while (records.size > limit) {
            const oldest = records.keys().next().value!
            remove(oldest)
            deps.onDiagnostic?.('evicted', oldest)
        }
    }
    return { list, put, remove }
}
