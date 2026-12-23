import * as legacy from '@pilot/legacy'
import { useLayoutEffect, useRef, useState } from 'react'
import type { BrowserTracker } from '../src/browser'
import type { Props } from './Pilot'
import { ReactPilot } from './ReactPilot'
import { button, card, pageViewId } from './scenarios'

legacy.setTrackGlobalConfig({ trackUrl: '/legacy', enableBatch: false })

const labels = { click: '试用点击', success: '开通成功', exposure: '卡片曝光', stay: '活跃停留' }
const allNew = { click: true, success: true, exposure: true, stay: true }
const allOld = { click: false, success: false, exposure: false, stay: false }

function LegacyStay() {
    legacy.useTrackPageStay('page_stay', { pageViewId })
    return null
}

export function Migration({ tracker, ...props }: Props & { tracker: BrowserTracker }) {
    const [routes, setRoutes] = useState(allNew)
    // Keep one owner for each exposure, including an in-progress interval.
    // Reattaching 1.0.8 to a card already counted by Browser would report it again.
    const owners = useRef(new Map<string, boolean>())
    const key = JSON.stringify([tracker.pageViewId, props.cardId])
    const useNewExposure = owners.current.get(key) ?? routes.exposure
    useLayoutEffect(() => { owners.current.set(key, useNewExposure) }, [key, useNewExposure])
    const target = legacy.useTrackExposure('card_exposure', { pageViewId, ...card(props.cardId) },
        { enable: !useNewExposure, exposureThreshold: 0.5 })
    const click = legacy.useTrackClick('trial_click', { pageViewId, ...button })
    const success = legacy.useTrackCustom('trial_success', { pageViewId })
    return <>
        <fieldset>
            <legend>勾选走新版，取消走 1.0.8</legend>
            <div className="switches">
                {(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
                    <label key={key}><input type="checkbox" data-route={key} checked={routes[key]}
                        onChange={() => setRoutes(prev => ({ ...prev, [key]: !prev[key] }))} />{labels[key]}</label>)}
            </div>
            <button data-rollback onClick={() => setRoutes(allOld)}>全部切回 1.0.8</button>
            <button data-migrate onClick={() => setRoutes(allNew)}>全部用新版</button>
            <div className="route-note">曝光开关从下一张新卡生效。当前 {props.cardId} 卡由{useNewExposure ? '新版' : '1.0.8'}采集。</div>
        </fieldset>
        {!routes.stay && <LegacyStay />}
        <div className="viewport">
            <ReactPilot {...props} tracker={tracker} stay={routes.stay} fallback={{
                click: routes.click ? undefined : click, success: routes.success ? undefined : success,
                target: useNewExposure ? undefined : target,
            }} />
            <p>继续滚动可让卡片完全移出视口。</p>
        </div>
    </>
}
