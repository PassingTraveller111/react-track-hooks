# react-track-hooks

[![npm version](https://img.shields.io/npm/v/react-track-hooks.svg)](https://www.npmjs.com/package/react-track-hooks)
[![license](https://img.shields.io/npm/l/react-track-hooks.svg)](https://github.com/PassingTraveller111/react-track-hooks/blob/main/LICENSE)

一个轻量、易用的 React 埋点 Hooks 库，支持点击埋点、曝光埋点、页面停留时长埋点、组件首次渲染埋点、自定义埋点，内置**智能批量上报**和**增强型失败重试**机制，适配 React/Next.js 项目。

[安装](#安装) · [React 快速开始](#react-项目) · [Next.js 快速开始](#nextjs-app-router) · [官方示例](examples/README.md) · [旧版兼容说明](#兼容说明)

## 项目架构

[快速开始](#快速开始)适用于 2.x。1.x 项目升级前请看[迁移到 Provider](#迁移到-provider)。源码入口和调用链见[源码导读](src/README.md)。

[分层架构设计](docs/architecture.md)将职责分为三层。独立 Core、Browser、React Provider、两种曝光签名和可选 HTML 入口均已实现。详见[前两期回放](docs/acceptance.md)、[第 3 期 React 验收与对比](docs/react-migration.md)和[第 4 期声明式验收](docs/declarative.md)。

| 层级 | 职责 | 以卡片曝光为例 |
| --- | --- | --- |
| 第一层 · Core SDK | 处理事件、批量发送、持久化和失败重试 | 卡片卸载后继续投递已接收的曝光事件 |
| 第二层 · 浏览器采集器 | 提取点击信息、判断曝光、计算停留时长、管理页面显隐 | 检查可见比例和连续时长，按业务身份去重 |
| 第三层 · 接入适配 | 通过 React Hooks 或[声明式埋点](docs/architecture.md#声明式埋点)绑定节点与业务参数 | 组件挂载或插入带标记的节点时注册观察，移除时解除订阅 |

分期交付、工期估算和回退步骤见[开发计划](docs/development-plan.md)。旧版复现用例、横向对照与选型标准见[埋点方案对比评估](docs/evaluation.md)。

**第 5 期已完成本地横向验证，暂缓生产灰度。** [选型报告](docs/phase5.md)对比四种 React 接入和六条投递路径。升级前请核对[兼容与回退步骤](docs/upgrade.md)及[灰度门槛](docs/rollout.md)。测试中的神策适配器、逐条回执和 503 额外补报均未设为 SDK 默认行为。

## 演示页面

- [官方交互示例](examples/README.md)包含 React 演示台、Next.js App Router 和原生 HTML。仓库根目录执行 `npm run demo` 即可启动 React 和原生示例。运行 `npm run demo:build` 后可直接打开 `examples/dist/index.html`，无需启动服务。
- 在仓库根目录运行 `npm run pilot:cms`，直接打开 `.pilot/cms/index.html`。这个[离线示例](pilot/cms/index.html)可切换采集模式、复用卡片和查看本地事件，不发送网络请求。
- [在线演示页面](https://visionaryblog.cn/trackTest)：展示点击、曝光、首渲染、自定义、页面停留、批量上报、失败重试和页面隐藏处理的完整链路。

## 特性
- 🚀 开箱即用：提供常用埋点场景的 Hooks，无需重复封装
- 📦 智能批量上报：支持埋点批量入队、定时/定量触发上报，减少网络请求
- 🔄 失败重试支持指数退避，可通过 `namespace` 启用 `localStorage` 持久化
- 🎯 曝光观察：支持设置观察阈值和单次触发选项
- ⏱ 页面停留时长：结合用户操作、无操作超时和页面显隐，统计活跃片段
- ⚡ 轻量无依赖：体积小，不引入额外冗余依赖
- 📝 完整 TypeScript 类型：提供完善的类型声明，开发更友好
- 🌐 框架适配：支持 React 16.8+、Next.js（App Router/Pages Router）

## 安装

在业务项目中安装 2.x。

```sh
npm install react-track-hooks@^2
```

使用 React Hooks 时，项目需安装 React 和 React DOM。独立的 Core、Browser 和声明式入口可在没有 React 的项目中使用。

**从 1.x 升级前**，请把 `useTrackInit` 换成 [TrackerProvider](#迁移到-provider)，并确认接收端允许每条事件携带 `eventId`。按接收目标和事件 ID 去重可以避免补报时重复写入。详见[兼容说明](#兼容说明)。

## 快速开始

按项目选择 [React](#react-项目) 或 [Next.js App Router](#nextjs-app-router) 入口，再添加同一个[行程组件](#共用业务组件)。入口负责创建实例，`TrackerProvider` 把它传给子组件，业务组件通过 Hooks 记录事件。

下面的 `/api/track` 是示例地址，请替换为能接收 JSON POST 的接口。只设置 `trackUrl` 时逐条发送。仓库里的 React 和 Next.js 演示通过自定义 `transport` 在页面内展示事件，不会请求该接口。

### React 项目

在浏览器入口创建一次实例，避免组件重新渲染时重复注册监听。下面使用 React 18+ 的 `createRoot`，`TripDetails` 见[共用业务组件](#共用业务组件)。

```tsx
// src/main.tsx
import { createRoot } from 'react-dom/client'
import { TrackerProvider } from 'react-track-hooks'
import { createBrowserTracker } from 'react-track-hooks/browser'
import { TripDetails } from './TripDetails'

const tracker = createBrowserTracker({ trackUrl: '/api/track' })
const root = createRoot(document.getElementById('root')!)

root.render(
  <TrackerProvider tracker={tracker}>
    <TripDetails tripId="42" />
  </TrackerProvider>,
)
```

如果应用会主动卸载，先执行 `root.unmount()` 让组件解除订阅，再依次执行 `await tracker.flush()` 和 `await tracker.destroy()`。Provider 卸载时不会销毁传入的实例。完整示例见 [React 入口](examples/react/main.tsx)和[实例管理](examples/react/session.ts)。

### Next.js App Router

保留服务端页面，在需要采集的区域引入客户端组件。将 `createBrowserTracker` 放在 `useEffect` 中，确保只在浏览器挂载后创建实例。`TripDetails` 见[共用业务组件](#共用业务组件)。

```tsx
// app/TrackedTrip.tsx
'use client'

import { useEffect, useState } from 'react'
import { TrackerProvider } from 'react-track-hooks'
import { createBrowserTracker, type BrowserTracker } from 'react-track-hooks/browser'
import { TripDetails } from './TripDetails'

export function TrackedTrip({ tripId }: { tripId: string }) {
  const [tracker, setTracker] = useState<BrowserTracker>()

  useEffect(() => {
    const instance = createBrowserTracker({ trackUrl: '/api/track' })
    setTracker(instance)
    return () => {
      void instance.flush().finally(() => instance.destroy())
    }
  }, [])

  if (!tracker) return <p role="status">正在加载行程…</p>

  return (
    <TrackerProvider tracker={tracker}>
      <TripDetails tripId={tripId} />
    </TrackerProvider>
  )
}
```

```tsx
// app/page.tsx
import { TrackedTrip } from './TrackedTrip'

export default function Page() {
  return (
    <main>
      <h1>推荐行程</h1>
      <TrackedTrip tripId="42" />
    </main>
  )
}
```

服务端输出标题和占位内容，实例就绪后再挂载行程组件。需要直接出现在首屏 HTML 中的内容放在这个边界之外。可对照官方示例的[服务端页面](examples/next/app/page.tsx)和[客户端组件](examples/next/app/ClientDemo.tsx)。

### 共用业务组件

React 项目将以下文件放在 `src/TripDetails.tsx`，Next.js 项目放在 `app/TripDetails.tsx`。这里每页只有一条行程。改成列表时，把首次渲染和停留两个 Hook 放在页面组件中，每张卡片只绑定曝光和点击。

```tsx
// TripDetails.tsx
'use client'

import { useState } from 'react'
import {
  useTrackClick,
  useTrackExposure,
  useTrackFirstRender,
  useTrackPageStay,
} from 'react-track-hooks'

export function TripDetails({ tripId }: { tripId: string }) {
  const [saved, setSaved] = useState(false)
  useTrackFirstRender('page_view', { tripId })
  useTrackPageStay('page_stay', { tripId }, { stayKey: tripId })

  const ref = useTrackExposure<HTMLElement>({
    eventName: 'trip_exposure',
    params: { tripId },
    duration: 1000,
    scope: 'page',
    exposureKey: tripId,
  })
  const favorite = useTrackClick('favorite_click', { tripId })

  return (
    <article ref={ref}>
      <h2>行程 {tripId}</h2>
      <button aria-pressed={saved} onClick={event => {
        favorite(event, { saved: !saved })
        setSaved(!saved)
      }}>
        {saved ? '取消收藏' : '收藏行程'}
      </button>
    </article>
  )
}
```

### 验证事件

在浏览器的网络面板查看发往 `trackUrl` 的请求。下面列出快速开始代码的预期结果。运行官方示例时请看页面内的事件列表，其中 React 演示包含全部四类事件，Next.js 演示仅展示首次渲染、曝光和点击。

| 操作 | 预期事件 |
| --- | --- |
| 打开页面 | 行程组件首次挂载时记录一次 `page_view` |
| 保持卡片在前台至少 50% 可见，连续满 1 秒 | 记录 `trip_exposure`，同一次页面访问内同一行程只记一次 |
| 点击收藏，再取消收藏 | 两次 `favorite_click` 的 `saved` 分别为 `true` 和 `false` |
| 页面打开超过 2 秒后再操作，随后切到后台 | `page_stay` 的 `stayTime` 记录从片段开始到末次操作的毫秒数 |

**跨路由复用实例时**，应用需要在进入新页面、绑定新组件前调用 `tracker.beginPage(newPageViewId)`。每次访问使用新的非空 ID，包括再次打开同一个 URL。需要重新记录首次渲染事件时，用访问 ID 作为页面组件的 `key` 让它重新挂载。参见 [React 示例中的切页处理](examples/react/session.ts)。

## API 文档

### 独立 Core

`react-track-hooks/core` 可以在没有 React 和 DOM 的环境里运行。调用方提供传输，按需注入时钟、页面上下文、ID 生成函数和失败存储。

```ts
import { createTracker } from 'react-track-hooks/core'

const tracker = createTracker(
  {
    trackUrl: '/api/track',
    batchTrackUrl: '/api/track/batch',
    batchConfig: { batchSize: 10, maxWait: 5000, maxBytes: 60000 },
  },
  {
    context: () => ({ pageViewId: 'visit-42' }),
    async transport({ destination, body }) {
      const response = await fetch(destination, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      if (!response.ok) return 'retry'
    },
  },
)

const result = tracker.track('trial_success', { requestId: 'req-2' })
if (result.accepted) await tracker.flush()
```

- `track` 同步返回本地接收结果。配置批量地址后默认分批投递，可用第三个参数 `{ immediate: true }` 单发，或用 `{ destination: '/other' }` 指定本条目标。事件参数需能序列化为 JSON。默认同时接收最多 1,000 条待发及在途事件。
- `flush()` 尝试发送当前队列并等待在途请求。传输无返回值代表整次请求已确认，返回 `'retry'` 或抛出异常将进入失败队列，返回 `'rejected'` 表示永久拒收。可通过 `onDiagnostic` 观察拒收、耗尽、存储降级和淘汰。
- 接收端支持逐条回执时，可让自定义 `transport` 返回 `{ confirmed: ['A'], rejected: ['B'] }`。数组填写事件 ID，未列出的事件继续补报。示例见[故障注入测试](src/__tests__/receiver.test.ts)。
- 独立实例默认在内存中保留最多 100 条失败事件，由调用方在合适时机调用 `retry()`。传入 `storage` 时为每个实例提供独立的存储空间。接口见 [Core 类型](src/core/types.ts)。
- `setEnabled(false)` 暂停接收、发送和补报，已发出的请求可能完成。重新启用后可以刷新原队列。应用结束前需要发送待发事件时先调用 `flush()`，再调用 `destroy()` 清理实例。
- `eventId` 由 Core 在接收时产生，传输可从 `events` 读取。单发请求和批量 `tracks` 中的每条事件都带有这个 ID。首发、重试和从持久化恢复后补报使用同一值。它是 SDK 保留字段，业务标识请用 `id` 或 `requestId`。

### React 实例接入

在客户端入口创建一个稳定实例，交给 `TrackerProvider`。同一子树的点击、曝光、停留、首次渲染和自定义 Hook 使用最近的 Provider。外层应用管理实例的生命周期，单个组件只解绑自己的订阅。

```tsx
import { createRoot } from 'react-dom/client'
import { createBrowserTracker } from 'react-track-hooks/browser'
import { TrackerProvider, useTracker, useTrackClick, useTrackExposure, useTrackPageStay } from 'react-track-hooks'

function Card({ id, position }: { id: string, position: number }) {
  const tracker = useTracker()
  const ref = useTrackExposure<HTMLButtonElement>({
    eventName: 'card_exposure', params: { cardId: id, position },
    threshold: 0.5, duration: 1000, scope: 'page', exposureKey: 'recommend/' + id,
  })
  const click = useTrackClick('trial_click', { cardId: id, position })
  return <button ref={ref} onClick={async event => {
    click(event)
    const response = await fetch('/api/trial', { method: 'POST' })
    if (response.ok) {
      const { requestId } = await response.json()
      tracker.track('trial_success', { requestId })
    }
  }}>立即试用</button>
}

function Page() {
  useTrackPageStay('page_stay')
  return <Card id="42" position={1} />
}

// 仅放在浏览器启动入口。SSR 应在客户端创建实例。
const tracker = createBrowserTracker({ trackUrl: '/api/track', batchTrackUrl: '/api/track/batch' })
const root = createRoot(document.getElementById('root')!)
root.render(<TrackerProvider tracker={tracker}><Page /></TrackerProvider>)
```

- `useTracker()` 和对象式 `useTrackExposure(options)` 要求上层提供 `TrackerProvider`。遗漏时会明确报错。
- 对象式曝光返回回调 ref，直接传给元素。更新 `params` 不重置计时，替换节点、业务键或观察规则会重新绑定。
- 业务成功需要按业务请求 ID 去重，完整例子见[试点回调](pilot/Pilot.tsx)。切换页面时先调用 `tracker.beginPage(newPageViewId)` 再渲染新页面。若页面不卸载，需让绑定组件随访问变化重新渲染。
- 主动结束时依次执行 `root.unmount()`、`await tracker.flush()` 和 `await tracker.destroy()`。Provider 卸载不会销毁外部实例。
- 在仓库根目录运行 `npm run pilot`，选择“React 迁移与回退”。四个事件开关可独立切换，也可一键切回本地固定的 1.0.8。当前卡片保持原归属，下一张新卡使用选择的曝光路径。

### 独立 Browser

`react-track-hooks/browser` 可在没有 React 的页面使用。模块支持 SSR 导入，在浏览器中创建实例。以下示例在前台连续可见满 1 秒后记录一次曝光，点击和试用成功由各自的回调触发。

```ts
import { createBrowserTracker } from 'react-track-hooks/browser'

const tracker = createBrowserTracker({
  trackUrl: '/api/track',
  batchTrackUrl: '/api/track/batch',
  namespace: 'trial-page',
})

function mount(card: HTMLElement, button: HTMLButtonElement, cardId: string) {
  const stopExposure = tracker.exposure.observe(card, {
    eventName: 'card_exposure', params: { cardId },
    threshold: 0.5, duration: 1000, scope: 'page', exposureKey: 'recommend/' + cardId,
  })
  const stopStay = tracker.stay.observe({ eventName: 'page_stay' })
  const click = (event: MouseEvent) => tracker.click.capture(event, {
    eventName: 'trial_click', params: { buttonId: 'trial' },
  })
  button.addEventListener('click', click)
  return () => {
    button.removeEventListener('click', click)
    stopExposure()
    stopStay()
  }
}

// 业务层确认成功、按请求 ID 去重后调用
function onTrialSuccess(requestId: string) {
  tracker.track('trial_success', { requestId })
}
```

- 可见比例 `threshold` 默认 0.5，连续时长 `duration` 默认 0 ms。低于阈值、页面隐藏、解绑或禁用会取消未完成的计时。复用节点前先解绑旧卡片，再绑定新的业务键。普通参数可传 `params: () => ({ position })`，事件成立时读取最新值。
- `scope` 默认 `element`，一次绑定只报一次。选 `none` 时每段连续可见报一次。选 `page` 或 `session` 时必须提供 `exposureKey`，按事件名与业务键去重。仅在 Core 接收后登记。用 `resetSession()` 清除会话标记后重新绑定。
- SPA 在路由切换后、新页面绑定前调用 `tracker.beginPage(newPageViewId)`。每次访问传入新的非空 ID，旧停留先按原页面结算，旧观察自动解绑。自行注册的点击监听仍由业务清理。
- 默认使用实例内存。为实例指定稳定且独占的 `namespace` 后，失败记录使用 `localStorage`，会话曝光使用 `sessionStorage`。存储不可写时退回内存。恢复前台、联网及前台每 30 秒检查到期补报。
- 页面隐藏时先结算停留，再尝试刷新队列。主动结束时先调用 `mount` 返回的清理函数，再 `await tracker.flush()` 和 `await tracker.destroy()`。禁用和销毁会丢弃尚未结算的活跃片段。更多选项见 [Browser 类型](src/browser/types.ts)。

### CMS 和原生 HTML

在页面挂载后启用独立入口，无需安装 React。下面的按钮每次点击都记录一次，前台可见至少 50% 且连续满 1 秒时，同一次页面访问只记录一次曝光。

```html
<section id="cms">
  <button data-track-click="trial_click" data-track-exposure="trial_exposure"
          data-track-key="hero/trial" data-track-scope="page" data-track-duration="1000"
          data-track-id="trial" data-track-position="hero">
    <span>立即试用</span>
  </button>
</section>
```

```ts
import { createBrowserTracker } from 'react-track-hooks/browser'
import { enableDeclarativeTracking } from 'react-track-hooks/browser/declarative'

const root = document.querySelector('#cms')
if (!root) throw new Error('找不到 CMS 容器')
const tracker = createBrowserTracker({ trackUrl: '/api/track' })
const dispose = enableDeclarativeTracking(tracker, {
  root,
  click: true,
  exposure: true,
  allowedEvents: ['trial_click', 'trial_exposure'],
})
// 替换容器或卸载页面前调用 dispose()。共享实例由创建者管理。
```

- 仅启用 `click` 时只安装一个冒泡监听器。开启 `exposure` 后自动处理内容增删。虚拟列表复用节点要更新 `data-track-key`，单改 `id` 或 `position` 只更新字符串参数。
- 可用 `allowedEvents` 限制事件名，用 `onWarning` 接收校验提示。上报地址与总开关由应用控制。一个业务动作只交给一个入口采集，开通成功由业务回调确认。
- `dispose()` 释放此范围的监听与计时，可重复调用。切换页面时依次释放旧绑定、调用 `tracker.beginPage(newPageViewId)`、挂载新内容并重新启用。详见[属性与生命周期](docs/architecture.md#声明式埋点)。

### Hooks

#### useTracker()

返回最近的 `TrackerProvider` 注入的实例。可在事件回调中调用 `tracker.track(name, params)` 记录业务事件，调用 `tracker.flush()` 发送待发队列，或调用 `tracker.retry(true)` 跳过退避等待、立即尝试补报失败记录。

#### `useTrackExposure<T extends HTMLElement>(options)`

在 Provider 内调用，返回可直接传给元素的回调 ref。完整参数见 [ExposureOptions](src/browser/types.ts)，示例见[共用业务组件](#共用业务组件)。

| 参数 | 说明 |
| --- | --- |
| `eventName`、`params` | 必填事件名和可选业务参数。参数也可以是返回对象的函数 |
| `threshold`、`duration` | 可见比例下限和连续可见毫秒数，默认分别为 0.5 和 0 |
| `scope` | 默认 `element` 为本次绑定去重。`none` 每段连续可见报一次，`page` 和 `session` 分别按页面访问和会话去重 |
| `exposureKey` | `page` 和 `session` 必填。使用稳定的非空业务键，例如行程 ID |
| `root`、`rootMargin` | 指定观察容器和边距，默认使用视口和零边距 |
| `delivery` | 覆盖本条事件的投递方式，例如 `{ batch: false }` |

#### useTrackClick(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | (e?, extraParams?) => void | - | 点击事件处理函数，可追加动态参数 |

#### useTrackPageStay(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |

同一组件切换业务对象时，传入稳定的 `stayKey`，例如 `useTrackPageStay('page_stay', { tripId }, { stayKey: tripId })`。切换键、事件名、实例或上报地址时先用旧参数和旧地址结算，再开始新片段。仅更新位置等普通参数会保留计时，结算时使用最新已提交值。跨页面访问仍需调用 `tracker.beginPage(newPageViewId)`。

页面可见时开始记录活跃片段。可以在第三个参数里传入 `{ pageStayConfig: { timeout: 30_000, minDuration: 2_000 } }`。无操作超时、切到后台或组件卸载时结算，事件中的 `stayTime` 以毫秒为单位。详见[页面停留时长逻辑](#页面停留时长逻辑)。

#### useTrackFirstRender(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数（如组件名称、页面标识等固定参数） |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | void | - | 无返回值，Hook 内部自动触发埋点，无需手动调用 |

#### useTrackCustom(eventName, baseParams?, config?)

例如，在组件中调用 `const confirm = useTrackCustom('booking_confirm', { tripId })`，等预订接口确认成功后再执行 `confirm({ requestId })`。完整示例见 [React 行程组件](examples/react/App.tsx)。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | (extraParams?) => void | - | 手动触发埋点的函数 |

## 核心能力说明

以下行为适用于快速开始中创建的 `BrowserTracker`。全局默认实例的配置见[兼容说明](#兼容说明)。

### 批量上报机制

- 在 `createBrowserTracker` 中同时配置 `trackUrl` 和 `batchTrackUrl`，默认启用批量。按目标地址分别排队，达到 `batchSize`（默认 10 条）或最后一次入队后经过 `batchInterval`（默认 5000 ms）时尝试发送。
- 在 `batchConfig` 中可用 `maxWait` 限制首条事件的等待时间，用 `maxBytes` 限制单个批次的字节数。批量请求体为 `{ tracks: [...] }`。
- 点击、停留等 Hook 可在第三个参数中传 `{ enableBatch: false }` 单发。对象式曝光使用 `delivery: { batch: false }`。

### 页面隐藏时的发送策略

页面进入 `hidden` 或触发 `pagehide` 时，浏览器实例先结算停留，再尝试发送待发队列。默认 HTTP 请求带有 [`keepalive: true`](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#keepalive)。请求体大小、网络状态和页面销毁时机都会影响结果。页面关闭前未发送的内存队列和未完成的失败回调都可能导致事件丢失。

### 增强型失败重试机制

**接收端需要按事件去重。** 服务端写入成功但客户端没有收到回执时，同一条事件可能再次到达。为每个接收目标的 `eventId` 建立唯一约束，首次收到时原子写入，重复到达时也返回成功。批量请求逐条处理。自定义传输若重组请求体，请保留每条事件的 `eventId`。仅按业务 `id` 去重会误删同一对象的多次合法操作。

- 默认在实例内存中保留最多 100 条失败记录。要在刷新后继续补报，请为实例指定稳定且独占的 `namespace`，让 SDK 使用 `localStorage`。存储不可写时退回内存。
- 每次重试的最短等待时间为 `initialDelay × delayMultiplier ^ 当前重试次数`。默认最多重试 3 次，分别至少等待 1、2、4 秒。到期记录在下一轮检查时补报。
- 实例在前台创建、恢复前台、前台恢复联网时检查补报，处于前台时还会每 30 秒检查一次。可通过 `tracker.retry()` 手动检查，或用 `tracker.retry(true)` 跳过等待。
- 同一实例只运行一轮补报。单发事件逐条发往原地址，批量事件按原目标和批次限制分组。确认成功后移除对应记录，失败则更新重试时间和次数，达到上限后停止补报。

### 页面停留时长逻辑

页面可见时开始计时。鼠标按下或移动、按键、滚动与触摸开始都会更新最后活跃时间。页面隐藏、无操作超时或组件卸载时结算一次，恢复前台或重新操作时开始新片段。

`stayTime` 等于最后活跃时间减去片段开始时间。默认过滤短于 2 秒的片段，超过 1 小时按 1 小时计算。可在 `useTrackPageStay` 第三个参数的 `pageStayConfig` 中调整 `minDuration`、`maxDuration` 和无操作超时 `timeout`。

## 适配说明
- React 版本：支持 React 16.8+（Hooks 最低兼容版本）
- Next.js 版本：支持 Next.js 13+（App Router/Pages Router）
- 曝光采集依赖 `IntersectionObserver`，发送依赖 `fetch`。

## 常见问题

### 找不到 TrackerProvider 或 react-track-hooks/browser？

运行 `npm ls react-track-hooks` 确认项目安装的是 2.x。若仍为 1.x，请先阅读[兼容说明](#兼容说明)，再按[安装步骤](#安装)升级。

### Next.js 提示 createBrowserTracker requires a browser？

将创建实例的调用放入客户端组件的 `useEffect`。即使有 `'use client'`，模块顶层和组件渲染阶段仍可能在服务端运行。参考 [Next.js 快速开始](#nextjs-app-router)。

### 曝光埋点不触发？

检查组件上方是否有 Provider，实例是否启用，回调 ref 是否绑定到了有面积的 DOM 节点。页面要处于前台，实际可见比例和连续时长都要达标。使用 `page` 或 `session` 时，确认该事件名和 `exposureKey` 在当前范围内还没有上报过。

### 为什么事件没有批量发送？

快速开始只设置了单发地址。需要批量时请配置 `batchTrackUrl`，检查实例和事件的批量开关，并等待条数或时间达到[发送条件](#批量上报机制)。可以调用 `tracker.flush()` 立即尝试发送待发队列。

### 埋点上报失败后为何没有立即重试？

浏览器实例自动检查到期记录。请核对前台状态、退避时间、重试次数和实例是否仍然启用。跨刷新补报还要检查 `namespace` 和本地存储。详见[失败重试机制](#增强型失败重试机制)。

### 批量请求如何判断成功？

默认 HTTP 传输将 2xx 响应视为整批成功，非 2xx 响应或网络异常进入重试流程。接收端按事件返回结果时，可使用[自定义传输和逐条回执](#独立-core)。

### 页面停留时长为什么比打开页面的时间短？

SDK 按[有效活跃片段](#页面停留时长逻辑)统计，最后一次操作后的空闲时间不计入时长。默认连续 30 分钟无操作会结算。切到后台时也会结算，关闭或刷新页面时的投递限制见[页面隐藏时的发送策略](#页面隐藏时的发送策略)。

## 兼容说明

1.x 使用全局配置。**2.x 已移除 `useTrackInit`，请在升级时改用 `TrackerProvider`。** 旧签名和手动全局配置仍可使用。两个入口各自管理配置、队列和补报，同一项操作只绑定一次。迁移前请查看[升级与回退指南](docs/upgrade.md)。

| 用途 | 全局默认实例 | 新版 Provider 实例 |
| --- | --- | --- |
| 初始化 | 渲染前调用 `setTrackGlobalConfig(config)` | `createBrowserTracker(config)` + `TrackerProvider` |
| 曝光 | `useTrackExposure(name, params, config)` 返回对象 ref | `useTrackExposure(options)` 返回回调 ref |
| 手动补报 | `retryFailedTracks(true)` | 在子组件调用 `useTracker()`，再执行 `tracker.retry(true)` |
| 释放资源 | 手动清理批量监听，卸载重试监听组件 | 创建者负责刷新队列和销毁实例 |

### 安装旧版

选择项目使用的包管理器执行其中一条命令。

```sh
npm install react-track-hooks@1.0.10
yarn add react-track-hooks@1.0.10
pnpm add react-track-hooks@1.0.10
```

### 迁移到 Provider

移除旧的初始化组件，在浏览器入口创建一次实例。下面沿用旧项目的批量地址和采集规则。Next.js 请按[客户端组件示例](#nextjs-app-router)在实例就绪后挂载业务组件。

```tsx
import { createRoot } from 'react-dom/client'
import { TrackerProvider } from 'react-track-hooks'
import { createBrowserTracker } from 'react-track-hooks/browser'
import { App } from './App'

const tracker = createBrowserTracker({
  trackUrl: '/api/track',
  batchTrackUrl: '/api/track/batch',
  batchConfig: { batchSize: 10, batchInterval: 5000 },
  exposureConfig: { exposureOnce: true, exposureThreshold: 0.9 },
  pageStayConfig: { timeout: 30_000, minDuration: 5_000 },
})

createRoot(document.getElementById('root')!).render(
  <TrackerProvider tracker={tracker}><App /></TrackerProvider>,
)
```

子组件首次挂载就使用实例的地址、90% 曝光阈值和 5 秒最短停留时长。两种曝光签名都能使用这些默认值，单个 Hook 的显式配置优先。对象式曝光显式传入的 `scope` 优先于 `exposureOnce`。实例自动管理批量发送、显隐和补报监听。需要跨刷新补报时请配置独占的 `namespace`。

暂时保留全局默认实例的项目，应在浏览器入口、首次渲染之前同步调用 `setTrackGlobalConfig(config)`，避免在组件的 effect 中延迟配置。Provider 外的旧签名、手动批量监听和 `retryFailedTracks` 只使用全局默认实例。Provider 内的业务 Hook 使用最近的实例。

### 字符串式曝光

```tsx
// LegacyCard.tsx
'use client'

import { useTrackExposure } from 'react-track-hooks'

export function LegacyCard({ tripId }: { tripId: string }) {
  const ref = useTrackExposure<HTMLDivElement>(
    'trip_exposure',
    { tripId },
    { exposureThreshold: 0.5, exposureOnce: true },
  )
  return <div ref={ref}>行程 {tripId}</div>
}
```

#### `useTrackExposure<T extends HTMLElement>(eventName, baseParams?, config?)`
返回绑定到目标元素的对象 ref，可读取 `ref.current`。2.x 修正了 1.0.8 在低比例时提前上报的问题。元素须有面积、处于前台且实际可见比例达到阈值。2.x 还为旧签名增加了 `exposureDuration`（默认 0 ms）和 `exposureKey`。业务键变化会清空旧计时和首次上报标记，单纯更新业务参数不会重置计时。

`exposureOnce` 默认为 `true`，去重限于本次 Hook 绑定。设为 `false` 且等待为 0 时沿用旧版的重复回调行为，等待大于 0 时每段连续可见最多报一次。跨组件重挂去重可在 Provider 内使用对象式曝光并设置 `scope: 'page'` 和稳定的 `exposureKey`。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数，会和曝光自动采集参数合并上报 |
| config | TrackConfig | 否 | 曝光选项和上报开关 |
| 泛型 T | T extends HTMLElement | 否 | 可选，指定 ref 绑定的 DOM 元素类型（默认 `HTMLElement`） |
| 返回值 | `React.RefObject<T>` | - | 需绑定到目标元素的 ref，类型与泛型 T 一致 |

### 默认实例的监听与补报

2.x 的默认实例在页面隐藏时会尝试单发最后一段有效停留。批量队列的显隐监听由 `InitBatchTracker` 注册，卸载时通过 `DestroyBatchTracker` 移除。

`useTrackRetryListener` 在挂载 3 秒后、恢复前台或前台恢复联网时检查补报，每 30 秒还会预约一次空闲检查。不支持 `requestIdleCallback` 时使用定时器。多个订阅共用监听，最后一个订阅卸载时释放资源。

#### `retryFailedTracks(force?: boolean): Promise<void>`
从 `react-track-hooks` 导入 `retryFailedTracks`。默认实例通常由 `useTrackRetryListener` 自动检查到期记录。需要立即补报时，可在按钮回调中执行 `await retryFailedTracks(true)`。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| force | boolean | false | 是否强制立即重试（忽略指数退避时间） |
| 返回值 | `Promise<void>` | - | 重试流程完成的 Promise |

### 全局配置

以下为 2.x 兼容入口的配置和默认值。新版实例可用的选项见 [BrowserTrackerConfig](src/browser/types.ts) 和 [TrackerConfig](src/core/types.ts)。

#### setTrackGlobalConfig(config: TrackGlobalConfigInput)
| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| trackUrl | string | 否 | /api/track | 单条埋点上报接口地址 |
| batchTrackUrl | string | 否 | /api/track/batch | 批量埋点上报接口地址 |
| enable | boolean | 否 | true | 是否开启埋点 |
| enableBatch | boolean | 否 | true | 是否开启批量上报 |
| retryConfig | RetryConfig | 否 | 见下方 | 重试配置 |
| batchConfig | BatchConfig | 否 | 见下方 | 批量上报配置 |
| exposureConfig | ExposureConfig | 否 | 见下方 | 曝光配置 |
| pageStayConfig | PageStayConfig | 否 | 见下方 | 页面停留时长配置 |

#### RetryConfig 类型
| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| maxRetryTimes | number | 3 | 最大重试次数（超过则清理埋点） |
| initialDelay | number | 1000 | 初始重试延迟（ms） |
| delayMultiplier | number | 2 | 延迟倍数（指数退避算法） |

#### BatchConfig 类型
| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| batchSize | number | 10 | 同一批量目标的发送条数上限 |
| batchInterval | number | 5000 | 最后一条事件入队后的等待时间（ms），每次入队重新计时 |
| maxWait | number | 不启用 | 从首条事件入队起算的最长等待时间（ms） |
| maxBytes | number | 不启用 | 完整批量请求体的 UTF-8 字节上限，单条已超限时拒收 |

#### ExposureConfig 类型
| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| exposureOnce | boolean | true | 曝光埋点是否只触发一次 |
| exposureThreshold | number | 0.5 | 实际可见比例下限（0～1），同时作为观察阈值 |

#### PageStayConfig 类型
| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| timeout | number | 1800000 | 无操作超时时间（ms），超时后暂停计时 |
| minDuration | number | 2000 | 最小有效时长（ms），低于该值不上报 |
| maxDuration | number | 3600000 | 最大单页时长（ms），防止异常超长数据 |
| checkInterval | number | 1000 | 兼容旧配置。2.x 按无操作截止时间检查，已停用固定间隔轮询 |

### 兼容接口类型

[完整类型定义](src/types.ts)由包入口导出。配置和事件参数的用途如下。

| 类型 | 用途 |
| --- | --- |
| `TrackGlobalConfigInput` | 初始化或部分更新全局配置，支持只指定嵌套配置中的部分字段 |
| `TrackGlobalConfig` | 描述合并后的全局配置，可用 `getTrackGlobalConfig()` 查看 |
| `TrackConfig` | 传给单个 Hook 的配置。支持 `enable`、`enableBatch`、`trackUrl` 等选项。批量阈值、等待时间和补报策略由全局配置决定 |
| `TrackParams` | 包含 `eventName`、`type` 和业务参数的事件。`type` 取自 `TrackType` |
| `FailedTrackParams` | 失败事件，包含 `retryTime` 和可选的 `retryCount` |

2.x 在接收事件时保存上报地址、协议、页面和时间。全局 `enable: false` 会暂停接收和所有新请求，单个 Hook 无法绕过。旧版缓存没有保存原目标，恢复这些记录仍使用当前全局配置，升级前请核对目标。

## 许可证
MIT © [liujingmin](https://github.com/PassingTraveller111)
