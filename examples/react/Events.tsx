import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './icons'
import type { Entry, Session } from './session'

const types: Record<string, [string, IconName]> = {
    exposure: ['曝光', 'eye'], click: ['点击', 'preview'], first_render: ['首渲染', 'render'],
    custom: ['自定义', 'spark'], page_stay: ['停留', 'clock'],
}
const time = new Intl.DateTimeFormat('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
const kind = (item: Entry) => String(item.properties.type ?? 'custom')

export function Copy({ text }: { text: string }) {
    const [status, set] = useState('')
    useEffect(() => {
        if (!status) return
        const id = setTimeout(() => set(''), 1600)
        return () => clearTimeout(id)
    }, [status])
    async function copy() {
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
            else {
                const el = document.body.appendChild(document.createElement('textarea'))
                el.value = text
                el.select()
                const copied = document.execCommand('copy')
                el.remove()
                if (!copied) throw Error()
            }
            set('已复制')
        } catch { set('请手动复制') }
    }
    return <button className="icon copy" title="复制" aria-label="复制" onClick={copy}>
        {status || <Icon name="copy" size={15} />}</button>
}

export function Code({ text }: { text: string }) {
    return <div className="code"><Copy text={text}/><pre><code>{text.split(/("(?:[^"\\]|\\.)*"(?=\s*:)|"(?:[^"\\]|\\.)*"|'[^'\n]*'|\b(?:import|const|from|return|true|false|null|function|export|default|async|await|new|\d+(?:\.\d+)?)\b)/g)
        .map((word, i, tokens) => i % 2 === 0 ? word : <span key={i} className={tokens[i+1]?.trimStart().startsWith(':') ?
            'key' : /^['"]/.test(word) ? 'string' : /^\d/.test(word) ? 'num' : 'keyword'}>{word}</span>)}</code></pre></div>
}

function Detail({ event }: { event: Entry }) {
    const [all, set] = useState(false)
    const { type, ...props } = event.properties
    return <div className="detail">
        <Code text={JSON.stringify(all ? event : props, null, 2)} />
        <div className="spread detail-foot">
            <span className={event.failed ? 'warning' : 'success'}>
                <Icon name={event.failed ? 'offline' : 'check'} size={14} />
                {event.stopped ? '补报已终止' : event.failed ? '模拟失败，等待补报' : event.attempts > 1 ? '补报成功' : '模拟成功'}
                {event.protocol === 'batch' && ' · 批次 #' + event.request}
            </span>
            <button onClick={() => set(!all)}>{all ? '仅看参数' : '完整事件'}<Icon name="right" size={12}/></button>
        </div>
    </div>
}

export function Events({ entries, session }: { entries: Entry[], session: Session }) {
    const [filter, select] = useState('all')
    const [expanded, expand] = useState<string | null>(null)
    const list = useRef<HTMLDivElement>(null)
    const filtered = entries.filter(e => filter === 'all' || filter === kind(e))
    const newest = filtered[0]
    useEffect(() => {
        expand(newest?.eventId ?? null)
        if (list.current) list.current.scrollTop = 0
    }, [newest, filter])
    function download() {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' }))
        link.download = 'track-events.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
    return <section className="panel events" aria-label="实时事件">
        <header className="panel-title spread">
            <h2><Icon name="activity" size={21}/>实时事件<span aria-live="polite" className="count">{filtered.length}</span></h2>
            <div className="row">
                <label className={'filter' + (filter === 'all' ? '' : ' selected')}>
                    <Icon name="filter" size={15}/>{filter === 'all' ? '全部' : types[filter][0]}<Icon name="down" size={13}/>
                    <select aria-label="筛选事件" value={filter} onChange={e => select(e.target.value)}>
                        <option value="all">全部事件</option>
                        {Object.entries(types).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                </label>
                <span className="divider"/>
                <button className="icon" aria-label="清空记录" title="清空记录" disabled={!entries.length} onClick={session.clear}><Icon name="bin" size={17}/></button>
            </div>
        </header>
        <div ref={list} className="entries">
            {!filtered.length && <div className="empty"><Icon name="activity" size={32}/><strong>{filter === 'all' ? '等待新事件' : '暂无匹配事件'}</strong>
                {filter === 'all' ? '试着收藏一条行程，或切换旅行卡片' : <button onClick={() => select('all')}>查看全部事件</button>}</div>}
            {filtered.map(e => {
                const t = kind(e)
                const [label, icon] = types[t] ?? types.custom
                const open = expanded === e.eventId
                return <article className="entry" key={e.eventId} data-event={e.eventName}>
                    <button className="entry-button" aria-expanded={open} onClick={() => expand(open ? null : e.eventId)}>
                        <span className={'event-icon ' + t}><Icon name={icon} size={18}/></span>
                        <span className="event-name">{e.eventName}</span>
                        <span className={'badge ' + t}>{label}</span>
                        {e.failed && <span aria-label="等待补报" className="error-dot"/>}
                        <time>{time.format(e.occurredAt)}</time><Icon name="down" size={15}/>
                    </button>
                    {open && <Detail event={e}/>}
                </article>
            })}
        </div>
        <footer className="spread"><span><Icon name="shield" size={15}/>本地模拟，数据不外发</span>
            <button disabled={!filtered.length} onClick={download}><Icon name="download" size={15}/>导出 JSON</button>
        </footer>
    </section>
}
