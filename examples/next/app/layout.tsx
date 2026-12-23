import type { ReactNode } from 'react'
import '../../shared/example.css'

export const metadata = { title: 'Next.js 示例 · react-track-hooks', description: '使用 App Router 和客户端 Provider 采集旅行卡片事件' }

export default function Layout({ children }: { children: ReactNode }) {
    return <html lang="zh-CN"><body>{children}</body></html>
}
