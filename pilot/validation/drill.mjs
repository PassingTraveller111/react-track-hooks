import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createTracker } from '../../dist/core.mjs'
import { createReceiver } from '../receiver.mjs'
import { owner, evaluate } from './rollout.mjs'

const dir = '.pilot/drill-' + new Date().toISOString().replaceAll(':', '-')
const servers = []
async function listen(paths, faults) {
    const receiver = createReceiver(faults)
    const server = createServer((req, res) => {
        if (!paths.includes(req.url)) return res.writeHead(404).end()
        return receiver.handle(req, res)
    })
    servers.push(server)
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
    const origin = 'http://127.0.0.1:' + server.address().port
    return {
        ...receiver, origin,
        async post(path, body) {
            assert.ok(paths.includes(path))
            const response = await fetch(origin + path, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(4000),
            })
            if (!response.ok) throw Error('Pilot sink failed: ' + response.status)
            if (body.receipt) return response.json()
        },
    }
}

function channel(sink, path) {
    let sequence = 0
    return createTracker({ trackUrl: path, batchTrackUrl: path, batchConfig: { batchInterval: 60000 } }, {
        createId: () => path.slice(1) + '-' + ++sequence,
        async transport({ destination, events }) {
            assert.equal(destination, path)
            const tracks = events.map(({ properties, eventName, eventId }) => ({ ...properties, eventName, eventId }))
            return sink.post(path, { receipt: true, tracks })
        },
    })
}

try {
    const primary = await listen(['/legacy', '/candidate'], { 2: { drop: true } })
    const shadow = await listen(['/shadow'])
    assert.notEqual(primary.origin, shadow.origin)
    const candidate = channel(primary, '/candidate')
    const mirror = channel(shadow, '/shadow')
    const config = { stage: 'internal', salt: 'drill', enabled: [] }
    const inputs = []
    let isolated = false
    async function collect(eventName, version, compare = false) {
        if (isolated) return false
        const sourceId = 'action-' + (inputs.length + 1)
        const record = { eventName, sourceId, version, pageViewId: 'synthetic' }
        const route = owner({ eventName, unit: 'session-A', internal: true }, config)
        inputs.push({ ...record, route })
        if (route === 'legacy') await primary.post('/legacy', record)
        else assert.ok(candidate.track(eventName, record).accepted)
        if (compare) {
            assert.equal(version, 'compat-v1')
            assert.ok(mirror.track(eventName, record).accepted)
        }
        return true
    }

    // Two disjoint servers see the same frozen action. Only primary contributes to formal counts.
    await collect('trial_click', 'compat-v1', true)
    await mirror.flush()
    assert.deepEqual(shadow.written.map(r => r.event.sourceId), ['action-1'])
    const { eventId, ...shadowRecord } = shadow.written[0].event
    assert.ok(eventId)
    assert.deepEqual(shadowRecord, primary.written[0].event)

    config.enabled = ['trial_click']
    await collect('trial_click', 'compat-v1')
    await candidate.flush() // the server commits, then drops its response
    await collect('trial_click', 'compat-v1') // still pending when the switch changes
    await collect('trial_success', 'compat-v1') // independent switch
    config.enabled = []
    await collect('trial_click', 'compat-v1')
    await candidate.flush()
    await candidate.retry(true)
    const retried = primary.received.filter(r => r.event.sourceId === 'action-2')
    assert.equal(retried.length, 2)
    assert.equal(retried[0].event.eventId, retried[1].event.eventId)
    assert.ok(retried.every(row => row.destination === '/candidate'))
    assert.deepEqual(primary.written.map(row => [row.event.sourceId, row.destination]).sort(), [
        ['action-1', '/legacy'], ['action-2', '/candidate'], ['action-3', '/candidate'],
        ['action-4', '/legacy'], ['action-5', '/legacy'],
    ])
    assert.equal(shadow.written.length, 1)

    // Stop before a queued event can leave. Simulate an operator-approved discard of this synthetic queue only.
    config.enabled = ['card_exposure']
    await collect('card_exposure', 'continuous-v2')
    const decision = evaluate({ safety: { misroutes: 1 } })
    assert.equal(decision.decision, 'QUARANTINE')
    const before = primary.requests.length + shadow.requests.length
    isolated = true
    candidate.setEnabled(false)
    mirror.setEnabled(false)
    assert.equal(await collect('trial_click', 'compat-v1', true), false)
    await Promise.all([candidate.flush(), candidate.retry(true), mirror.flush(), mirror.retry(true)])
    await Promise.all([candidate.destroy(), mirror.destroy()])
    const after = primary.requests.length + shadow.requests.length
    assert.equal(after, before)
    assert.ok(!primary.received.some(r => r.event.version === 'continuous-v2'))
    const evidence = ({ requests, received, written }) => ({ requests, received, written })
    const report = { scope: 'loopback-only', inputs, primary: evidence(primary), shadow: evidence(shadow),
        quarantine: { simulated: 'misroute alarm', decision, held: 'action-6', newRequests: after - before,
            disposition: 'discarded synthetic memory queue after verification' } }
    mkdirSync(dir, { recursive: true })
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
    console.log(dir, { primaryWrites: primary.written.length, shadowWrites: shadow.written.length,
        retryArrivals: retried.length, newRequestsAfterStop: after - before })
} finally {
    for (const server of servers) server.close()
}
