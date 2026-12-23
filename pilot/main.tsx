import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { setTrackGlobalConfig } from '../src'
import { Pilot, type Mode } from './Pilot'
import { createPilotTracker } from './native'
import { Migration } from './Migration'
import './style.css'

setTrackGlobalConfig({ trackUrl: '/track', enableBatch: false })

type Row = { number: number, destination: string, event: { eventName: string, timestamp: number } }
const records = '/__pilot/records'

function Log() {
    const [rows, setRows] = useState<Row[]>([])
    const [online, setOnline] = useState(false)
    useEffect(() => {
        async function read() {
            try {
                setRows(await (await fetch(records)).json())
                setOnline(true)
            } catch { setOnline(false) }
        }
        void read()
        const timer = setInterval(read, 500)
        return () => clearInterval(timer)
    }, [])
    return <section>
        <header><h2>接收记录 <small>{rows.length}</small></h2>
            <button onClick={() => fetch(records, { method: 'DELETE' })}>清空</button></header>
        <p className="status">{online ? '● 本地接收端已连接' : '正在连接本地接收端'}　/track · /legacy</p>
        {rows.length === 0 && <p className="empty">等待事件到达</p>}
        {[...rows].reverse().map(row => <details key={row.number}>
            <summary><time>{new Date(row.event.timestamp).toISOString().slice(11, 23)}</time>
                {row.event.eventName} <small>{row.destination}</small></summary>
            <pre>{JSON.stringify(row.event, null, 2)}</pre>
        </details>)}
    </section>
}

function NativePilot({ id, ok, mode }: { id: string, ok: boolean, mode: 'browser' | 'react' }) {
    const [tracker, setTracker] = useState<ReturnType<typeof createPilotTracker>>()
    useEffect(() => {
        const instance = createPilotTracker()
        setTracker(instance)
        return () => { queueMicrotask(() => void instance.flush().finally(() => instance.destroy())) }
    }, [])
    if (!tracker) return null
    const submit = (_: string, done: (ok: boolean) => void) => setTimeout(() => done(ok), 150)
    if (mode === 'react') return <Migration tracker={tracker} cardId={id} submit={submit} />
    return <div className="viewport"><Pilot mode="browser" tracker={tracker} stay cardId={id} submit={submit} /></div>
}

function App() {
    const [mode, setMode] = useState<Mode>('react')
    const [id, setId] = useState('A')
    const [ok, setOk] = useState(true)
    return <>
        <header className="brand"><strong>react-track-hooks</strong><small>本地试点　/　合成数据　<a href="/cms/">CMS 示例 ↗</a></small></header>
        <h1>埋点试验台</h1>
        <p>滚动推荐区、切换卡片或点击试用，展开右侧记录核对上报字段。时间为 UTC。</p>
        <div className="grid">
            <section>
                <header><h2>推荐区</h2>
                    <select aria-label="采集方案" value={mode} onChange={e => setMode(e.target.value as Mode)}>
                        <option value="react">React 迁移与回退</option>
                        <option value="compat">旧签名 · 即时曝光</option>
                        <option value="browser">Browser 采集器</option>
                        <option value="manual">手写对照</option>
                        <option value="hooks">旧签名 · 连续曝光</option>
                    </select>
                </header>
                <div className="controls">
                    <button onClick={() => setId(id === 'A' ? 'B' : 'A')}>切换卡片</button>
                    <label><input type="checkbox" checked={ok} onChange={() => setOk(!ok)} /> 模拟提交成功</label>
                </div>
                {mode === 'browser' || mode === 'react' ? <NativePilot key={mode} mode={mode} id={id} ok={ok} /> :
                    <div className="viewport" key={mode}>
                        <Pilot mode={mode} stay cardId={id} submit={(_, done) => setTimeout(() => done(ok), 150)} />
                        <p>继续滚动可让卡片完全移出视口。</p>
                    </div>}
            </section>
            <Log />
        </div>
        <footer>新版曝光要求前台连续可见至少 50% 满 1 秒。旧签名即时模式与 1.0.8 不等待。试用结果沿用点击时选定的路径。</footer>
    </>
}
createRoot(document.getElementById('root')!).render(<App />)
