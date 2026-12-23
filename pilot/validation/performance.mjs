import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import puppeteer from 'puppeteer-core'
import { build } from 'vite'
import { percentile } from './loads.mjs'

const groups = ['off', 'G1', 'G2', 'G3', 'G4']
const entry = resolve('pilot/validation/entry.jsx')
function source(group) {
    const common = "import { prepare } from './workload.jsx'\n"
    if (group === 'off') return common + `
        prepare({
            Card: ({ id }) => <article>{id}</article>,
            Button: ({ id, submit }) => <button onClick={() => submit(() => {})}><i>{id}</i></button>,
        })`
    const component = common + "import * as group from '../comparison/revised/" + (group === 'G4' ? 'G3' : group) + "'\n"
    if (group === 'G1' || group === 'G2') return component + `
        import { initialize, plugin } from '../comparison/sensors'
        initialize()
        prepare(group, undefined, () => plugin.exposureViews.length)`
    const setup = group === 'G3' ? `
        import { createBrowserTracker } from '../../src/browser'
        const tracker = createBrowserTracker({ trackUrl:'/track' })` : `
        import { startSender, sdk } from '../comparison/sender'
        import { createHandoff } from '../comparison/handoff'
        startSender()
        const tracker = createHandoff('comparison', (name, properties) => sdk.track(name, properties))`
    return component + setup + `
        import { TrackerProvider } from '../../src'
        prepare(group, page => <TrackerProvider tracker={tracker}>{page}</TrackerProvider>)`
}

const files = new Map()
const report = { gzip9: {}, seed: 42, warmups: 2, rounds: 10, reuse: 20, sizes: {} }
for (const group of groups) {
    const [result] = await build({
        configFile: false, logLevel: 'error',
        plugins: [{ name: 'isolated-entry', resolveId: id => id === entry ? entry : null,
            load: id => id === entry ? source(group) : null }],
        build: { write: false, lib: { entry, name: 'Bench', formats: ['iife'] } },
        define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    })
    const chunk = result.output.find(item => item.type === 'chunk')
    const loaded = Object.keys(chunk.modules)
    assert.equal(loaded.some(path => path.includes('/sa-sdk-javascript/')), ['G1', 'G2', 'G4'].includes(group))
    assert.equal(loaded.some(path => path.includes('/plugin/exposure/')), ['G1', 'G2'].includes(group))
    files.set('/' + group + '.js', chunk.code)
    report.gzip9[group] = gzipSync(chunk.code, { level: 9 }).length
}
const errors = []
const server = createServer((req, res) => {
    if (files.has(req.url)) return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(files.get(req.url))
    if (req.url === '/favicon.ico') return res.writeHead(204).end()
    const group = req.url.slice(1)
    if (!groups.includes(group)) {
        errors.push(req.url)
        return res.writeHead(404).end()
    }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'self'" })
        .end('<!doctype html><div id="root"></div><script src="/' + group + '.js"></script>')
})
let browser, seed = report.seed
const roundMs = n => +n.toFixed(3)
const median = xs => {
    const sorted = [...xs].sort((a,b) => a-b)
    return roundMs((sorted[4] + sorted[5]) / 2)
}
try {
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
    browser = await puppeteer.launch({ channel: 'chrome', headless: true })
    report.browser = await browser.version()
    const pages = {}
    for (const group of groups) {
        const page = await (await browser.createBrowserContext()).newPage()
        page.on('pageerror', err => errors.push(err.message))
        await page.goto('http://127.0.0.1:' + server.address().port + '/' + group)
        pages[group] = page
    }
    for (const size of [100, 1000]) {
        const samples = Object.fromEntries(groups.map(id => [id, []]))
        const orders = []
        for (let round = -report.warmups; round < report.rounds; round++) {
            const order = groups.slice()
            for (let i = order.length - 1; i > 0; i--) {
                const j = Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * (i + 1))
                ;[order[i], order[j]] = [order[j], order[i]]
            }
            orders.push(order)
            for (const id of order) {
                const page = pages[id]
                await page.bringToFront()
                await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => ok())))
                const before = await page.metrics()
                const result = await page.evaluate(n => window.measure(n), size)
                const after = await page.metrics()
                assert.ok(result.reused && result.count === size && result.buttons === 10 && !result.remaining)
                if (round >= 0) samples[id].push(roundMs((after.TaskDuration - before.TaskDuration) * 1000))
            }
        }
        const metrics = {}
        for (const [id, values] of Object.entries(samples)) {
            metrics[id] = { medianMs: median(values), p95Ms: percentile([...values].sort((a,b) => a-b), .95),
                pairedDeltaMs: median(values.map((v,i) => v - samples.off[i])), gzipDelta: report.gzip9[id] - report.gzip9.off }
        }
        report.sizes[size] = { orders, samples, metrics }
        console.log(size, metrics)
    }
    assert.deepEqual(errors, [])
    const dir = '.pilot/performance-' + new Date().toISOString().replaceAll(':', '-')
    mkdirSync(dir, { recursive: true })
    writeFileSync(dir + '/run.json', JSON.stringify(report, null, 2) + '\n')
    console.log(dir)
} finally {
    await browser?.close()
    server.close()
}
