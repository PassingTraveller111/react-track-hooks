import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { TrackerProvider } from '../../src'
import { createBrowserTracker } from '../../src/browser'
import { Screen } from './Screen'
import * as firstG1 from './initial/G1'
import * as firstG2 from './initial/G2'
import * as firstG3 from './initial/G3'
import * as nextG1 from './revised/G1'
import * as nextG2 from './revised/G2'
import * as nextG3 from './revised/G3'
import { initialize, plugin, seen } from './sensors'
import { sdk, startSender } from './sender'
import { createHandoff } from './handoff'

const input = new URLSearchParams(location.search)
const revised = input.has('revision')
const groups = revised ? { G1: nextG1, G2: nextG2, G3: nextG3, G4: nextG3 } : { G1: firstG1, G2: firstG2, G3: firstG3, G4: firstG3 }
const name = input.get('group') as keyof typeof groups
const captured: object[] = []
const diagnostics: string[] = []
if (name === 'G4') startSender()
else if (name !== 'G3') initialize()
const tracker = name === 'G4' ? createHandoff('comparison', (eventName, props) => {
    captured.push({ eventName, ...props })
    sdk.track(eventName, props)
}, reason => diagnostics.push(reason)) : name === 'G3' ?
    createBrowserTracker({ trackUrl: '/track', pageViewId: 'comparison' }, {
        async transport({ destination, body, events }) {
            for (const event of events) captured.push({ eventName: event.eventName, ...event.properties,
                pageViewId: event.context.pageViewId })
            const response = await fetch(destination, { method: 'POST', body, keepalive: true,
                headers: { 'Content-Type': 'application/json' } })
            if (!response.ok) return 'retry'
        },
    }) : null
const probe = input.has('probe')
const shared = probe ? tracker ?? createHandoff('comparison', (name, props) => sdk.track(name, props)) : null
const stopStay = shared?.stay.observe({ eventName: 'page_stay' })
if (probe) {
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = 'article{position:fixed;top:calc(100vh - var(--height,98px));width:200px;height:200px;margin:0}'
}
const root = createRoot(document.getElementById('root')!)
const render = (id: string, position: number) => {
    const page = <Screen group={groups[name]} revised={revised} id={id} position={position} />
    const start = performance.now()
    flushSync(() => root.render(tracker ? <TrackerProvider tracker={tracker}>{page}</TrackerProvider> : page))
    return performance.now() - start
}

const mountMs = render('A', 1)
const started = Date.now()
const node = document.querySelector('article')
const result = { started, mountMs, updateMs: 0, updated: 0, reused: false }
if (revised && !probe) setTimeout(() => {
    result.updated = Date.now()
    result.updateMs = render(input.has('swap') ? 'B' : 'A', 2)
    result.reused = node === document.querySelector('article')
}, 600)
Object.assign(window, {
    experiment: {
        result,
        remount(newVisit: boolean) {
            flushSync(() => root.render(null))
            if (newVisit) {
                seen.clear()
                stopStay?.()
                shared?.beginPage('next-visit')
            }
            render('A', 1)
        },
        async finish() {
            stopStay?.()
            if (shared && !tracker) await shared.destroy()
            root.unmount()
            await tracker?.flush()
            await tracker?.destroy()
            return { ...result, pluginBindings: plugin?.exposureViews.length ?? null,
                captured: tracker ? captured : null, diagnostics }
        },
    },
})
