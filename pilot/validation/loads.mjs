export const modes = ['manual', 'legacy', 'single', 'batch', 'receipt', 'sensors']
export const settings = {
    seed: 42, epoch: 1767225600000, latencyMs: 10, retryMs: 30000, networkRestoreMs: 10000,
    batchConfig: { batchSize: 10, batchInterval: 5000, maxWait: 5000 },
    warmups: 2, repeats: 10, windowMs: 60000, finalMs: 300000,
}
export const loads = {
    regular: [1000, 50], burst: [1000, 1], sparse: [8, 4000],
    offline: [50, 50], unavailable: [50, 50], lostAck: [50, 50], partial: [50, 50],
}
export function inputs(load) {
    const [count, gap] = loads[load]
    return Array.from({ length: count }, (_, i) => ({
        at: i * gap, event: { eventName: 'delivery_probe', sourceId: String(i + 1).padStart(4, '0'), payload: 'x'.repeat(64) },
    }))
}
export function percentile(sorted, fraction) {
    return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null
}
export function summarize({ expected, requests, received, written, diagnostics }, cutoff) {
    const start = new Map(expected.map(({ event, at }) => [event.sourceId, at]))
    const first = new Map()
    let duplicates = 0, unknown = 0, late = 0, changedTime = 0
    for (const { at, event } of written) {
        const id = event.sourceId
        if (!start.has(id) || event.eventName !== 'delivery_probe' || event.payload !== 'x'.repeat(64)) {
            unknown++
            continue
        }
        if (first.has(id)) { duplicates++; continue }
        if (event.timestamp !== settings.epoch + start.get(id)) changedTime++
        if (at > cutoff) late++
        first.set(id, { at, elapsed: at - start.get(id) })
    }
    const delays = [...first.values()].filter(entry => entry.at <= cutoff).map(x => x.elapsed).sort((a,b) => a-b)
    const attempts = requests.length
    return {
        count: start.size, attempts, received: received.length, written: written.length,
        unique60: delays.length, late, missing300: start.size - first.size, duplicates, unknown, changedTime,
        rejected: diagnostics.filter(d => d.reason === 'rejected').length,
        perThousand: 1000 * attempts / start.size,
        bytesPerThousand: Math.round(requests.reduce((n, row) => n + row.bytes, 0) * 1000 / start.size),
        p50Ms: percentile(delays, .50), p95Ms: percentile(delays, .95),
    }
}
