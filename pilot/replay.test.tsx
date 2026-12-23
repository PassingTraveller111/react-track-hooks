import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
import { MockIntersectionObserver } from '../src/__tests__/setup'
import { resetTrackGlobalConfig, setTrackGlobalConfig } from '../src/track/config'
import { sendTrack } from '../src/track/core/sendTrack'
import { retryFailedTracks } from '../src/track/core/retryTrack'
import { TrackType } from '../src/types'
import { Pilot, sendManual, type Mode } from './Pilot'
import { expectedRows, scenarios, pageViewId, seed } from './scenarios'
import { compareMarkup, reconcile } from './reconcile.mjs'

const { captures } = vi.hoisted(() => ({ captures: [] as object[] }))
vi.mock('../src/track/core/sendTrack', async importOriginal => {
    const original = await importOriginal<typeof import('../src/track/core/sendTrack')>()
    return {
        submitTrack: (...args: Parameters<typeof original.submitTrack>) => {
            captures.push({ ...args[0], timestamp: Date.now() })
            return original.submitTrack(...args)
        },
        sendTrack: (...[params, config]: Parameters<typeof original.sendTrack>) => {
            captures.push({ ...params, timestamp: Date.now() })
            return original.sendTrack(params, config)
        },
    }
})

// 在 Core 接收边界旁路记录 Browser 的采集结果，不从请求数量推断采集次数。
vi.mock('../src/core', async importOriginal => {
    const core = await importOriginal<typeof import('../src/core')>()
    return { ...core, createTracker: (...args: Parameters<typeof core.createTracker>) => {
        const instance = core.createTracker(...args)
        return { ...instance, track: (...input: Parameters<typeof instance.track>) => {
            captures.push({ eventName: input[0], ...input[1], timestamp: Date.now(), pageViewId: args[1].context?.().pageViewId })
            return instance.track(...input)
        } }
    } }
})

function visibility(hidden: boolean) {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
    cleanup()
    resetTrackGlobalConfig()
    vi.clearAllTimers()
    vi.useRealTimers()
})

const modes: (Mode | 'html' | 'g4')[] = ['manual', 'hooks']
if (!process.env.PILOT_LEGACY) modes.push('browser', 'compat', 'react', 'html', 'g4')
for (const mode of modes) {
    it('replays the frozen pilot with ' + mode, async () => {
        vi.useFakeTimers()
        let state = seed
        vi.spyOn(Math, 'random').mockImplementation(() => (state = (state * 16807) % 2147483647) / 2147483647)
        // G4 stops at the SDK handoff. Compare collection without simulating an SDK receipt.
        const cases = Object.entries(scenarios).filter(([id]) => mode !== 'g4' || !id.startsWith('T'))
        const expected = cases.flatMap(([id]) => expectedRows(id))
            .map(row => mode === 'g4' ? { ...row, destination: 'sdk.track' } : row)
        const handoffs: object[] = []
        const captured: object[] = [], attempts: any[] = []
        const actions: { caseId: string, at: number, action: number }[] = []
        for (const [caseId, steps] of cases) {
            history.replaceState({}, '', '/pilot')
            localStorage.clear()
            captures.length = 0
            vi.setSystemTime(0)
            visibility(false)
            MockIntersectionObserver.reset()
            setTrackGlobalConfig({ enableBatch: caseId === 'T1', trackUrl: '/track', batchConfig: { batchSize: 2 } })
            let offline = false
            vi.mocked(fetch).mockImplementation(async (url, init) => {
                const body = JSON.parse(String(init?.body))
                if (mode === 'manual') captures.push(body)
                attempts.push({ caseId, at: Date.now(), destination: String(url), body, offline })
                if (offline) throw new Error('offline')
                return new Response(null, { status: 200 })
            })
            const tracker = mode === 'g4' ? (await import('./comparison/handoff')).createHandoff(pageViewId,
                (eventName, fields) => handoffs.push({ caseId, destination: 'sdk.track',
                    event: { eventName, ...fields, timestamp: Date.now() } })) : mode === 'browser' || mode === 'react' || mode === 'html' ? (await import('./native')).createPilotTracker(caseId === 'T1') : undefined
            const callbacks = new Map<string, (ok: boolean) => void>()
            const ReactPilot = mode === 'react' || mode === 'g4' ? (await import('./ReactPilot')).ReactPilot : null
            const html = mode === 'html' && tracker ? (await import('./markup')).mountMarkup(
                tracker, caseId.startsWith('S1'), (id, done) => {
                    actions.push({ caseId, at: Date.now(), action: Number(id.slice(4)) })
                    callbacks.set(id, done)
                },
            ) : null
            const page = (cardId: string) => {
                if (mode === 'html') return null
                const props = { stay: caseId.startsWith('S1'), cardId,
                    submit: (id: string, done: (ok: boolean) => void) => { callbacks.set(id, done) } }
                if (mode === 'g4' && ReactPilot && tracker) return <StrictMode>
                    <ReactPilot tracker={tracker} {...props} />
                </StrictMode>
                return ReactPilot && tracker ? <ReactPilot tracker={tracker} {...props} /> :
                    <Pilot mode={mode as Mode} tracker={tracker} {...props} />
            }
            const react = html ? null : render(page('A'))
            const view = html ?? react!
            for (const [at, action, value] of steps) {
                await act(async () => { await vi.advanceTimersByTimeAsync(at - Date.now()) })
                const find = (selector: string) => view.container.querySelector(selector)!
                switch (action) {
                    case 'unrelated': fireEvent.click(find('[data-unrelated]')); break
                    case 'click': fireEvent.click(find('[data-icon]')); break
                    case 'failure':
                    case 'success': act(() => callbacks.get('req-' + value)!(action === 'success')); break
                    case 'scroll':
                        act(() => MockIntersectionObserver.instances.at(-1)!.trigger([{
                            target: find('article'), isIntersecting: Number(value) > 0, intersectionRatio: Number(value),
                        }]))
                        break
                    case 'hide':
                    case 'show': act(() => visibility(action === 'hide')); break
                    case 'swap':
                        if (html) html.swap(String(value))
                        else react!.rerender(page(String(value)))
                        await Promise.resolve() // deliver the DOM mutation batch before the next sample
                        break
                    case 'active': fireEvent.mouseDown(window); break
                    case 'unmount': view.unmount(); break
                    case 'enqueue': {
                        const destination = '/' + String(value).toLowerCase()
                        const params = { eventName: String(value), type: TrackType.CUSTOM, sourceId: value, pageViewId }
                        if (mode === 'manual') await sendManual(params, destination)
                        else if (tracker) tracker.track(params.eventName, { sourceId: value }, { destination })
                        else await sendTrack(params, { batchTrackUrl: destination })
                        break
                    }
                    case 'navigate': history.replaceState({}, '', '/next'); break
                    case 'offline': offline = true; break
                    case 'online':
                        offline = false
                        if (mode === 'hooks' || mode === 'compat') await retryFailedTracks(true)
                        if (tracker) window.dispatchEvent(new Event('online'))
                        break
                }
            }
            html?.unmount()
            cleanup()
            await vi.advanceTimersByTimeAsync(0)
            await tracker?.destroy()
            for (const event of captures) captured.push({ caseId, event })
            vi.clearAllTimers()
        }
        if (mode === 'g4') {
            expect(attempts).toEqual([])
            expect(captured).toHaveLength(expected.length)
            expect(reconcile(expected, handoffs)).toEqual([])
            expect(JSON.stringify(handoffs)).not.toContain('DO_NOT_CAPTURE')
            if (process.env.PILOT_OUTPUT) writeFileSync(process.env.PILOT_OUTPUT + '/g4.handoffs.json',
                JSON.stringify({ captured, handoffs, expected }, null, 2) + '\n')
            return
        }
        const arrived = attempts.filter(a => !a.offline).flatMap(a =>
            (a.body.tracks ?? [a.body]).map((event: object) => ({ caseId: a.caseId, destination: a.destination, event })))
        const diff = reconcile(expected, mode === 'html' ? compareMarkup(arrived, actions) : arrived)
        if (process.env.PILOT_OUTPUT) {
            writeFileSync(process.env.PILOT_OUTPUT + '/' + mode + '.json',
                JSON.stringify({ seed, scenarios, expected, captured, attempts, actions }))
        }
        expect(JSON.stringify(attempts)).not.toContain('DO_NOT_CAPTURE')
        expect(diff.filter(d => d.caseId === 'C1')).toEqual([])
        if (mode === 'manual') expect(diff.map(d => [d.caseId, d.kind])).toEqual([['T2-offline', 'missing']])
        if (mode === 'compat') {
            expect(diff.map(d => [d.caseId, d.kind])).toEqual([
                ['E1-999', 'unexpected'], ['E1-1000', 'time'], ['E2', 'time'],
                ['E3', 'unexpected'], ['E3', 'missing'],
            ])
        } else if (mode !== 'manual' && !process.env.PILOT_LEGACY) {
            expect(captured).toHaveLength(expected.length)
            expect(diff).toEqual([])
        }
    })
}
