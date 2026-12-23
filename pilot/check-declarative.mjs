import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import puppeteer from 'puppeteer-core'
import './build-cms.mjs'

const modules = new Map(['browser', 'declarative'].map(name => ['/' + name + '.mjs', readFileSync('dist/' + name + '.mjs')]))
const server = createServer((req, res) => {
    if (modules.has(req.url)) return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(modules.get(req.url))
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>DOM</title><section></section>')
})
const dir = '.pilot/html-' + new Date().toISOString().replaceAll(':', '-')
mkdirSync(dir)
const errors = []
let browser

async function demo() {
    const page = await browser.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const network = []
    page.on('request', req => { if (/^https?:/.test(req.url())) network.push(req.url()) })
    await page.setViewport({ width: 1280, height: 900 })
    await page.goto(pathToFileURL(resolve('.pilot/cms/index.html')).href)
    const recorded = () => page.$$eval('#events pre', items => items.map(el => JSON.parse(el.textContent)).reverse())
    const waitForCount = n => page.waitForFunction(n => document.querySelectorAll('#events details').length >= n,
        { timeout: 5000 }, n)
    const mode = name => page.click('input[value="' + name + '"] + span')
    await waitForCount(1)
    await page.click('#arrow')
    await waitForCount(2)
    await page.screenshot({ path: dir + '/desktop.png', fullPage: true })
    await page.click('#remove')
    assert.ok(await page.evaluate(() => document.querySelector('#swap').disabled && !document.querySelector('article')))
    await page.click('#remove')
    assert.ok(await page.evaluate(() => !document.querySelector('#swap').disabled && !!document.querySelector('article')))
    await delay(1100)
    assert.equal((await recorded()).length, 2, 'remount repeated an exposure')
    await mode('off')
    await page.click('#swap')
    await page.click('#arrow')
    await delay(1100)
    assert.equal((await recorded()).length, 2, 'disabled collector still reported')
    await mode('click')
    await page.click('#arrow')
    await delay(1100)
    assert.equal((await recorded()).length, 3, 'click-only mode exposed a card')
    await mode('both')
    await page.click('#position')
    await waitForCount(4)
    await page.evaluate(() => {
        // A new page starts on B, then changes to A in the same DOM slot.
        document.querySelector('#next').click()
        const first = document.querySelector('article')
        setTimeout(() => {
            document.querySelector('#swap').click()
            window.reused = first === document.querySelector('article')
        }, 400)
    })
    await waitForCount(5)
    assert.equal(await page.evaluate(() => window.reused), true)
    const events = await recorded()
    assert.deepEqual(events.map(e => [e.eventName, e.id, e.position, e.pageViewId]), [
        ['card_exposure', 'A', '1', 'visit-1'], ['card_click', 'A', '1', 'visit-1'],
        ['card_click', 'B', '1', 'visit-1'], ['card_exposure', 'B', '2', 'visit-1'],
        ['card_exposure', 'A', '2', 'visit-2'],
    ])
    assert.ok(events.filter(e => e.type === 'exposure').every(e => e.visibleDuration >= 1000))
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
    await waitForCount(1)
    await page.tap('#arrow')
    await waitForCount(2)
    assert.equal(await page.evaluate(() => document.querySelector('#route').hidden), false)
    await page.screenshot({ path: dir + '/narrow.png', fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    assert.deepEqual(network, [])
    await page.close()
    return { events, networkRequests: network.length }
}

// Use native observers with counters around their public entry points. No mocked
// geometry or fake timers. Measurements are paired within the same renderer.
async function prepare(page) {
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await page.evaluate(async () => {
        const { createBrowserTracker } = await import('/browser.mjs')
        const { enableDeclarativeTracking } = await import('/declarative.mjs')
        const root = document.querySelector('section')
        const clicks = new Set(), mutations = new Set(), intersections = new Map()
        let scans = 0, requests = 0
        const query = root.querySelectorAll.bind(root)
        root.querySelectorAll = (...args) => { scans++; return query(...args) }
        const add = root.addEventListener.bind(root), remove = root.removeEventListener.bind(root)
        root.addEventListener = (type, listener, ...args) => {
            if (type === 'click') clicks.add(listener)
            add(type, listener, ...args)
        }
        root.removeEventListener = (type, listener, ...args) => {
            if (type === 'click') clicks.delete(listener)
            remove(type, listener, ...args)
        }
        window.MutationObserver = class extends MutationObserver {
            observe(...args) { mutations.add(this); super.observe(...args) }
            disconnect() { mutations.delete(this); super.disconnect() }
        }
        window.IntersectionObserver = class extends IntersectionObserver {
            observe(node) {
                if (!intersections.has(this)) intersections.set(this, new Set())
                intersections.get(this).add(node)
                super.observe(node)
            }
            unobserve(node) { intersections.get(this)?.delete(node); super.unobserve(node) }
            disconnect() { intersections.delete(this); super.disconnect() }
        }
        const stats = () => ({
            listeners: clicks.size, mutations: mutations.size, observers: intersections.size,
            targets: [...intersections.values()].reduce((sum, nodes) => sum + nodes.size, 0),
        })
        const tracker = createBrowserTracker({ trackUrl: '/test' }, { transport: async () => { requests++ } })
        const template = document.createElement('template')
        template.innerHTML = '<article data-track-exposure="card" data-track-scope="page" data-track-duration="1000">' +
            '<button data-track-click="open"><i>Open</i></button></article>'
        window.runCase = async (mode, size) => {
            requests = scans = 0
            const dispose = mode === 'off' ? () => {} : enableDeclarativeTracking(tracker, {
                root, click: true, exposure: mode === 'both',
            })
            const list = document.createElement('div')
            for (let i = 0; i < size; i++) {
                const node = template.content.firstElementChild.cloneNode(true)
                node.dataset.trackKey = 'original/' + i
                list.append(node)
            }
            root.append(list)
            await Promise.resolve()
            for (let i = 0; i < 20; i++) {
                const node = list.children[i]
                node.dataset.trackId = String(i)
                node.dataset.trackKey = 'other/' + i
                node.dataset.trackPosition = String(i)
            }
            await Promise.resolve()
            const peak = stats()
            list.querySelector('i').click()
            list.remove()
            await Promise.resolve()
            const removed = stats()
            dispose()
            dispose()
            return { peak, removed, after: stats(), scans, requests }
        }
        window.shutdown = () => tracker.destroy()
    })
}

async function measure(page, size) {
    const modes = ['off', 'click', 'both']
    const samples = Object.fromEntries(modes.map(mode => [mode, []]))
    const empty = { listeners: 0, mutations: 0, observers: 0, targets: 0 }
    for (let round = 0; round < 12; round++) {
        for (let i = 0; i < modes.length; i++) {
            const mode = modes[(i + round) % modes.length]
            const before = await page.metrics()
            const result = await page.evaluate((mode, size) => runCase(mode, size), mode, size)
            const after = await page.metrics()
            const enabled = Number(mode !== 'off'), exposure = Number(mode === 'both')
            assert.equal(result.scans, exposure)
            assert.equal(result.requests, enabled)
            assert.deepEqual(result.peak, { listeners: enabled, mutations: exposure, observers: exposure, targets: size * exposure })
            assert.deepEqual(result.removed, { ...empty, listeners: enabled, mutations: exposure })
            assert.deepEqual(result.after, empty)
            if (round >= 2) samples[mode].push({ ...result, taskMs: +(1000 * (after.TaskDuration - before.TaskDuration)).toFixed(3) })
        }
    }
    const summary = {}
    for (const [mode, rows] of Object.entries(samples)) {
        const values = rows.map(row => row.taskMs).sort((a, b) => a - b)
        assert.ok(values.every(Number.isFinite))
        summary[mode] = { medianMs: +((values[4] + values[5]) / 2).toFixed(3), p95Ms: values[9],
            peak: rows[0].peak, scans: rows[0].scans, after: rows[0].after, taskMs: rows.map(row => row.taskMs) }
    }
    return summary
}

try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    browser = await puppeteer.launch({ channel: 'chrome', headless: true })
    const report = { browser: await browser.version(), demo: await demo(), warmups: 2, rounds: 10, reuse: 20,
        gzip9: gzipSync(modules.get('/declarative.mjs'), { level: 9 }).length, sizes: {} }
    const page = await browser.newPage()
    await prepare(page)
    for (const size of [100, 1000]) report.sizes[size] = await measure(page, size)
    await page.evaluate(() => shutdown())
    assert.deepEqual(errors, [])
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
    console.log(dir, report.sizes)
} finally {
    await browser?.close()
    server.close()
}
