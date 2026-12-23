import { expect, it } from 'vitest'
import { bucket, evaluate, owner, pairedInterval } from './validation/rollout.mjs'
import { inputs, settings, summarize } from './validation/loads.mjs'

const scope = { eventName: 'trial_click', version: 'compat-v1' }
const row = i => ({
    ...scope, sourceId: 's-' + i, unit: 'u-' + i,
    baseline: { correct: true, latencyMs: 100 }, candidate: { correct: true, latencyMs: 110 },
})
function example() {
    return {
        ...scope, stage: 1, hours: 24, minUnits: 5, pairs: Array.from({ length: 5 }, (_, i) => row(i)),
        approvals: { frontend: 'test-front', receiver: 'test-receiver', data: 'test-data' },
        deterministicPassed: true, manualRollback: true, receiptVerified: true, benefitVerified: true,
        safety: { misroutes: 0, forbiddenFields: 0, disabledRequests: 0, duplicateWrites: 0, unmatched: 0 },
    }
}

it('assigns nested stable cohorts, explicit events and internal-only access', () => {
    const config = { enabled: ['trial_click'], stage: 'internal', salt: 'test' }
    const person = { unit: 'session', eventName: 'trial_click' }
    expect(owner(person, config)).toBe('legacy')
    expect(owner({ ...person, internal: true }, config)).toBe('candidate')
    for (let i = 0; i < 2000; i++) {
        const unit = 'key-' + i
        const selected = [1, 10, 50, 100].map(stage =>
            owner({ ...person, unit }, { ...config, stage }) === 'candidate')
        expect(selected).toEqual([1, 10, 50, 100].map(percent => bucket(unit, 'test') < 100 * percent))
    }
    for (const input of [{ ...person, unit: '' }, { ...person, eventName: 'trial_success' }]) {
        expect(owner(input, { ...config, stage: 100 })).toBe('legacy')
    }
    expect(owner(person, { ...config, stage: 11 })).toBe('legacy')
})

it('requires same-version, unique paired actions and resamples whole units', () => {
    const rows = [row(1), { ...row(2), unit: 'u-1' }, row(3)]
    rows[0].candidate.correct = false
    rows[1].candidate.correct = false
    const stats = pairedInterval(rows, scope.eventName, scope.version)
    expect(stats.units).toBe(2)
    expect(stats.measured.correctnessDelta).toBeCloseTo(-2 / 3)
    expect(stats.interval.correctnessDelta).toEqual([-1, 0])
    for (const change of [{ sourceId: 's-1' }, { version: 'continuous-v2' }, { candidate: null },
        { eventName: 'trial_success' }, { candidate: { correct: true, latencyMs: null } }]) {
        expect(evaluate({ ...example(), pairs: [row(1), { ...row(2), ...change }] }).decision).toBe('HOLD')
    }
})

it('never advances on incomplete evidence and never skips a stage', () => {
    const ready = example()
    expect(evaluate(ready)).toMatchObject({ decision: 'READY_FOR_REVIEW', next: 10 })
    for (const change of [{ hours: 23.99 }, { minUnits: null }, { minUnits: 6 }, { approvals: {} },
        { receiptVerified: false }, { benefitVerified: false }, { manualRollback: false }, { safety: {} },
        { pairs: ready.pairs.map(r => ({ ...r, unit: 'u1' })) }]) {
        expect(evaluate({ ...ready, ...change })).toMatchObject({ decision: 'HOLD', next: null })
    }
    expect(evaluate({ ...ready, stage: 100 }).next).toBeNull()
})

it('prioritizes quarantine over rollback, uses both confidence bounds and treats total loss as a regression', () => {
    for (const key of ['forbiddenFields', 'misroutes', 'disabledRequests']) {
        expect(evaluate({ safety: { [key]: 1, duplicateWrites: 2 } }).decision).toBe('QUARANTINE')
    }
    expect(evaluate({ safety: { duplicateWrites: 1 } }).decision).toBe('ROLLBACK')
    const r = example()
    r.pairs[0].candidate.correct = false
    expect(evaluate(r).decision).toBe('HOLD')
    for (const p of r.pairs) p.candidate = { correct: false, latencyMs: null }
    expect(evaluate(r).decision).toBe('ROLLBACK')
    for (const p of r.pairs) p.candidate = { correct: true, latencyMs: 111 }
    expect(evaluate(r).decision).toBe('ROLLBACK')
    for (const p of r.pairs) p.baseline.latencyMs = 0
    expect(evaluate(r).decision).toBe('HOLD')
})

it('counts actual writes independently of attempts, unknown IDs, late arrivals and duplicates', () => {
    const expected = inputs('sparse')
    const event = { ...expected[0].event, timestamp: settings.epoch }
    const log = { expected, requests: [{ bytes: 10 }], received: [], diagnostics: [],
        written: [{ at: 5, event }, { at: 6, event }, { at: 90000, event: expected[1].event },
            { at: 8, event: { ...event, sourceId: 'unknown' } }] }
    expect(summarize(log, 60000)).toMatchObject({ unique60: 1, late: 1, missing300: 6, duplicates: 1, unknown: 1, p95Ms: 5 })
    expect(summarize({ ...log, written: [] }, 60000).p95Ms).toBeNull()
})
