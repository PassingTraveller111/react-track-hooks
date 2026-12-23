import { useEffect, useRef, useState } from 'react'
import { useTrackClick, useTrackCustom, useTrackExposure, useTrackPageStay } from '../src'
import type { BrowserTracker } from '../src/browser'
import { button, card, pageViewId } from './scenarios'

export type Mode = 'manual' | 'hooks' | 'browser' | 'compat' | 'react'
export type Submit = (id: string, done: (ok: boolean) => void) => void

export function sendManual(event: Record<string, unknown>, destination = '/track') {
    const body = { pageViewId, ...event, timestamp: Date.now(), url: location.href }
    return fetch(destination, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body) }).catch(() => undefined)
}

function useManualExposure(id: string) {
    const ref = useRef<HTMLElement>(null)
    const seen = useRef(new Set<string>())
    useEffect(() => {
        const node = ref.current!
        let timer: ReturnType<typeof setTimeout> | undefined
        const reset = () => { clearTimeout(timer); timer = undefined }
        const observer = new IntersectionObserver(entries => {
            for (const e of entries) {
                if (document.hidden || !e.isIntersecting || e.intersectionRatio < 0.5) reset()
                else if (!seen.current.has(id) && timer === undefined) {
                    timer = setTimeout(() => {
                        if (document.hidden) return
                        seen.current.add(id)
                        void sendManual({ eventName: 'card_exposure', ...card(id) })
                    }, 1000)
                }
            }
        }, { threshold: 0.5 })
        function update() {
            reset()
            observer.disconnect()
            if (!document.hidden) observer.observe(node)
        }
        update()
        document.addEventListener('visibilitychange', update)
        return () => {
            reset()
            observer.disconnect()
            document.removeEventListener('visibilitychange', update)
        }
    }, [id])
    return ref
}

function ManualStay() {
    useEffect(() => {
        let start: number | undefined = document.hidden ? undefined : Date.now()
        let last = Date.now(), segment = 0
        function finish() {
            if (start === undefined) return
            const stayTime = last - start
            start = undefined
            if (stayTime >= 2000) void sendManual({ eventName: 'page_stay', segment: ++segment, stayTime })
        }
        function active() {
            if (document.hidden) return
            last = Date.now()
            start ??= last
        }
        const visibility = () => document.hidden ? finish() : active()
        const idle = setInterval(() => { if (Date.now() - last >= 30 * 60 * 1000) finish() }, 1000)
        const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart']
        events.forEach(e => window.addEventListener(e, active))
        document.addEventListener('visibilitychange', visibility)
        return () => {
            clearInterval(idle)
            events.forEach(e => window.removeEventListener(e, active))
            document.removeEventListener('visibilitychange', visibility)
            finish()
        }
    }, [])
    return null
}

function HooksStay() {
    useTrackPageStay('page_stay', { pageViewId, segment: 1 })
    return null
}

export type Props = { cardId: string, submit: Submit }
type PanelProps = Props & {
    target: React.Ref<HTMLElement>
    click: (e: React.MouseEvent, params: { action: number }) => void
    success: (params: { requestId: string, result: string }) => void
}

export function Panel({ cardId, submit, target, click, success }: PanelProps) {
    const action = useRef(0)
    const completed = useRef(new Set<string>())
    const [status, setStatus] = useState('尚未提交')
    return <>
        <article ref={target}>
            <small>为你推荐 · {cardId}</small>
            <h2>{cardId === 'A' ? '进阶版' : '协作版'}</h2>
            <button onClick={e => {
                click(e, { action: ++action.current })
                const requestId = 'req-' + action.current
                setStatus('提交中')
                submit(requestId, ok => {
                    setStatus(ok ? '试用已开通' : '开通失败')
                    if (!ok || completed.current.has(requestId)) return
                    completed.current.add(requestId)
                    success({ requestId, result: 'ok' })
                })
            }}>立即试用 <span data-icon>↗</span></button>
            <output>{status}</output>
        </article>
        <button data-unrelated>其他操作</button>
        <input aria-label="排除采集样本" defaultValue="DO_NOT_CAPTURE" />
    </>
}

function HooksPanel({ compatibility, ...props }: Props & { compatibility?: boolean }) {
    const target = useTrackExposure('card_exposure', { pageViewId, ...card(props.cardId) }, {
        exposureThreshold: 0.5,
        ...(!compatibility && { exposureDuration: 1000, exposureKey: card(props.cardId).exposureKey }),
    })
    const click = useTrackClick('trial_click', { pageViewId, ...button })
    const success = useTrackCustom('trial_success', { pageViewId })
    return <Panel {...props} target={target} click={click} success={success} />
}

function ManualPanel(props: Props) {
    const target = useManualExposure(props.cardId)
    return <Panel {...props} target={target}
        click={(_, p) => void sendManual({ eventName: 'trial_click', ...button, ...p })}
        success={p => void sendManual({ eventName: 'trial_success', ...p })} />
}

function BrowserPanel({ tracker, stay, ...props }: Props & { tracker: BrowserTracker, stay: boolean }) {
    const target = useRef<HTMLElement>(null)
    useEffect(() => {
        if (stay) return tracker.stay.observe({ eventName: 'page_stay' })
    }, [tracker, stay])
    useEffect(() => {
        const params = card(props.cardId)
        return tracker.exposure.observe(target.current!, {
            eventName: 'card_exposure', params, exposureKey: params.exposureKey,
            threshold: 0.5, duration: 1000, scope: 'page',
        })
    }, [tracker, props.cardId])
    return <Panel {...props} target={target}
        click={(event, params) => tracker.click.capture(event.nativeEvent, {
            eventName: 'trial_click', params: { ...button, ...params },
        })}
        success={params => tracker.track('trial_success', params)} />
}

export function Pilot({ mode, stay, tracker, ...props }: Props & { mode: Mode, stay: boolean, tracker?: BrowserTracker }) {
    if (mode === 'browser' && tracker) return <BrowserPanel {...props} stay={stay} tracker={tracker} />
    const Stay = mode === 'manual' ? ManualStay : HooksStay
    return <>{stay && <Stay />}{mode === 'manual' ? <ManualPanel {...props} /> :
        <HooksPanel {...props} compatibility={mode === 'compat'} />}</>
}
