import type { TrackerDependencies } from '../../src/core'
import { createBrowserTracker } from '../../src/browser'

// Test project only. Never pass arbitrary DOM fields, identifiers or URLs to the SDK.
const fields = new Map([
    ['trial_click', ['buttonId', 'action', 'position']],
    ['trial_success', ['requestId', 'result']],
    ['card_exposure', ['cardId', 'position', 'exposureKey']],
    ['page_stay', ['segment', 'stayTime']],
])

type Send = (event: string, properties: Record<string, unknown>) => void
export function createHandoff(pageViewId: string, send: Send, onDiagnostic?: TrackerDependencies['onDiagnostic']) {
    return createBrowserTracker({
        pageViewId, trackUrl: '/sa', enableBatch: false, retryConfig: { maxRetryTimes: 0 },
    }, {
        onDiagnostic,
        async transport({ destination, protocol, events }) {
            const [event] = events
            const keys = fields.get(event.eventName)
            if (!keys || destination !== '/sa' || protocol !== 'single' || events.length !== 1) return 'rejected'
            const data: Record<string, unknown> = { pageViewId: event.context.pageViewId }
            for (const key of keys) {
                const value = event.properties[key]
                if (value === undefined) continue
                if (typeof value !== 'string' && typeof value !== 'number') return 'rejected'
                data[key] = value
            }
            // A synchronous handoff says nothing about remote delivery. Only the SDK may retry.
            send(event.eventName, data)
        },
    })
}
