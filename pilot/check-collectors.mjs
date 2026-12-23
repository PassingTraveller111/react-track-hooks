import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

export async function checkCollectors(context, background, origin, receiver) {
    const page = await context.newPage()
    await page.goto(origin + '/collectors')
    await page.bringToFront()
    await page.evaluate(async () => {
        const { createBrowserTracker } = await import('/browser.mjs')
        document.body.innerHTML = '<div id="view" style="height:200px;overflow:auto">' +
            '<div style="height:180px"></div><article style="height:200px">A</article></div>' +
            '<button><span>Trial</span></button>'
        const node = document.querySelector('article')
        window.states = []
        document.addEventListener('visibilitychange', () => states.push({ state: document.visibilityState, at: Date.now() }))
        window.tracker = createBrowserTracker({ trackUrl: '/native', pageViewId: 'first' })
        window.bind = key => {
            node.textContent = key
            return tracker.exposure.observe(node, {
                eventName: 'card_exposure', exposureKey: key, threshold: 0.5, duration: 1000, scope: 'page',
            })
        }
        window.stopA = bind('A')
        let action = 0
        document.querySelector('button').onclick = event => {
            tracker.click.capture(event, { eventName: 'trial_click', params: { action: ++action } })
            if (action === 2) tracker.track('trial_success', { requestId: 'req-2' })
        }
    })
    const events = () => receiver.written.filter(r => r.destination === '/native').map(r => r.event)
    const exposure = () => events().filter(e => e.eventName === 'card_exposure')
    await page.click('button span')
    await page.click('button span')
    await delay(1150)
    assert.deepEqual(events().map(e => e.eventName), ['trial_click', 'trial_click', 'trial_success'])
    const ratio = await page.evaluate(() => {
        const view = document.querySelector('#view')
        const card = document.querySelector('article').getBoundingClientRect()
        const initial = (view.getBoundingClientRect().bottom - card.top) / card.height
        view.scrollTop = 180
        return initial
    })
    assert.equal(ratio, 0.1)
    await delay(400)
    await background.bringToFront()
    await page.waitForFunction(() => document.hidden, { polling: 100, timeout: 3000 })
    await delay(1100)
    assert.equal(exposure().length, 0)
    await page.bringToFront()
    await page.waitForFunction(() => !document.hidden)
    await delay(700)
    assert.equal(exposure().length, 0)
    await delay(600)
    assert.equal(exposure().length, 1)
    const states = await page.evaluate(() => states)
    assert.deepEqual(states.map(s => s.state), ['hidden', 'visible'])
    assert.ok(exposure()[0].timestamp - states[1].at >= 1000)
    await page.evaluate(() => {
        stopA()
        window.stopB = bind('B')
    })
    await delay(400)
    await page.evaluate(() => {
        stopB()
        window.stopC = bind('C')
    })
    await delay(750)
    assert.equal(exposure().length, 1)
    await delay(550)
    await page.evaluate(() => {
        stopC()
        bind('C')
    })
    await delay(1150)
    assert.deepEqual(exposure().map(e => e.exposureKey), ['A', 'C'])
    await page.evaluate(() => {
        tracker.beginPage('second')
        bind('C')
        window.stopStay = tracker.stay.observe({ eventName: 'page_stay' })
    })
    await delay(2200)
    await page.mouse.move(70, 70)
    await background.bringToFront()
    await page.waitForFunction(() => document.hidden, { polling: 100, timeout: 3000 })
    await page.evaluate(async () => { stopStay(); await tracker.flush(); await tracker.destroy() })
    assert.deepEqual(exposure().map(e => [e.exposureKey, e.pageViewId]), [['A', 'first'], ['C', 'first'], ['C', 'second']])
    const stays = events().filter(e => e.eventName === 'page_stay')
    assert.equal(stays.length, 1)
    assert.ok(stays[0].stayTime >= 2000)
    await page.close()
    return { initialRatio: ratio, visibility: states.map(s => s.state),
        exposures: exposure().map(e => [e.exposureKey, e.pageViewId, e.visibleDuration]),
        stayMs: stays[0].stayTime, events: events().map(e => e.eventName) }
}
