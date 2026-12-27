import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import puppeteer from 'puppeteer-core'
import { build } from 'vite'
import { checkCollectors } from './check-collectors.mjs'
import { createReceiver } from './receiver.mjs'

const [bundle] = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'pilot/compat-entry.ts', formats: ['es'] },
} })
const browserBundle = readFileSync('dist/browser.mjs')
const receiver = createReceiver({ 1: { status: 503 } })
const server = createServer((req, res) => {
    if (req.method === 'POST') return receiver.handle(req, res)
    if (req.url === '/browser.mjs') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(browserBundle)
    if (req.url === '/compat.mjs') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(bundle.output[0].code)
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Tracker lifecycle test</title>')
})
const report = {}
let browser
try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    browser = await puppeteer.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' })
    report.browser = await browser.version()
    const context = await browser.createBrowserContext()
    const errors = []
    context.on('targetcreated', async target => {
        const page = await target.page()
        page?.on('pageerror', e => errors.push(e.message))
    })
    const open = async path => {
        const page = await context.newPage()
        await page.goto(origin + path)
        await page.evaluate(async () => {
            window.sdk = await import('/compat.mjs')
            sdk.setTrackGlobalConfig({ trackUrl: '/single', batchTrackUrl: '/batch', batchConfig: { batchInterval: 60000 } })
            sdk.InitBatchTracker()
        })
        return page
    }
    const names = () => receiver.written.map(row => row.event.eventName)
    const first = await open('/start')
    const stored = await first.evaluate(async () => {
        await sdk.sendTrack({ eventName: 'recover', type: 'custom' }, { enableBatch: false })
        await sdk.sendTrack({ eventName: 'blocked', type: 'custom' })
        sdk.setTrackGlobalConfig({ enable: false })
        await sdk.retryFailedTracks(true)
        await sdk.processBatchQueue()
        return sdk.getFailedTracks().length
    })
    assert.equal(stored, 1)
    await first.goto(origin + '/jump')
    await first.close()
    assert.equal(receiver.requests.length, 1)
    report.disabledNewRequests = receiver.requests.length - 1
    report.beforeReopen = names()
    const second = await open('/reopen')
    await second.evaluate(async () => {
        await sdk.retryFailedTracks(true)
        await sdk.sendTrack({ eventName: 'jump', type: 'custom' })
    })
    assert.deepEqual(names(), ['recover'])
    assert.equal(receiver.written[0].event.url, origin + '/start')
    const originalId = receiver.requests[0].body.eventId
    assert.ok(originalId)
    assert.equal(receiver.written[0].event.eventId, originalId)
    report.afterReopen = names()
    await second.goto(origin + '/new-route')
    await second.close()
    const third = await open('/exit')
    await third.evaluate(() => sdk.sendTrack({ eventName: 'close', type: 'custom' }))
    await third.close()
    await delay(500)
    report.beforeFinalReopen = names()
    const last = await open('/return')
    await last.evaluate(() => sdk.retryFailedTracks(true))
    await delay(200)
    report.afterFinalReopen = names()
    report.exitArrivals = ['jump', 'close'].map(name => names().filter(n => n === name).length)
    assert.ok(report.exitArrivals.every(n => n <= 1))
    assert.ok(!names().includes('blocked'))
    report.collectors = await checkCollectors(context, last, origin, receiver)
    assert.deepEqual(errors, [])
    const dir = '.pilot/browser-' + new Date().toISOString().replaceAll(':', '-')
    mkdirSync(dir, { recursive: true })
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
    writeFileSync(dir + '/requests.jsonl', receiver.requests.map(r => JSON.stringify(r)).join('\n') + '\n')
    console.log(dir, report)
} finally {
    await browser?.close()
    server.close()
}
