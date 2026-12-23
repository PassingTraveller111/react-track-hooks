// Pilot decisions are local and advisory. No remote configuration or publishing API.
export const stages = ['internal', 1, 10, 50, 100]
export const events = ['trial_click', 'trial_success', 'card_exposure', 'page_stay']
const nonempty = x => typeof x === 'string' && !!x.trim()
const count = n => Number.isSafeInteger(n) && n >= 0
const thresholds = { correctnessDelta: -0.001, p95Increase: 0.10 }
const fields = ['misroutes', 'forbiddenFields', 'disabledRequests', 'duplicateWrites', 'unmatched']

// Stable cohort across event types and percentage changes. Use an opaque user OR session key throughout.
export function bucket(unit, salt) {
    if (!nonempty(unit) || !nonempty(salt)) throw new TypeError('Missing cohort key or salt')
    let value = 2166136261
    for (const char of JSON.stringify([salt, unit])) value = Math.imul(value ^ char.codePointAt(0), 16777619)
    value ^= value >>> 16
    return (Math.imul(value, 0x45d9f3b) >>> 0) % 10000
}

export function owner({ unit, internal, eventName }, { stage, salt, enabled }) {
    if (!events.includes(eventName) || !Array.isArray(enabled) || !enabled.includes(eventName) || !stages.includes(stage) ||
        !nonempty(unit) || !nonempty(salt)) return 'legacy'
    const included = stage === 'internal' ? internal === true : bucket(unit, salt) < stage * 100
    return included ? 'candidate' : 'legacy'
}

function validResult(row) {
    return typeof row?.correct === 'boolean' && ((row.latencyMs === null && !row.correct) ||
        (Number.isFinite(row.latencyMs) && row.latencyMs >= 0))
}

// Both paths must be observed on the same business action. A missing delivery stays in the denominator.
export function pairedInterval(rows, eventName, version, repetitions = 2000) {
    if (!events.includes(eventName) || !nonempty(version) || !Array.isArray(rows) || !count(repetitions) || repetitions < 100) {
        throw new TypeError('Invalid paired sample')
    }
    const units = new Map(), ids = new Set()
    const baseline = [], candidate = []
    for (const row of rows) {
        if (!nonempty(row?.sourceId) || ids.has(row.sourceId) || !nonempty(row.unit) ||
            row.eventName !== eventName || row.version !== version ||
            !validResult(row.baseline) || !validResult(row.candidate)) {
            throw new TypeError('Unpaired, duplicate or incompatible action')
        }
        ids.add(row.sourceId)
        if (!units.has(row.unit)) units.set(row.unit, { index: units.size, n: 0, delta: 0 })
        const group = units.get(row.unit)
        group.n++
        group.delta += Number(row.candidate.correct) - Number(row.baseline.correct)
        for (const [path, times] of [[row.baseline, baseline], [row.candidate, candidate]]) {
            if (path.latencyMs !== null) times.push([path.latencyMs, group.index])
        }
    }
    const groups = [...units.values()]
    const size = groups.length
    const weights = new Uint32Array(size)
    for (const list of [baseline, candidate]) list.sort((a,b) => a[0] - b[0])
    function p95(list) {
        let total = 0
        for (const entry of list) total += weights[entry[1]]
        if (!total) return null
        let rank = Math.ceil(.95 * total)
        for (const entry of list) {
            rank -= weights[entry[1]]
            if (rank <= 0) return entry[0]
        }
    }
    function compare() {
        let delta = 0, n = 0
        for (const group of groups) {
            n += group.n * weights[group.index]
            delta += group.delta * weights[group.index]
        }
        const a = p95(baseline), b = p95(candidate)
        return { correctnessDelta: n ? delta / n : null, p95Increase: a > 0 && b !== null ? b / a - 1 : null }
    }
    weights.fill(1)
    const result = { units: size, actions: rows.length, measured: compare(), interval: null }
    if (size < 2) return result
    let seed = 42
    const deltas = [], increases = []
    for (let i = 0; i < repetitions; i++) {
        weights.fill(0)
        for (let j = 0; j < size; j++) {
            seed = seed * 16807 % 2147483647
            weights[Math.floor(seed / 2147483647 * size)]++
        }
        const sample = compare()
        deltas.push(sample.correctnessDelta)
        if (sample.p95Increase !== null) increases.push(sample.p95Increase)
    }
    const bounds = list => {
        list.sort((a,b) => a-b)
        return [.025, .975].map(q => list[Math.ceil(q * repetitions) - 1])
    }
    result.interval = { correctnessDelta: bounds(deltas), p95Increase: increases.length === repetitions ? bounds(increases) : null }
    return result
}

export function evaluate(record) {
    const { stage, eventName, version, safety, approvals, pairs, hours, minUnits } = record
    const blocked = (decision, reasons, stats) => ({ decision, reasons, stats, next: null })
    const violations = fields.slice(0, 3).filter(key => safety?.[key] > 0)
    if (violations.length) return blocked('QUARANTINE', violations)
    if (safety?.duplicateWrites > 0 || record.deterministicPassed === false) {
        return blocked('ROLLBACK', ['deterministic-or-duplicate'])
    }
    if (!stages.includes(stage) || !events.includes(eventName) || !nonempty(version)) {
        return blocked('HOLD', ['invalid-scope'])
    }
    const reasons = []
    if (!fields.every(key => count(safety?.[key]) && safety[key] === 0)) reasons.push('incomplete-safety-evidence')
    if (!Number.isFinite(hours) || hours < 24) reasons.push('under-24-hours')
    for (const key of ['deterministicPassed', 'manualRollback', 'receiptVerified', 'benefitVerified']) {
        if (record[key] !== true) reasons.push(key)
    }
    for (const role of ['frontend', 'receiver', 'data']) {
        if (!nonempty(approvals?.[role])) reasons.push('signoff-' + role)
    }
    let stats
    try { stats = pairedInterval(pairs, eventName, version) }
    catch { return blocked('HOLD', [...reasons, 'invalid-pairs']) }
    const sufficient = count(minUnits) && minUnits >= 2 && stats.units >= minUnits
    if (!sufficient) reasons.push('insufficient-units')
    const ci = stats.interval
    if (!ci) reasons.push('interval-unavailable')
    else {
        const correct = thresholds.correctnessDelta
        const latency = thresholds.p95Increase + 1e-12
        if (sufficient && (ci.correctnessDelta[1] < correct || ci.p95Increase?.[0] > latency)) {
            return blocked('ROLLBACK', ['confirmed-regression'], stats)
        }
        if (!ci.p95Increase) reasons.push('latency-unavailable')
        if (ci.correctnessDelta[0] < correct || ci.p95Increase?.[1] > latency) reasons.push('uncertain-regression')
    }
    if (reasons.length) return blocked('HOLD', reasons, stats)
    return { decision: 'READY_FOR_REVIEW', reasons, stats, next: stages[stages.indexOf(stage) + 1] ?? null }
}
