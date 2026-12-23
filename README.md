# react-track-hooks

[![npm version](https://img.shields.io/npm/v/react-track-hooks.svg)](https://www.npmjs.com/package/react-track-hooks)
[![license](https://img.shields.io/npm/l/react-track-hooks.svg)](https://github.com/PassingTraveller111/react-track-hooks/blob/main/LICENSE)

一个轻量、易用的 React 埋点 Hooks 库，支持点击埋点、曝光埋点、页面停留时长埋点、组件首次渲染埋点、自定义埋点，内置**智能批量上报**和**增强型失败重试**机制，适配 React/Next.js 项目。

## 项目架构

当前版本的接入方式见[快速开始](#快速开始)，源码入口和调用链见[源码导读](src/README.md)。

[下一版分层架构设计](docs/architecture.md)将职责分为三层。**工作区版本尚未发布。** 独立 Core、Browser、React Provider、两种曝光签名和可选 HTML 入口均已实现。详见[前两期回放](docs/acceptance.md)、[第 3 期 React 验收与对比](docs/react-migration.md)和[第 4 期声明式验收](docs/declarative.md)。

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
- 🔄 失败重试：通过 localStorage 缓存和指数退避，降低临时网络故障造成的丢失风险
- 🎯 曝光观察：支持设置观察阈值和单次触发选项
- ⏱ 页面停留时长：结合用户操作、无操作超时和页面显隐，统计活跃片段
- ⚡ 轻量无依赖：体积小，不引入额外冗余依赖
- 📝 完整 TypeScript 类型：提供完善的类型声明，开发更友好
- 🌐 框架适配：支持 React 16.8+、Next.js（App Router/Pages Router）

## 安装
```bash
# npm
npm install react-track-hooks --save

# yarn
yarn add react-track-hooks

# pnpm
pnpm add react-track-hooks
```

## 快速开始

### 1. 全局配置（项目入口）
在 React/Next.js 项目的入口文件（如 `App.tsx`/`layout.tsx`）中配置全局参数：

#### React 项目

```tsx
import { useEffect } from "react";
import { setTrackGlobalConfig, useTrackRetryListener, InitBatchTracker, DestroyBatchTracker } from 'react-track-hooks';

const trackConfig = {
   trackUrl: '/api/track',
   batchTrackUrl: '/api/track/batch',
   enable: true,
   enableBatch: true,
   retryConfig: {
      maxRetryTimes: 3,
      initialDelay: 1000,
      delayMultiplier: 2
   },
   batchConfig: {
      batchSize: 10,
      batchInterval: 5000,
   },
   exposureConfig: {
      exposureOnce: true,
      exposureThreshold: 0.5,
   },
   pageStayConfig: {
      timeout: 30 * 1000, // 用户不活跃时间
      minDuration: 2 * 1000, // 最短有效时间
      maxDuration: 2 * 60 * 1000, // 最长活跃时间
      checkInterval: 1000, // 检查用户是否活跃计时器
   }
};

function App() {
   // 启用失败埋点自动重试监听（全局只执行一次）
   useTrackRetryListener();

   useEffect(() => {
      // 全局埋点配置（只执行一次）
      setTrackGlobalConfig(trackConfig);
      // 启用批量上报定时器以及页面卸载/关闭监听
      InitBatchTracker(trackConfig);
      return () => {
         DestroyBatchTracker()
      }
   }, []);
   return <>{/* 你的应用内容 */}</>;
}
```

#### Next.js App Router
```tsx
// app/components/TrackProvider.tsx (客户端组件)
'use client';
import { useEffect } from "react";
import { setTrackGlobalConfig, useTrackRetryListener, InitBatchTracker, DestroyBatchTracker } from 'react-track-hooks';

const trackConfig = {
   trackUrl: '/api/track',
   batchTrackUrl: '/api/track/batch',
   enable: true,
   enableBatch: true,
   retryConfig: {
      maxRetryTimes: 3,
      initialDelay: 1000,
      delayMultiplier: 2
   },
   batchConfig: {
      batchSize: 10,
      batchInterval: 5000,
   },
   exposureConfig: {
      exposureOnce: true,
      exposureThreshold: 0.5,
   },
   pageStayConfig: {
      timeout: 30 * 1000, // 用户不活跃时间
      minDuration: 2 * 1000, // 最短有效时间
      maxDuration: 2 * 60 * 1000, // 最长活跃时间
      checkInterval: 1000, // 检查用户是否活跃计时器
   }
};

export const TrackProvider = () => {
   // 启用失败埋点自动重试监听（全局只执行一次）
   useTrackRetryListener();

   useEffect(() => {
      // 全局埋点配置（只执行一次）
      setTrackGlobalConfig(trackConfig);
      // 启用批量上报定时器以及页面卸载/关闭监听
      InitBatchTracker(trackConfig);
      return () => {
         DestroyBatchTracker()
      }
   }, []);
    return null;
};

// app/layout.tsx (根布局)
import type { ReactNode } from 'react';
import { TrackProvider } from './components/TrackProvider';

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html>
        <body>
        <TrackProvider />
        {children}
        </body>
        </html>
    );
}
```

#### 简化初始化

在客户端入口选择一种初始化方式即可。建议将固定配置放在组件外，减少重复合并。传入新对象时会更新配置，批量开关不变就会保留原有监听。

```tsx
'use client'
import { useTrackInit } from 'react-track-hooks'

const trackConfig = {
  trackUrl: '/api/track',
  batchTrackUrl: '/api/track/batch',
  enableBatch: true,
  retryConfig: { maxRetryTimes: 3, initialDelay: 1000, delayMultiplier: 2 },
  batchConfig: { batchSize: 10, batchInterval: 5000 },
  pageStayConfig: { timeout: 30_000, minDuration: 2_000 },
}

export function TrackProvider() {
  useTrackInit(trackConfig)
  return null
}
```

### 2. 业务组件中使用埋点 Hooks

#### 点击埋点
```tsx
import { useTrackClick } from 'react-track-hooks';

function ButtonComponent() {
    // 初始化点击埋点
    const handleClick = useTrackClick(
        'button_click', // 埋点事件名
        { button_type: 'primary', page: 'home' }, // 基础参数
        { 
            enable: true,
            enableBatch: false // 单个埋点关闭批量上报（覆盖全局配置）
        }
    );

    return (
        // 点击时可追加动态参数
        <button onClick={(e) => handleClick(e, { click_pos: 'top' })}>
            测试点击埋点
        </button>
    );
}
```

#### 曝光埋点
```tsx
import { useTrackExposure } from 'react-track-hooks';

function CardComponent() {
    // 初始化曝光埋点（返回 ref 绑定到目标元素）
    const exposureRef = useTrackExposure<HTMLDivElement>(
        'card_exposure', // 埋点事件名
        { card_id: '123456', card_type: 'product' }, // 基础参数
        {
            exposureThreshold: 0.5, // 至少一半面积可见
            exposureDuration: 1000, // 工作区新增，前台连续可见 1 秒
            exposureKey: 'product/123456', // 工作区新增，复用节点时随商品切换
            exposureOnce: true, // 仅触发一次曝光
        }
    );

    return (
        <div ref={exposureRef} style={{ width: '300px', height: '200px' }}>
            这是一个曝光埋点卡片
        </div>
    );
}
```

#### 页面停留时长埋点
```tsx
import { useTrackPageStay } from 'react-track-hooks';

function HomePage() {
    // 初始化页面停留埋点（组件挂载时自动监听）
    useTrackPageStay(
        'page_stay', // 埋点事件名
        { page_path: '/home', platform: 'web' }, // 基础参数
    );

    return <div>首页内容</div>;
}
```

#### 组件首次渲染埋点
```tsx
import { useTrackFirstRender } from 'react-track-hooks';

const MyComponent = () => {
   // 组件首次渲染时触发埋点
   useTrackFirstRender(
           'my_component_first_render', // 事件名
           { componentName: 'MyComponent' }, // 自定义参数
           { enableBatch: false } // 配置（比如关闭批量，立即上报）
   );

   return <div>我的组件</div>;
};
```

#### 自定义埋点
```tsx
import { useTrackCustom } from 'react-track-hooks';

function FormComponent() {
    // 初始化自定义埋点
    const triggerCustomTrack = useTrackCustom(
        'form_submit', // 埋点事件名
        { form_id: 'login_form' }, // 基础参数
    );

    const handleSubmit = () => {
        // 手动触发自定义埋点，可追加动态参数
        triggerCustomTrack({ submit_time: Date.now(), status: 'success' });
    };

    return <button onClick={handleSubmit}>提交表单</button>;
}
```

### 3. 手动重试失败埋点
```tsx
import { retryFailedTracks } from 'react-track-hooks';

function RetryButton() {
    const handleRetry = async () => {
        // 手动触发失败埋点重试（force: true 强制立即重试，忽略指数退避时间）
        await retryFailedTracks(true);
        alert('失败埋点重试流程已执行！');
    };

    return <button onClick={handleRetry}>重试失败埋点</button>;
}
```

## API 文档

### 独立 Core（工作区版本）

`react-track-hooks/core` 可以在没有 React 和 DOM 的环境里运行。调用方提供传输，按需注入时钟、页面上下文、ID 生成函数和失败存储。旧 Hooks 仍使用浏览器默认实例。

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
- `eventId` 由 Core 在接收时产生，传输可从 `events` 读取。默认请求体沿用旧协议，未自动加入新幂等字段。写入后丢回执可能造成重复，需与接收端约定按 ID 去重。

### React 实例接入（工作区版本）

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

- `useTracker()` 和对象式 `useTrackExposure(options)` 要求上层提供 `TrackerProvider`。遗漏时会明确报错。旧签名可以继续在 Provider 外使用默认实例，全局配置和手动补报只影响默认实例。
- 对象式曝光返回回调 ref，直接传给元素。更新 `params` 不重置计时，替换节点、业务键或观察规则会重新绑定。旧签名仍返回能读取 `ref.current` 的对象。
- 业务成功需要按业务请求 ID 去重，完整例子见[试点回调](pilot/Pilot.tsx)。切换页面时先调用 `tracker.beginPage(newPageViewId)` 再渲染新页面。若页面不卸载，需让绑定组件随访问变化重新渲染。
- 主动结束时依次执行 `root.unmount()`、`await tracker.flush()` 和 `await tracker.destroy()`。Provider 卸载不会销毁外部实例。
- 在仓库根目录运行 `npm run pilot`，选择“React 迁移与回退”。四个事件开关可独立切换，也可一键切回本地固定的 1.0.8。当前卡片保持原归属，下一张新卡使用选择的曝光路径。

### 独立 Browser（工作区版本）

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

### CMS 和原生 HTML（工作区版本）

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

### 全局配置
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
| checkInterval | number | 1000 | 兼容旧配置。工作区版本按无操作截止时间检查，已停用固定间隔轮询 |

### Hooks
#### useTrackInit(config: TrackGlobalConfigInput)
- 作用：一站式初始化埋点系统，整合 `setTrackGlobalConfig` + 批量上报初始化 + `useTrackRetryListener`，简化全局配置流程
- 特性：
   1. 在应用入口挂载一次，建议传入引用稳定的配置对象
   2. 自动根据 `enableBatch` 初始化/销毁批量上报调度器
   3. 内部自动调用 `useTrackRetryListener` 启用失败重试监听
- 适用场景：替代手动调用 `setTrackGlobalConfig` + `useTrackRetryListener`，简化入口配置代码

  | 参数 | 类型 | 必填 | 说明 |
  |------|------|------|------|
  | config | TrackGlobalConfigInput | 是 | 全局埋点配置（同 `setTrackGlobalConfig` 参数） |
  | 返回值 | void | - | 无返回值 |

#### useTrackRetryListener()
- 作用：全局监听页面状态（初始化/切回标签页/浏览器空闲），自动触发失败埋点重试
- 特性：内置防并发机制，避免重复执行重试流程
- 注意：全局只需调用一次，建议放在项目入口；使用 `useTrackInit` 时无需手动调用

#### useTrackClick(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | (e?, extraParams?) => void | - | 点击事件处理函数，可追加动态参数 |

#### `useTrackExposure<T extends HTMLElement>(eventName, baseParams?, config?)`
返回绑定到目标元素的对象 ref。工作区版本修正了 1.0.8 在低比例时提前上报的问题。元素须有面积、处于前台且实际可见比例达到阈值。单个 Hook 可设置 `exposureDuration`（默认 0 ms）和 `exposureKey`。业务键变化会清空旧计时和首次上报标记，单纯更新业务参数不会重置计时。

`exposureOnce` 默认为 `true`，去重限于本次 Hook 绑定。设为 `false` 且等待为 0 时沿用旧版的重复回调行为，等待大于 0 时每段连续可见最多报一次。跨组件重挂去重可在 Provider 内使用对象式曝光并设置 `scope: 'page'` 和稳定的 `exposureKey`。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数，会和曝光自动采集参数合并上报 |
| config | TrackConfig | 否 | 曝光选项和上报开关 |
| 泛型 T | T extends HTMLElement | 否 | 可选，指定 ref 绑定的 DOM 元素类型（默认 `HTMLElement`） |
| 返回值 | `React.RefObject<T>` | - | 需绑定到目标元素的 ref，类型与泛型 T 一致 |

#### useTrackPageStay(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |

- 自动监听：页面显隐、用户操作（鼠标/键盘/滚动/触摸）、无操作超时、组件卸载、页面关闭
- 核心逻辑：
   1. 页面可见时记录用户操作，无操作超时或切后台时暂停计时
   2. 重新活跃时开始新的计时片段，按片段分别上报
   3. 有效时长 = 最后活跃时间 - 计时开始时间（自动截断最大时长，过滤最小时长）
- 上报时机：
   1. 无操作超时 → 暂停计时并走默认上报逻辑（支持批量）
   2. 组件卸载 → 暂停计时并走默认上报逻辑（支持批量）
   3. 页面隐藏 → 暂停计时并绕过批量队列，尝试直接单发
- 上报自动携带字段：`stayTime: 有效时长(ms)`

#### useTrackFirstRender(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数（如组件名称、页面标识等固定参数） |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | void | - | 无返回值，Hook 内部自动触发埋点，无需手动调用 |

#### useTrackCustom(eventName, baseParams?, config?)
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| eventName | string | 是 | 埋点事件名 |
| baseParams | `Record<string, any>` | 否 | 基础业务参数 |
| config | TrackConfig | 否 | 可设置该事件的开关、单发地址和批量开关 |
| 返回值 | (extraParams?) => void | - | 手动触发埋点的函数 |

### 工具函数
#### `retryFailedTracks(force?: boolean): Promise<void>`
增强型失败埋点重试函数，支持批量/单条自适应重试，内置指数退避算法和防并发机制。

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| force | boolean | false | 是否强制立即重试（忽略指数退避时间） |
| 返回值 | `Promise<void>` | - | 重试流程完成的 Promise |

### 通用类型

[完整类型定义](src/types.ts)由包入口导出。配置和事件参数的用途如下。

| 类型 | 用途 |
| --- | --- |
| `TrackGlobalConfigInput` | 初始化或部分更新全局配置，支持只指定嵌套配置中的部分字段 |
| `TrackGlobalConfig` | 描述合并后的全局配置，可用 `getTrackGlobalConfig()` 查看 |
| `TrackConfig` | 传给单个 Hook 的配置。支持 `enable`、`enableBatch`、`trackUrl` 等选项。批量阈值、等待时间和补报策略由全局配置决定 |
| `TrackParams` | 包含 `eventName`、`type` 和业务参数的事件。`type` 取自 `TrackType` |
| `FailedTrackParams` | 失败事件，包含 `retryTime` 和可选的 `retryCount` |

工作区版本在接收事件时保存上报地址、协议、页面和时间。全局 `enable: false` 会暂停接收和所有新请求，单个 Hook 无法绕过。旧版缓存没有保存原目标，恢复这些记录仍使用当前全局配置，升级前请核对目标。

## 核心能力说明
### 批量上报机制
1. 各实例按目标地址分别排队，达到 `batchSize`、末次入队后经过 `batchInterval` 或页面隐藏时尝试发送。页面隐藏监听仍需初始化。
2. 可配置 `maxWait` 限制首条事件的等待时间，`maxBytes` 限制单个批次的字节数。批量请求沿用 `{ tracks: [...] }`。
3. 单个 Hook 可以设置 `enableBatch: false` 走单发。单发和批量失败均按内部事件 ID 维护，默认保留最近 100 条失败记录。

### 页面隐藏时的发送策略

页面进入 `hidden` 或触发 `pagehide` 时，批量模块尝试立即发送队列，React 停留 Hook 走单发。请求带有 [`keepalive: true`](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#keepalive)。浏览器可能在页面卸载后继续发送，但请求体大小、网络状态和页面销毁时机都会影响结果。只有客户端仍能执行失败回调且本地存储可写时，才有机会缓存失败记录。

### 增强型失败重试机制
#### 核心流程
1. 首次上报失败时尝试将事件写入 `localStorage`，便于页面刷新后补报。
2. 每轮检查先清除重试次数已达到 `maxRetryTimes` 的记录。
3. 按指数退避计算每条记录的最短等待时间，到期后在下一次检查时尝试发送。
   ```
   重试延迟时间 = initialDelay * (delayMultiplier ^ 当前重试次数)
   ```
   例如：初始延迟 1s，倍数 2 → 第1次重试延迟 1s，第2次 2s，第3次 4s...
4. **自适应重试**：
   - 批量事件按原目标分组，按条数和字节限制分批补报
   - 单发事件逐条发往原地址，失败单条不影响其他
5. **状态更新**：
   - 重试成功：从失败队列移除对应埋点
   - 重试失败：自动更新 `retryCount` 和 `retryTime`，等待下次重试
6. **重试时机**：
   - 重试监听挂载 3 秒后检查一次
   - 切回前台或前台恢复联网时检查
   - 每 30 秒预约一次空闲检查，空闲回调的超时参数为 30 秒。不支持空闲回调的环境直接执行前台检查
   - 埋点上报成功后自动触发重试
   - 可通过 `retryFailedTracks` 手动触发

#### 防并发保护
- 同一实例只运行一轮补报，结束后释放标记。补报期间新失败的其他事件会保留。

### 页面停留时长逻辑
1. 监听鼠标按下和移动、键盘按下、滚动与触摸开始，按单调时钟更新最后活跃时间
2. **计时规则**：
   - 页面可见时自动开始计时，隐藏、超时和卸载共用一次结算，发送前清空起点
   - 用户无操作超时（`timeout`）暂停计时，并进行上报。重新操作时恢复计时
   - 有效时长 = 最后活跃时间 - 计时开始时间（仅统计真实活跃时段）
   - 自动过滤 < `minDuration` 的无效时长，截断 > `maxDuration` 的异常时长
3. **上报时机与策略**：
   - **无操作超时/组件卸载**：走默认上报逻辑（支持批量），保证常规场景下的性能
   - **页面隐藏**时使用 `enableBatch: false` 单发，避免最后一段停留时长继续等待批量定时器

### 初始化简化逻辑（useTrackInit）
1. 建议在应用入口挂载一次，配置更新与监听注册分开处理
2. 自动执行：
   - `setTrackGlobalConfig` 配置全局参数
   - `InitBatchTracker` 初始化批量上报调度器（仅当 `enableBatch: true` 时）
   - `useTrackRetryListener` 启用失败重试监听
3. 组件卸载时自动执行 `DestroyBatchTracker` 清理批量上报定时器

## 适配说明
- React 版本：支持 React 16.8+（Hooks 最低兼容版本）
- Next.js 版本：支持 Next.js 13+（App Router/Pages Router）
- 曝光采集依赖 `IntersectionObserver`，发送依赖 `fetch`。不支持 `requestIdleCallback` 时，重试检查使用定时器。

## 常见问题
### Q1: TS7016 类型声明找不到？
A: 确保安装的是最新版本，若仍报错，可在项目中添加类型声明文件：
```ts
// types/react-track-hooks.d.ts
declare module 'react-track-hooks';
```

### Q2: 曝光埋点不触发？
A: 检查：
1. ref 是否绑定到当前可见的 DOM 节点。
2. 观察器回调中的 `isIntersecting` 是否为真，元素是否有面积，前台可见比例与连续时长是否均达标。
3. 开启 `exposureOnce` 后，当前 Hook 实例是否已经上报过。
4. 全局和单个埋点的开关是否允许采集。

### Q3: 批量上报不生效？
A: 检查：
1. 全局/单个埋点的 `enableBatch` 是否为 `true`；
2. `batchTrackUrl` 是否配置正确；
3. 队列长度是否未达到 `batchSize` 且未到 `batchInterval` 时间。

### Q4: 埋点上报失败不重试？
A: 确保：
1. 已调用 `useTrackRetryListener()`（使用 `useTrackInit` 则自动调用）；
2. 重试次数未超过 `maxRetryTimes`；
3. localStorage 未被禁用（失败埋点依赖 localStorage 存储）；
4. 重试时间未到（可通过 `retryFailedTracks(true)` 强制重试验证）。

### Q5: 批量重试后部分埋点仍显示失败？
A: 默认 HTTP 适配器按整批状态判断结果。独立 Core 与 Browser 也支持自定义传输返回逐条回执。
- 接口返回 2xx → 所有埋点视为成功，从失败队列移除
- 接口返回非 2xx/网络错误 → 所有埋点视为失败，更新重试次数

### Q6: 页面停留时长不准？
A: 本 Hook 统计的是**有效活跃时长**：
- 用户无操作超时 → 暂停计时
- 页面切后台 → 进行上报
- 重新操作 → 恢复计时
  并非从打开到关闭的自然时间。

### Q7: 页面关闭/刷新时停留时长会丢失吗？
A: 有可能。页面隐藏时 Hook 会尝试单发最后一段有效时长，具体限制见[页面隐藏时的发送策略](#页面隐藏时的发送策略)。

### Q8: 如何控制多久无操作算“离开”？
A: 配置 `pageStayConfig.timeout`，默认 30 分钟。

### Q9: useTrackInit 和手动配置的区别？
A:
1. `useTrackInit` 是对 `setTrackGlobalConfig` + `InitBatchTracker` + `useTrackRetryListener` 的封装，简化初始化代码；
2. 手动配置需分别调用多个方法，`useTrackInit` 一键完成；
3. `useTrackInit` 卸载时清理批量监听。最后一个重试监听卸载时释放共享定时器和事件监听。

### Q10: 页面直接关闭/刷新，批量埋点会丢失吗？
A: 有可能。如果页面退出时还有未发送的内存队列，或者失败回调没有执行，事件仍可能丢失。详见[页面隐藏时的发送策略](#页面隐藏时的发送策略)。

## 许可证
MIT © [liujingmin](https://github.com/PassingTraveller111)
