import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import puppeteer from 'puppeteer-core'
import { build } from 'vite'
import { prepareLegacy, baseline } from './legacy.mjs'
import { createReceiver } from './receiver.mjs'

const legacy = prepareLegacy()
const bundle = await build({
    configFile: false, root: resolve('pilot'), logLevel: 'error',
    resolve: { alias: { '@pilot/legacy': resolve(legacy, 'src/index.ts') }, dedupe: ['react', 'react-dom'] },
    build: { write: false, rollupOptions: { input: [resolve('pilot/index.html'), resolve('pilot/comparison.html')] } },
})
const files = new Map([bundle].flat().flatMap(part => part.output.map(f => ['/' + f.fileName, f.code ?? f.source])))
const receiver = createReceiver()
const errors = [], sensors = []
const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname === '/track' || url.pathname === '/legacy') return receiver.handle(req, res)
    if (url.pathname === '/__pilot/records') return res.end(JSON.stringify(receiver.written))
    if (process.env.PILOT_DEBUG) console.log('request', req.method, url.pathname)
    if (url.pathname === '/sa' || url.pathname === '/sa.gif') {
        let body = ''
        for await (const chunk of req) body += chunk
        try {
            const form = new URLSearchParams(body)
            const encoded = form.get('data') ?? url.searchParams.get('data')
            const data = JSON.parse(Buffer.from(encoded, 'base64').toString())
            // Discard generated device identifiers and automatic SDK metadata.
            const { buttonId, cardId, position, requestId, exposureKey, pageViewId, segment, stayTime } = data.properties
            if (JSON.stringify(data).includes('DO_NOT_CAPTURE')) throw new Error('Excluded field')
            sensors.push({ eventName: data.event, timestamp: data.time, buttonId, cardId, position, requestId, exposureKey, pageViewId, segment, stayTime })
            res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
        } catch (e) {
            errors.push('Invalid SDK request: ' + e.message)
            res.writeHead(400).end()
        }
        return
    }
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (!files.has(path)) return res.writeHead(404).end()
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html')
    res.end(files.get(path))
})

const report = {
    baseline, screen: execFileSync('git', ['hash-object', 'pilot/comparison/Screen.tsx'], { encoding: 'utf8' }).trim(),
    sdk: JSON.parse(readFileSync('node_modules/sa-sdk-javascript/package.json')).version,
    transport: { send_type: 'ajax', batch_send: false, autoTrack: false, project: 'pilot', plugin: ['G1', 'G2'] },
    comparisons: [], probes: [],
}
let browser
async function pageAt(path, existing) {
    const context = existing ?? await browser.createBrowserContext()
    const page = await context.newPage()
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
    if (process.env.PILOT_DEBUG) {
        page.on('console', e => console.log(e.type(), e.text().slice(0, 165)))
        page.on('requestfailed', r => console.log('failed', new URL(r.url()).pathname, r.failure()))
    }
    await page.setViewport({ width: 1260, height: 960 })
    await page.evaluateOnNewDocument(() => {
        const bindings = new Map()
        const IO = window.IntersectionObserver
        window.IntersectionObserver = class extends IO {
            observe(node) {
                if (!bindings.has(this)) bindings.set(this, new Set())
                bindings.get(this).add(node)
                super.observe(node)
            }
            unobserve(node) { bindings.get(this)?.delete(node); super.unobserve(node) }
            disconnect() { bindings.delete(this); super.disconnect() }
        }
        window.liveTargets = () => [...bindings.values()].reduce((n, nodes) => n + nodes.size, 0)
    })
    await page.bringToFront()
    await page.goto('http://127.0.0.1:' + server.address().port + path)
    return page
}

async function compare(group, task) {
    const revision = task !== 'initial'
    const swap = task === 'swap'
    const otherStart = group === 'G3' ? sensors.length : receiver.written.length
    const start = group === 'G3' ? receiver.written.length : sensors.length
    const page = await pageAt('/comparison.html?group=' + group + (revision ? '&revision' : '') + (swap ? '&swap' : ''))
    await page.waitForFunction(() => !!window.experiment, { timeout: 5000 })
    const count = await page.evaluate(() => {
        const icons = document.querySelectorAll('button i')
        icons[0].click()
        icons[0].click()
        return icons.length
    })
    assert.equal(count, 10)
    if (!revision) assert.equal(await page.evaluate(() => liveTargets()), 2)
    // Keep the page mounted until the loopback collector has seen the samples.
    // A fixed wall-clock sleep can expire before Chrome has even painted on a busy worker.
    const deadline = Date.now() + 8000
    while ((group === 'G3' ? receiver.written.length : sensors.length) - start < 4 &&
        !errors.length && Date.now() < deadline) await delay(50)
    await delay(250)
    const result = await page.evaluate(async () => ({ ...await experiment.finish(), active: liveTargets() }))
    await delay(100)
    const events = group === 'G3' ? receiver.written.slice(start).map(row => row.event) : sensors.slice(start)
    assert.equal(group === 'G3' ? sensors.length : receiver.written.length, otherStart, 'second writer')
    assert.deepEqual(result.diagnostics, [])
    assert.equal(events.length, 4)
    if (result.captured) {
        assert.equal(result.pluginBindings, null)
        const fields = list => list.map(({ eventName, buttonId, requestId, cardId, exposureKey, position, pageViewId }) =>
            JSON.stringify([eventName, buttonId, requestId, cardId, exposureKey, position, pageViewId])).sort()
        assert.deepEqual(fields(events), fields(result.captured))
        if (group === 'G4') {
            const primary = report.comparisons.find(r => r.group === 'G3' && r.task === task)
            assert.deepEqual(fields(result.captured), fields(primary.captured))
            assert.deepEqual(result.captured.map(e => e.eventName), primary.captured.map(e => e.eventName))
        }
    }
    const cards = events.filter(e => e.eventName === 'card_exposure')
    const normalized = events.map(({ eventName, timestamp, cardId, position, requestId, buttonId, exposureKey, pageViewId }) =>
        ({ eventName, at: timestamp - result.started, cardId, position, requestId, buttonId, exposureKey, pageViewId }))
    const row = { group, task, ...result, events: normalized }
    report.comparisons.push(row)
    console.log(group, task, JSON.stringify(normalized), 'active', result.active)
    assert.deepEqual(errors, [])
    assert.equal(result.active, 0)
    assert.ok(!result.pluginBindings)
    assert.deepEqual(events.filter(e => e.eventName === 'trial_click').map(e => e.buttonId), [0, 0])
    assert.deepEqual(events.filter(e => e.eventName === 'trial_success').map(e => e.requestId), revision ? ['req-2'] : [])
    assert.deepEqual(cards.map(e => e.cardId).sort(), revision ? [swap ? 'B' : 'A'] : ['A', 'B'])
    if (revision) {
        assert.ok(result.reused)
        assert.equal(cards[0].position, 2)
        assert.ok(cards[0].timestamp - (swap ? result.updated : result.started) >= 990)
        if (!swap) assert.ok(cards[0].timestamp - result.updated < 950)
    }
    await page.browserContext().close()
}

async function probe(group) {
    const context = await browser.createBrowserContext()
    const blank = await context.newPage()
    const offset = group === 'G3' ? receiver.written.length : sensors.length
    const page = await pageAt('/comparison.html?revision&probe&group=' + group, context)
    await page.waitForFunction(() => !!window.experiment)
    const read = () => group === 'G3' ? receiver.written.slice(offset).map(row => row.event) : sensors.slice(offset)
    const exposures = () => read().filter(event => event.eventName === 'card_exposure')
    const ratio = () => page.evaluate(() => {
        const rect = document.querySelector('article').getBoundingClientRect()
        return (innerHeight - rect.top) / rect.height
    })
    const initialRatio = await ratio()
    assert.equal(initialRatio, .49)
    await delay(2150)
    const lowRatio = exposures().length
    await page.mouse.move(100, 200)
    await page.evaluate(() => {
        window.resumed = 0
        document.addEventListener('visibilitychange', () => { if (!document.hidden) window.resumed = Date.now() })
        document.documentElement.style.setProperty('--height', '150px')
    })
    assert.equal(await ratio(), .75)
    await delay(500)
    await blank.bringToFront()
    await page.waitForFunction(() => document.hidden, { polling: 100, timeout: 4000 })
    await delay(1200)
    await page.bringToFront()
    await page.waitForFunction(() => window.resumed > 0)
    const resumed = await page.evaluate(() => window.resumed)
    await delay(1350)
    const firstVisit = exposures().length
    await page.evaluate(() => experiment.remount(false))
    await delay(1230)
    const remounted = exposures().length
    await page.evaluate(() => experiment.remount(true))
    await delay(1230)
    const final = await page.evaluate(async () => ({ ...await experiment.finish(), active: liveTargets() }))
    await delay(150)
    const stay = read().filter(e => e.eventName === 'page_stay').map(e => e.stayTime)
    const afterResumeMs = exposures().map(e => e.timestamp - resumed)
    const row = { group, initialRatio, lowRatio, firstVisit, remounted, afterResumeMs, stay,
        active: final.active, pluginBindings: final.pluginBindings }
    report.probes.push(row)
    console.log('probe', JSON.stringify(row))
    assert.deepEqual(errors, [])
    assert.equal(final.active, 0)
    assert.ok(!final.pluginBindings)
    assert.equal(stay.length, 1)
    assert.ok(stay[0] >= 2000)
    assert.equal(lowRatio, 0)
    assert.equal(firstVisit, 1)
    assert.equal(remounted, 1)
    assert.equal(afterResumeMs.length, 2)
    assert.ok(afterResumeMs[0] >= 999)
    await context.close()
}

async function rollback() {
    // Create the second tab before starting the 1 s exposure. Opening a tab can
    // itself take longer than the full interval on a busy browser.
    const context = await browser.createBrowserContext()
    const background = await context.newPage()
    const start = receiver.written.length
    const page = await pageAt('/', context)
    await page.waitForSelector('[data-rollback]', { timeout: 5000 })
    await page.evaluate(() => {
        window.resumed = 0
        document.addEventListener('visibilitychange', () => { if (!document.hidden) window.resumed = Date.now() })
    })
    await background.bringToFront()
    await page.waitForFunction(() => document.hidden, { polling: 100, timeout: 4000 })
    await delay(1050)
    assert.deepEqual(receiver.written.slice(start).map(r => r.event.eventName), [])
    await page.bringToFront()
    await page.waitForFunction(() => !document.hidden)
    const resumed = await page.evaluate(() => window.resumed)
    assert.ok(resumed > 0)
    const events = () => receiver.written.slice(start)
    const routes = name => events().filter(r => r.event.eventName === name).map(r => r.destination)
    const trial = async () => { await page.click('[data-icon]'); await delay(290) }
    await trial()
    await page.click('[data-route="click"]')
    await trial()
    await page.click('[data-route="success"]')
    await page.click('[data-route="click"]')
    await trial()
    await delay(1500)
    const first = events().find(r => r.event.eventName === 'card_exposure')
    assert.ok(first && first.event.visibleDuration >= 1000)
    report.foregroundMs = first.event.visibleDuration
    assert.ok(first.event.timestamp - resumed >= 999)
    await page.mouse.move(80, 80)
    await page.click('[data-rollback]')
    await delay(250)
    assert.deepEqual(routes('card_exposure'), ['/track'])
    await page.click('.controls button')
    await trial()
    await delay(2100)
    await page.mouse.move(100, 100)
    await page.click('[data-migrate]')
    await page.click('.controls button')
    await trial()
    await delay(1150)
    report.rollback = Object.fromEntries(['trial_click', 'trial_success', 'card_exposure', 'page_stay']
        .map(name => [name, routes(name)]))
    console.log('rollback', report.rollback)
    assert.deepEqual(report.rollback.trial_click, ['/track', '/legacy', '/track', '/legacy', '/track'])
    assert.deepEqual(report.rollback.trial_success, ['/track', '/track', '/legacy', '/legacy', '/track'])
    report.exposureKeys = events().filter(r => r.event.eventName === 'card_exposure').map(r => r.event.exposureKey)
    assert.deepEqual(report.rollback.card_exposure, ['/track', '/legacy'])
    assert.deepEqual(report.exposureKeys, ['recommend/A', 'recommend/B'])
    assert.deepEqual(report.rollback.page_stay, ['/track', '/legacy'])
    assert.ok(!JSON.stringify(events()).includes('DO_NOT_CAPTURE'))
    await page.browserContext().close()
}

try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    browser = await puppeteer.launch({ channel: 'chrome', headless: true })
    report.browser = await browser.version()
    for (const group of ['G1', 'G2', 'G3', 'G4']) {
        for (const task of ['initial', 'position', 'swap']) await compare(group, task)
    }
    for (const group of ['G1', 'G2', 'G3', 'G4']) await probe(group)
    await rollback()
    assert.deepEqual(errors, [])
    const dir = '.pilot/react-' + new Date().toISOString().replaceAll(':', '-')
    mkdirSync(dir, { recursive: true })
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
    console.log(dir)
} finally {
    await browser?.close()
    server.close()
}
