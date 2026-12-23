import { ClientDemo } from './ClientDemo'

export default function Page() {
    return <main>
        <span>react-track-hooks　/　App Router</span>
        <h1>Next.js 示例</h1>
        <p>这段介绍由服务端渲染。浏览器挂载后，卡片开始采集点击和连续曝光事件。</p>
        <ClientDemo />
        <p>保持卡片可见至少 50% 满 1 秒，或点击收藏。所有记录只保留在当前页面。</p>
    </main>
}
