import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import puppeteer from 'puppeteer-core'

const output = 'examples/screenshots/'
mkdirSync(output, { recursive: true })
const browser = await puppeteer.launch({ channel: 'chrome', headless: true })
const errors = []
async function open(url, mobile = false) {
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', req => {
        if (req.method() === 'POST' || (/^https?:/.test(req.url()) && new URL(req.url()).hostname !== '127.0.0.1')) {
            errors.push(req.method() + ' ' + req.url())
        }
    })
    await page.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1390, height: 970 })
    await page.goto(url)
    return page
}
const file = name => pathToFileURL(resolve('examples/dist/' + name + 'index.html')).href
const count = (page, name) => page.$$eval('[data-event="' + name + '"]', list => list.length)
const expectCount = (page, name, n) => page.waitForFunction((name, n) =>
    document.querySelectorAll('[data-event="' + name + '"]').length === n, {}, name, n)
const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
const shot = async (page, name) => {
    await fits(page)
    await wait(300)
    await page.screenshot({ path: output + name + '.png', fullPage: name !== 'booking' })
}
async function interactive() {
    const page = await open(file(''))
    const click = selector => page.click(selector)
    const details = () => page.$eval('.detail pre', pre => JSON.parse(pre.textContent))
    const text = (selector, value) => page.waitForFunction((selector, value) =>
        document.querySelector(selector)?.innerText.includes(value), {}, selector, value)
    await expectCount(page, 'trip_exposure', 1)
    await text('.detail', 'visibleDuration')
    assert.equal(await count(page, 'page_view'), 1)
    assert.ok((await details()).visibleDuration >= 1000)
    const previewHeight = await page.$eval('.preview', el => el.clientHeight)
    await shot(page, 'desktop')
    await click('.favorite')
    await text('.detail', 'saved')
    assert.equal((await details()).saved, true)
    await click('.next')
    await expectCount(page, 'trip_exposure', 2)
    await text('.detail', 'como')
    await shot(page, 'lake')
    await click('.back')
    await wait(1200)
    assert.equal(await count(page, 'trip_exposure'), 2)
    await click('.actions .primary')
    await click('[aria-label="增加人数"]')
    await click('dialog .primary')
    await text('dialog', '模拟预订成功')
    await click('dialog .primary')
    await text('.detail', 'people')
    assert.equal((await details()).total, 5360)
    assert.equal(await count(page, 'booking_click'), 1)
    await click('.detail-foot button')
    assert.ok((await details()).eventId)
    await page.select('select', 'click')
    assert.equal(await count(page, 'booking_confirm'), 0)
    await page.select('select', 'all')
    await click('[role="switch"]')
    const n = await count(page, 'favorite_click')
    await click('.favorite')
    assert.equal(await count(page, 'favorite_click'), n)
    await click('[role="switch"]')
    await click('.experiments>div:last-child .soft')
    await click('.favorite')
    await text('.detail', '等待补报')
    await click('.detail-foot button')
    const failed = await details()
    assert.ok(failed.failed)
    await click('.experiments>div:last-child .soft')
    await text('.detail', '补报成功')
    assert.equal((await details()).eventId, failed.eventId)
    assert.equal((await details()).attempts, 2)
    for (let i = 0; i < 3; i++) await click('.experiments>div:nth-child(2) .soft')
    await expectCount(page, 'batch_sample', 3)
    await click('.experiments>div:nth-child(2) .soft')
    await click('.experiments .link')
    await expectCount(page, 'batch_sample', 4)
    await click('.experiments>div:nth-child(2) .soft')
    await expectCount(page, 'batch_sample', 5)
    await click('.experiments>div:first-child .soft')
    await expectCount(page, 'page_stay', 1)
    await expectCount(page, 'page_view', 2)
    await expectCount(page, 'trip_exposure', 3)
    await click('.preview .link')
    await text('dialog', 'useTrackExposure')
    await click('dialog .tabs button:nth-child(2)')
    await text('dialog', 'useTrackClick')
    await page.keyboard.press('Escape')
    await click('.utilities .icon')
    assert.equal(await page.$eval('.preview', el => el.clientHeight), previewHeight)
    assert.ok(await page.$eval('.entries', el => el.scrollHeight > el.clientHeight))
    await shot(page, 'dark')
    await click('[aria-label="清空记录"]')
    await text('.empty', '等待新事件')
    await click('.reset')
    await expectCount(page, 'page_view', 1)
    await expectCount(page, 'trip_exposure', 1)
    await click('nav button')
    await click('.tabs button:last-child')
    await text('dialog', 'enableDeclarativeTracking')
    await Promise.all([page.waitForNavigation(), click('.guide-links a')])
    await card(page, 'native')
    await page.close()
    const phone = await open(file(''), true)
    await expectCount(phone, 'trip_exposure', 1)
    await shot(phone, 'mobile')
    await phone.tap('.back')
    await expectCount(phone, 'trip_exposure', 2)
    await phone.tap('.favorite')
    await expectCount(phone, 'favorite_click', 1)
    await phone.tap('.actions .primary')
    await shot(phone, 'booking')
    await phone.close()
}

async function card(page, label) {
    const waitFor = (name, n) => page.waitForFunction((name, n) =>
        [...document.querySelectorAll('#events pre')].filter(e => e.textContent.includes(name)).length === n, {}, name, n)
    await waitFor('trip_exposure', 1)
    await page.click('.buttons button')
    await waitFor('favorite_click', 1)
    await page.click('.buttons button:last-child')
    await waitFor('trip_exposure', 2)
    await shot(page, label)
}

async function nextApp() {
    process.env.NEXT_TELEMETRY_DISABLED = '1'
    const next = createRequire(new URL('./next/package.json', import.meta.url))('next')
    const instance = next({ dev: false, dir: resolve('examples/next') })
    await instance.prepare()
    const server = createServer(instance.getRequestHandler())
    try {
        await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
        const url = 'http://127.0.0.1:' + server.address().port
        const html = await (await fetch(url)).text()
        assert.ok(html.includes('Next.js 示例') && !html.includes('data-event='))
        const page = await open(url)
        await card(page, 'next')
        assert.equal(await page.$$eval('#events pre', els => els.filter(e => e.textContent.includes('page_view')).length), 1)
        await page.close()
    } finally {
        server.close()
        await instance.close()
    }
}
try {
    if (process.argv.includes('--next')) await nextApp()
    else await interactive()
    assert.deepEqual(errors, [])
    console.log(await browser.version(), process.argv.includes('--next') ? 'Next.js passed' : 'React and HTML passed', output)
} finally { await browser.close() }
