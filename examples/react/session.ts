import { createBrowserTracker } from 'react-track-hooks/browser'
import type { FailedEvent, TrackEvent } from 'react-track-hooks/core'

export type Entry = Omit<TrackEvent, 'context'> & {
    page: string, request: number, attempts: number, failed: boolean, stopped?: boolean
}

export function createSession() {
    const subscribers = new Set<() => void>()
    const failures = new Map<string, FailedEvent>()
    const exposed = new Set<string>()
    let request = 0, visit = 1
    let state = { entries: [] as Entry[], online: true, enabled: true, pending: 0, failed: 0, visit }
    function update(change: Partial<typeof state>) {
        state = { ...state, ...change }
        for (const fn of subscribers) fn()
    }
    const tracker = createBrowserTracker({
        trackUrl: '/demo', batchTrackUrl: '/demo/batch', enableBatch: false, pageViewId: 'visit-1',
        batchConfig: { batchSize: 3, batchInterval: 5000, maxWait: 5000 },
    }, {
        // The SDK handles batching and retries. No browser URL or real HTTP request leaves this page.
        onDiagnostic(reason, eventId) {
            if (reason === 'evicted' || reason === 'exhausted') {
                update({ entries: state.entries.map(row => row.eventId === eventId ? { ...row, stopped: true } : row) })
            }
        },
        storage: {
            list: () => [...failures.values()],
            put(record) { failures.set(record.event.eventId, record); update({ failed: failures.size }) },
            remove(id) { failures.delete(id); update({ failed: failures.size }) },
        },
        async transport({ events }) {
            request++
            const failed = !state.online
            const entries = state.entries.slice()
            let pending = state.pending
            for (const { context, ...event } of events) {
                const index = entries.findIndex(e => e.eventId === event.eventId)
                const attempts = (failures.get(event.eventId)?.retryCount ?? -1) + 2
                if (index !== -1) entries.splice(index, 1)
                if (event.protocol === 'batch' && attempts === 1) pending--
                if (event.eventName === 'trip_exposure') exposed.add(String(event.properties.tripId))
                entries.unshift({ ...event, page: String(context.pageViewId), failed, request, attempts })
            }
            update({ entries: entries.slice(0, 100), pending })
            if (failed) return 'retry'
        },
    })
    let sequence = 0
    return {
        tracker, exposed,
        subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener) } },
        snapshot: () => state,
        enable(enabled: boolean) {
            tracker.setEnabled(enabled)
            update({ enabled })
            if (enabled && state.online && failures.size) void tracker.retry(true)
        },
        async online(online: boolean) {
            update({ online })
            if (online) await tracker.retry(true)
        },
        clear() { update({ entries: [] }) },
        nextVisit() {
            exposed.clear()
            tracker.beginPage('visit-' + ++visit)
            update({ visit })
        },
        enqueue() {
            if (!state.enabled) return
            update({ pending: state.pending + 1 })
            const result = tracker.track('batch_sample', { type: 'custom', sequence: ++sequence }, { batch: true })
            if (!result.accepted) update({ pending: state.pending - 1 })
        },
    }
}
export type Session = ReturnType<typeof createSession>
