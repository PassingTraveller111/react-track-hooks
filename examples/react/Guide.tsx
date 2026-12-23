import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { Code } from './Events'

export function Dialog({ title, children, close }: { title: string, children: ReactNode, close: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null)
    useEffect(() => {
        const node = dialog.current!
        node.showModal()
        return () => node.close()
    }, [])
    return <dialog ref={dialog} aria-label={title} onCancel={close} onClick={e => {
        if (e.target === dialog.current) close()
    }}><div className="dialog-body">
        <header className="spread"><h2>{title}</h2>
            <button className="icon" aria-label="关闭" onClick={close}><Icon name="close" size={21}/></button></header>
        {children}
    </div></dialog>
}

const snippets = {
    '曝光': `import { useTrackExposure } from 'react-track-hooks'

function Trip({ trip, position }) {
  const ref = useTrackExposure({
    eventName: 'trip_exposure',
    exposureKey: trip.id,
    threshold: 0.5,
    duration: 1000,
    scope: 'page',
    params: { tripId: trip.id, position },
  })
  return <article ref={ref}>{trip.name}</article>
}`,
    '点击': `import { useTrackClick } from 'react-track-hooks'

function Favorite({ trip, saved, toggle }) {
  const track = useTrackClick('favorite_click', {
    tripId: trip.id,
  })
  return <button onClick={event => {
    track(event, { saved: !saved })
    toggle()
  }}>收藏</button>
}`,
    '自定义': `import { useTrackCustom } from 'react-track-hooks'

function Confirm({ trip, people }) {
  const book = useTrackCustom('booking_confirm', {
    tripId: trip.id,
  })

  // 在业务确认成功后再记录结果
  return <button onClick={() => book({
    people, total: people * trip.price,
  })}>模拟确认</button>
}`,
    '停留': `import { useTrackPageStay } from 'react-track-hooks'

function Page() {
  useTrackPageStay('page_stay')
  return <main>旅行推荐</main>
}

// 按最后一次活动结算，默认忽略不足 2 秒的片段。
// 切换页面时先调用 tracker.beginPage(newId)，
// 再挂载新的页面组件。`,
    '首渲染': `import { useTrackFirstRender } from 'react-track-hooks'

function Page() {
  useTrackFirstRender('page_view', {
    screen: 'travel',
  })
  return <main>旅行推荐</main>
}`,
    '批量与补报': `// 实例配置 batchTrackUrl 和 batchConfig
const batchConfig = {
  batchSize: 3, batchInterval: 5000, maxWait: 5000,
}

// 显式将这个事件加入批量队列
tracker.track('batch_sample', { sequence: 1 }, {
  batch: true,
})

await tracker.flush()     // 刷新待发队列
await tracker.retry(true) // 网络恢复后手动补报`,
}

const gettingStarted = {
    React: `import { createRoot } from 'react-dom/client'
import { TrackerProvider } from 'react-track-hooks'
import { createBrowserTracker } from 'react-track-hooks/browser'

const tracker = createBrowserTracker({
  trackUrl: '/events',
}, {
  async transport({ events }) {
    console.log(events) // 仅在本地查看
  },
})

createRoot(document.getElementById('root')).render(
  <TrackerProvider tracker={tracker}>
    <App />
  </TrackerProvider>
)`,
    'Next.js': `'use client'
import { useEffect, useState } from 'react'
import { TrackerProvider } from 'react-track-hooks'
import { createBrowserTracker } from 'react-track-hooks/browser'

export function Client({ children }) {
  const [tracker, set] = useState(null)
  useEffect(() => {
    const instance = createBrowserTracker(
      { trackUrl: '/events' },
      { async transport({ events }) { console.log(events) } }
    )
    set(instance)
    return () => { void instance.destroy() }
  }, [])
  return tracker ? <TrackerProvider tracker={tracker}>
    {children}
  </TrackerProvider> : null
}`,
    '原生 HTML': `<button data-track-click="favorite_click"
        data-track-exposure="trip_exposure"
        data-track-duration="1000"
        data-track-id="fuji">收藏</button>

<script type="module">
  import { createBrowserTracker } from 'react-track-hooks/browser'
  import { enableDeclarativeTracking } from 'react-track-hooks/browser/declarative'

  const tracker = createBrowserTracker(
    { trackUrl: '/events' },
    { async transport({ events }) { console.log(events) } }
  )
  const dispose = enableDeclarativeTracking(tracker, {
    click: true, exposure: true,
    allowedEvents: ['favorite_click', 'trip_exposure'],
  })
  // 卸载时调用 dispose()
</script>`,
}
export function Guide({ intro, close }: { intro: boolean, close: () => void }) {
    const items: Record<string, string> = intro ? gettingStarted : snippets
    const [active, set] = useState(Object.keys(items)[0])
    return <Dialog close={close} title={intro ? '接入指南' : '示例代码'}>
        <p>{intro ? '示例使用仓库内的工作区版本。以下片段用于已配置模块打包的项目。' : '在 TrackerProvider 内使用这些 API。点击右上角可复制代码。'}</p>
        <div className="tabs">{Object.keys(items).map(key =>
            <button key={key} aria-pressed={key === active} onClick={() => set(key)}>{key}</button>)}</div>
        <Code text={items[active]}/>
        {intro && <div className="guide-links">{active === '原生 HTML' ? <a href="./html/index.html">打开原生 HTML 示例 <Icon name="external" size={15}/></a>
            : <span>从仓库根目录运行 <code>{active === 'React' ? 'npm run demo' : 'npm run demo:next'}</code></span>}</div>}
    </Dialog>
}
