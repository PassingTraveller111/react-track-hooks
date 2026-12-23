// Bundled into a fresh jsdom realm for every paired run. No DOM collection.
import { setTrackGlobalConfig } from '@baseline/track/config'
import { sendTrack } from '@baseline/track/core/sendTrack'
import { retryFailedTracks } from '@baseline/track/core/retryTrack'
import { createTracker } from '../../src/core'
import { startSender, sdk } from '../comparison/sender'

export function client(mode, batchConfig, diagnostic) {
    const config = { trackUrl: '/sink', batchTrackUrl: '/sink', enableBatch: true, batchConfig }
    const post = body => fetch('/sink', { method: 'POST', body })
    if (mode === 'manual') return {
        input: event => { post(JSON.stringify({ ...event, timestamp: Date.now() })).catch(() => {}) },
    }
    if (mode === 'legacy') {
        setTrackGlobalConfig(config)
        return { input: event => sendTrack(event, config), retry: () => retryFailedTracks() }
    }
    if (mode === 'sensors') {
        startSender()
        return { input: ({ eventName, ...fields }) => sdk.track(eventName, fields) }
    }
    const receipt = mode === 'receipt' || mode === 'receipt503'
    let retryTimer
    let seq = 0
    const tracker = createTracker({ ...config, enableBatch: mode !== 'single' }, {
        createId: () => 'evt-' + String(++seq).padStart(4, '0'),
        onDiagnostic: diagnostic,
        async transport(request) {
            let body = request.body
            if (receipt) {
                const tracks = JSON.parse(body).tracks.map((event, index) =>
                    ({ ...event, eventId: request.events[index].eventId }))
                body = JSON.stringify({ receipt: true, tracks })
            }
            const response = await post(body)
            if (!response.ok) {
                // Isolated alternative for a known temporary 503. Keep Core's backoff, cap and original queue.
                if (mode === 'receipt503' && response.status === 503 && retryTimer === undefined) {
                    retryTimer = setTimeout(() => {
                        retryTimer = undefined
                        void tracker.retry()
                    }, 1000)
                }
                return 'retry'
            }
            if (receipt) return response.json()
        },
    })
    return {
        input: ({ eventName, ...fields }) => tracker.track(eventName, fields),
        retry: () => tracker.retry(),
        close() { clearTimeout(retryTimer); return tracker.destroy() },
    }
}
