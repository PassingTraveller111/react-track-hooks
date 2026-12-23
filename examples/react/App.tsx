import { useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { TrackerProvider, useTrackClick, useTrackCustom, useTrackExposure, useTrackFirstRender, useTrackPageStay } from 'react-track-hooks'
import { trips } from '../shared/landscape'
import { Events } from './Events'
import { Dialog, Guide } from './Guide'
import { Icon, Logo } from './icons'
import type { Session } from './session'

const price = (value: number) => value.toLocaleString('en-US')

function Travel({ session }: { session: Session }) {
    const [index, change] = useState(0)
    const [saved, save] = useState<string[]>([])
    const [booking, book] = useState(false)
    const [people, setPeople] = useState(1)
    const [confirmed, confirm] = useState(false)
    const trip = trips[index]
    const liked = saved.includes(trip.id)
    const { enabled, entries } = useSyncExternalStore(session.subscribe, session.snapshot)
    useTrackFirstRender('page_view', { screen: 'travel' })
    useTrackPageStay('page_stay')
    const ref = useTrackExposure<HTMLElement>({
        eventName: 'trip_exposure', threshold: .5, duration: 1000, scope: 'page', exposureKey: trip.id,
        params: { tripId: trip.id, position: index + 1 },
    })
    const favorite = useTrackClick('favorite_click', { tripId: trip.id })
    const reserve = useTrackClick('booking_click', { tripId: trip.id })
    const submit = useTrackCustom('booking_confirm', { tripId: trip.id })
    const switchCard = useTrackClick('trip_switch', { from: trip.id })
    const go = (to: number) => (event: MouseEvent) => {
        const next = (to + trips.length) % trips.length
        if (index === next) return
        switchCard(event, { to: trips[next].id })
        change(next)
    }
    const exposed = session.exposed.has(trip.id)
    const exposure = entries.find(e => e.eventName === 'trip_exposure' && e.properties.tripId === trip.id &&
        e.page === session.tracker.pageViewId)
    return <>
        <div className="canvas">
            <div className="carousel">
                <button className="round back" aria-label="上一张" onClick={go(index - 1)}><Icon name="left" size={20}/></button>
                <article className="trip" ref={ref}>
                    <div className="picture">
                        <img src={trip.art} alt={trip.name + '旅行插画'}/>
                        <button className="round favorite" aria-label={liked ? '取消收藏' : '收藏行程'} aria-pressed={liked}
                            onClick={event => {
                                favorite(event, { saved: !liked })
                                save(liked ? saved.filter(id => id !== trip.id) : [...saved, trip.id])
                            }}><Icon name="heart" filled={liked} size={20}/></button>
                    </div>
                    <div className="trip-info">
                        <div className="spread"><h3>{trip.name}</h3><span className="score"><Icon name="star" size={16} filled/>{trip.score}</span></div>
                        <div className="facts"><Icon name="pin" size={15}/>{trip.location}<span className="divider"/>
                            <Icon name="clock" size={15}/>{trip.days} 天 {trip.days - 1} 晚</div>
                        <div className="spread actions"><span className="price"><strong><small>¥</small>{price(trip.price)}</strong> / 人起</span>
                            <button className="primary" onClick={event => {
                                reserve(event)
                                setPeople(1)
                                confirm(false)
                                book(true)
                            }}>立即预订<Icon name="arrow" size={17}/></button></div>
                    </div>
                </article>
                <button className="round next" aria-label="下一张" onClick={go(index + 1)}><Icon name="right" size={20}/></button>
            </div>
            <div className="dots">{trips.map((t,i) => <button key={t.id} aria-label={'查看' + t.name} aria-pressed={i === index} onClick={go(i)}/>)}</div>
        </div>
        <footer className="spread">
            <span><Icon name="eye" size={16}/>可见 ≥ 50% 且连续满 1 秒</span>
            <span className={exposed ? 'success' : ''} aria-live="polite">
                {exposed ? <><Icon name="check" size={15}/>{exposure?.stopped ? '已曝光，补报终止' : exposure?.failed ? '已曝光，待补报' : '已曝光'}</> : enabled ? '等待曝光' : '已暂停'}
            </span>
        </footer>
        {booking && <Dialog title={confirmed ? '模拟预订成功' : '确认行程'} close={() => book(false)}>
            <div className="summary"><img src={trip.art} alt=""/><div><h3>{trip.name}</h3>
                <p>{trip.days} 天 {trip.days - 1} 晚 · ¥{price(trip.price)} / 人</p></div></div>
            {!confirmed && <div className="spread people">出行人数<div className="row">
                <button className="icon" aria-label="减少人数" disabled={people === 1} onClick={() => setPeople(people-1)}><Icon name="minus"/></button>
                {people}<button className="icon" aria-label="增加人数" disabled={people === 9} onClick={() => setPeople(people+1)}><Icon name="plus"/></button>
            </div></div>}
            <p>{confirmed ? enabled ? '已触发 booking_confirm，可在实时事件中查看参数。' : '采集已暂停，本次未记录事件。' : '仅模拟业务操作，不会下单或扣款。'}</p>
            <button className="primary wide" onClick={() => {
                if (confirmed) return book(false)
                submit({ people, total: trip.price * people })
                confirm(true)
            }}>{confirmed ? '返回演示' : '模拟确认 · ¥' + price(people * trip.price)}</button>
        </Dialog>}
    </>
}

function Experiments({ session }: { session: Session }) {
    const { online, enabled, pending, failed, visit } = useSyncExternalStore(session.subscribe, session.snapshot)
    const [seconds, set] = useState(0)
    useEffect(() => {
        set(0)
        const start = performance.now()
        const timer = setInterval(() => set(Math.floor((performance.now() - start) / 1000)), 1000)
        return () => clearInterval(timer)
    }, [visit])
    return <section className="panel experiments" aria-label="进阶实验">
        <div><h3><Icon name="clock"/>页面停留</h3>
            <p>活动满 2 秒后重新访问，结算当前片段。</p>
            <div className="spread"><span>本次访问 {seconds} 秒</span>
                <button className="soft" disabled={!enabled} onClick={session.nextVisit}>重新访问</button></div></div>
        <div><h3><Icon name="box"/>批量上报</h3>
            <p>满 3 条或等待 5 秒后自动发送。</p>
            <div className="spread"><span>待发送 {pending} / 3</span>
                <div className="row"><button className="link" disabled={!enabled || !pending} onClick={() => void session.tracker.flush()}>立即发送</button>
                <button className="soft" disabled={!enabled} onClick={session.enqueue}>加入队列</button></div></div></div>
        <div><h3><Icon name="offline"/>离线重试</h3>
            <p>模拟离线后操作卡片，恢复时自动补报。</p>
            <div className="spread"><span className={failed ? 'warning' : ''}>待补报 {failed} 条</span>
                <button className="soft" disabled={!enabled} onClick={() => void session.online(!online)}>{online ? '模拟离线' : '恢复网络'}</button></div></div>
    </section>
}

function Playground({ session, reset, guide }: { session: Session, reset: () => void, guide: () => void }) {
    const { entries, visit, enabled, online } = useSyncExternalStore(session.subscribe, session.snapshot)
    return <TrackerProvider tracker={session.tracker}>
        <main>
            <div className="heading spread"><div><h1>埋点演示台</h1>
                <p>操作左侧旅行卡片，实时查看 SDK 采集的事件和参数。</p></div>
                <div className="row controls">
                    {!online && <span className="warning">模拟离线</span>}
                    <button role="switch" aria-checked={enabled} aria-label="事件采集" onClick={() => session.enable(!enabled)}>
                        <span className="switch"/>{enabled ? '采集开启' : '采集暂停'}</button>
                    <span className="divider"/>
                    <button className="reset" aria-label="重置演示" onClick={reset}><Icon name="reset" size={16}/>重置演示</button>
                </div>
            </div>
            <div className="pair">
                <section className="panel preview">
                    <header className="panel-title spread"><h2><Icon name="preview" size={21}/>交互预览</h2>
                        <button className="link" onClick={guide}><Icon name="code" size={17}/>查看代码</button>
                    </header>
                    <Travel key={visit} session={session}/>
                </section>
                <Events entries={entries} session={session}/>
            </div>
            <Experiments session={session}/>
        </main>
    </TrackerProvider>
}

export function App({ session, reset, revision }: { session: Session, reset: () => void, revision: number }) {
    const [dialog, set] = useState<'code' | 'guide' | null>(null)
    const [night, toggle] = useState(false)
    return <div className={'app' + (night ? ' dark' : '')}>
        <div className="top"><header className="spread">
            <div className="row"><a className="brand" href="#top"><Logo/>react-track-hooks</a>
                <nav><a href="#top" aria-current="page">演示台</a>
                    <button onClick={() => set('guide')}>接入指南</button></nav></div>
            <div className="row utilities">
                <button className="icon" aria-label={night ? '切换浅色' : '切换深色'} onClick={() => toggle(!night)}><Icon name={night ? 'sun' : 'moon'} size={19}/></button>
                <span className="divider"/>
                <a aria-label="GitHub 项目" href="https://github.com/PassingTraveller111/react-track-hooks" target="_blank" rel="noreferrer"><Icon name="github" size={19}/><span>GitHub</span><Icon name="external" size={15}/></a>
            </div>
        </header></div>
        <Playground key={revision} session={session} reset={reset} guide={() => set('code')}/>
        {dialog && <Guide intro={dialog === 'guide'} close={() => set(null)}/>}
    </div>
}
