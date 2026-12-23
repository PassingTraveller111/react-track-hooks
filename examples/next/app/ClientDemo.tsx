'use client'

import { useEffect, useState } from 'react'
import { TrackerProvider, useTrackClick, useTrackExposure, useTrackFirstRender } from 'react-track-hooks'
import { createBrowserTracker, type BrowserTracker } from 'react-track-hooks/browser'
import { trips } from '../../shared/landscape'

function Trip() {
    const [index, change] = useState(0)
    const [saved, save] = useState<string[]>([])
    const trip = trips[index]
    const liked = saved.includes(trip.id)
    useTrackFirstRender('page_view', { screen: 'next-travel' })
    const ref = useTrackExposure<HTMLElement>({
        eventName: 'trip_exposure', threshold: .5, duration: 1000, scope: 'page',
        exposureKey: trip.id, params: { tripId: trip.id, position: index + 1 },
    })
    const favorite = useTrackClick('favorite_click', { tripId: trip.id })
    return <section>
        <article ref={ref}>
            <img src={trip.art} alt={trip.name + '旅行插画'}/>
            <div className="pad">
                <h2>{trip.name}</h2>
                <div className="buttons">
                    <button aria-pressed={liked} onClick={e => {
                        favorite(e, { saved: !liked })
                        save(liked ? saved.filter(id => id !== trip.id) : [...saved, trip.id])
                    }}>{liked ? '取消收藏' : '收藏行程'}</button>
                    <button onClick={() => change((index + 1) % trips.length)}>下一张 →</button>
                </div>
            </div>
        </article>
    </section>
}

export function ClientDemo() {
    const [tracker, setTracker] = useState<BrowserTracker>()
    const [log, setLog] = useState<{ id: string, text: string }[]>([])
    useEffect(() => {
        const instance = createBrowserTracker({ trackUrl: '/demo' }, {
            async transport({ events }) {
                const rows = events.map(({ eventId, eventName, properties }) => ({
                    id: eventId, text: eventName + '\n' + JSON.stringify(properties, null, 2),
                }))
                setLog(prev => [...rows, ...prev].slice(0, 30))
            },
        })
        setTracker(instance)
        return () => { void instance.destroy() }
    }, [])
    if (!tracker) return <p role="status">正在初始化本地示例…</p>
    return <TrackerProvider tracker={tracker}>
        <div className="example">
            <Trip/>
            <section className="pad">
                <h2>本地事件</h2>
                <div id="events" aria-live="polite">{log.map(row => <pre key={row.id}>{row.text}</pre>)}</div>
            </section>
        </div>
    </TrackerProvider>
}
