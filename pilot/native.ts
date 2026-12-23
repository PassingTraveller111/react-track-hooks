import { createBrowserTracker } from '../src/browser'
import { pageViewId } from './scenarios'

export function createPilotTracker(batch = false) {
    return createBrowserTracker({
        trackUrl: '/track', enableBatch: batch, batchConfig: { batchSize: 2 }, pageViewId,
    })
}
