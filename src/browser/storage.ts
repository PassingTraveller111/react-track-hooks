import type { FailureStore, FailedEvent } from '../core'
import type { SessionKeys } from './collectors/exposure'

export function browserFailures(namespace: string): FailureStore {
    const key = 'react-track-hooks:failures:' + namespace
    function list(): FailedEvent[] {
        const raw = localStorage.getItem(key)
        return raw ? JSON.parse(raw) : []
    }
    function without(id: string) {
        return list().filter(r => r.event.eventId !== id)
    }
    return {
        list,
        put(record) {
            localStorage.setItem(key, JSON.stringify([...without(record.event.eventId), record]))
        },
        remove(id) {
            const rows = without(id)
            if (rows.length) localStorage.setItem(key, JSON.stringify(rows))
            else localStorage.removeItem(key)
        },
    }
}

export function sessionKeys(namespace: string | undefined, onError: () => void): SessionKeys {
    const key = 'react-track-hooks:exposures:' + namespace
    let seen: Set<string> | undefined
    let persistent = !!namespace
    function tryStorage(fn: () => void) {
        if (!persistent) return
        try { fn() } catch { persistent = false; onError() }
    }
    function load() {
        if (!seen) {
            seen = new Set()
            tryStorage(() => { seen = new Set(JSON.parse(sessionStorage.getItem(key) ?? '[]')) })
        }
        return seen
    }
    return {
        has: id => load().has(id),
        add(id) {
            const keys = load()
            keys.add(id)
            tryStorage(() => sessionStorage.setItem(key, JSON.stringify(Array.from(keys))))
        },
        clear() {
            seen = new Set()
            tryStorage(() => sessionStorage.removeItem(key))
        },
    }
}
