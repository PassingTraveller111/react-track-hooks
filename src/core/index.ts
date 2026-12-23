import { createDelivery } from './delivery'
import type { Tracker, TrackerConfig, TrackerDependencies } from './types'

export type * from './types'

export function createTracker(config: TrackerConfig, dependencies: TrackerDependencies): Tracker {
    const settings = { ...config, batchConfig: { ...config.batchConfig }, retryConfig: { ...config.retryConfig } }
    const delivery = createDelivery(() => settings, dependencies)
    return {
        track: (name, properties, options) => delivery.submit(name, properties, options).result,
        flush: delivery.flush,
        retry: delivery.retry,
        setEnabled: delivery.setEnabled,
        destroy: delivery.destroy,
    }
}
