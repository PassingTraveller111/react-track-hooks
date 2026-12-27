import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setImmediate as settled } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import { JSDOM, VirtualConsole } from 'jsdom'
import { build } from 'vite'
import { baseline, prepareLegacy } from '../legacy.mjs'
import { createReceiver } from '../receiver.mjs'
import { installClock } from './clock.mjs'
import { inputs, loads, modes, settings, summarize } from './loads.mjs'

const dir = '.pilot/delivery-' + new Date().toISOString().replaceAll(':', '-')
mkdirSync(dir, { recursive: true })
console.log(dir)
const [bundle] = await build({
    configFile: false, logLevel: 'error', resolve: { alias: { '@baseline': resolve(prepareLegacy(), 'src') } },
    build: { write: false, lib: { entry: 'pilot/validation/clients.js', name: 'Clients', formats: ['iife'] } },
})
const code = bundle.output.find(file => file.type === 'chunk').code
const faults = {
    unavailable: { 1: { status: 503 } }, lostAck: { 1: { drop: true } },
    partial: { 1: { reject: ['evt-0002'], omit: ['evt-0003'] } },
}
const epoch = settings.epoch
const origin = 'http://127.0.0.1'
async function measure(mode, load, round, expected) {
    const errors = []
    const virtualConsole = new VirtualConsole().on('jsdomError', error => errors.push(error.message))
    const dom = new JSDOM('<!doctype html><title>delivery</title>', {
        url: origin + '/pilot', runScripts: 'outside-only', virtualConsole,
    })
    const w = dom.window
    const clock = installClock(w, epoch)
    const receiver = createReceiver(faults[load])
    const requests = [], diagnostics = [], captured = []
    const restore = load === 'offline' ? settings.networkRestoreMs : 0
    const boundary = Math.max(restore, expected.at(-1).at)
    const arrivals = new Map()
    function network(destination, bytes, body) {
        const row = { at: clock.now(), destination, bytes, body }
        requests.push(row)
        return new Promise((resolve, reject) => {
            w.setTimeout(async () => {
                if (row.at < restore) {
                    row.result = 'offline'
                    reject(Error('offline'))
                    return
                }
                const number = receiver.requests.length + 1
                arrivals.set(number, clock.now())
                try {
                    row.result = await receiver.accept({ destination, caseId: load, body })
                    resolve({ ok: row.result !== 503, status: typeof row.result === 'number' ? row.result : 200,
                        json: async () => row.result })
                } catch (e) {
                    row.result = 'ack-lost'
                    reject(e)
                }
            }, settings.latencyMs)
        })
    }
    w.fetch = (url, { body }) => {
        assert.equal(url, '/sink')
        return network(url, Buffer.byteLength(body), JSON.parse(body))
    }
    // Intercept the installed SDK's actual AJAX form. Keep only probe fields, never SDK-generated device IDs.
    w.XMLHttpRequest = class {
        withCredentials = false
        open(method, url) {
            const parsed = new URL(url, origin)
            if (method !== 'POST' || parsed.origin !== origin || !['/sa', '/sa.gif'].includes(parsed.pathname)) {
                errors.push('Unexpected SDK destination ' + parsed.pathname)
            }
        }
        setRequestHeader() {}
        abort() {}
        send(raw) {
            const encoded = new URLSearchParams(raw).get('data')
            const data = JSON.parse(Buffer.from(encoded, 'base64').toString())
            const { sourceId, payload } = data.properties
            const done = status => {
                this.readyState = 4
                this.status = status
                this.responseText = '{}'
                this.onreadystatechange?.()
            }
            network('/sa', Buffer.byteLength(raw), { eventName: data.event, timestamp: data.time, sourceId, payload })
                .then(res => done(res.status), () => done(0))
        }
    }
    try {
        w.eval(code)
        const client = w.Clients.client(mode, settings.batchConfig, (reason, eventId) =>
            diagnostics.push({ at: clock.now(), reason, eventId }))
        clock.start()
        const retry = () => { void client.retry?.() }
        if (restore) w.setTimeout(retry, restore)
        w.setInterval(retry, settings.retryMs)
        for (const { at, event } of expected) {
            await clock.advance(at)
            const result = client.input({ ...event })
            captured.push({ at: clock.now(), sourceId: event.sourceId, accepted: result?.accepted ?? null })
            await settled()
        }
        await clock.advance(boundary + settings.windowMs)
        await clock.advance(boundary + settings.finalMs)
        await client.close?.()
        assert.deepEqual(errors, [])
        const attachTime = rows => rows.map(row => ({ ...row, at: arrivals.get(row.number) }))
        const log = { mode, load, round, expected, captured, requests, received: attachTime(receiver.received),
            written: attachTime(receiver.written), diagnostics }
        const stats = summarize(log, boundary + settings.windowMs)
        assert.ok(requests.length > 0 && requests.every(row => row.result !== undefined), mode + ': missing completion')
        assert.equal(stats.unknown, 0)
        if (!['offline', 'unavailable', 'lostAck', 'partial'].includes(load)) assert.equal(stats.unique60, expected.length, mode)
        if (mode === 'receipt' || mode === 'receipt503') {
            assert.equal(stats.duplicates, 0)
            assert.equal(stats.changedTime, 0)
            assert.equal(stats.rejected, Number(load === 'partial'))
            assert.equal(stats.unique60 + stats.rejected, expected.length)
        }
        if (round >= 0) writeFileSync(dir + '/' + [load, mode, round].join('-') + '.json.gz', gzipSync(JSON.stringify(log)))
        return stats
    } finally { w.close() }
}

let seed = settings.seed
function shuffle(values) {
    const order = values.slice()
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
    }
    return order
}
const report = {
    baseline, node: process.version, sdk: JSON.parse(readFileSync('node_modules/sa-sdk-javascript/package.json')).version,
    bundleSHA256: createHash('sha256').update(code).digest('hex'), settings, loads, faults, rounds: [], results: {},
}
for (const load of Object.keys(loads)) {
    const events = inputs(load)
    const groups = load === 'partial' ? ['receipt'] :
        load === 'unavailable' ? [...modes, 'receipt503'] : modes
    const byMode = Object.fromEntries(groups.map(mode => [mode, []]))
    for (let round = -settings.warmups; round < settings.repeats; round++) {
        const order = shuffle(groups)
        for (const mode of order) {
            const stats = await measure(mode, load, round, events)
            if (round >= 0) byMode[mode].push(stats)
        }
        report.rounds.push({ load, round, order })
    }
    report.results[load] = {}
    for (const [mode, samples] of Object.entries(byMode)) {
        // Store exact metrics once only when every measured round is identical.
        const unique = Array.from(new Set(samples.map(sample => JSON.stringify(sample))), s => JSON.parse(s))
        report.results[load][mode] = unique.length === 1 ? samples[0] : samples
        const { unique60, attempts, p95Ms, duplicates } = samples[0]
        if (mode === 'receipt503') assert.ok(samples.every(s => s.p95Ms <= byMode.legacy[0].p95Ms * 1.1))
        if (load === 'lostAck' && (mode === 'batch' || mode === 'single')) {
            const retries = mode === 'batch' ? settings.batchConfig.batchSize : 1
            assert.ok(samples.every(s => s.received === events.length + retries &&
                s.unique60 === events.length && s.written === events.length && s.duplicates === 0))
        }
        console.log(load, mode, { unique60, attempts, p95Ms, duplicates })
    }
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
}
