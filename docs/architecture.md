# react-track-hooks 分层架构设计

> **尚未发布。** 本文以 1.0.8 为迁移起点。工作区已实现独立 [Core](../src/core/index.ts)、[Browser](../src/browser/index.ts) 和旧接口适配器。使用方式见 [README](../README.md#快速开始)，实测范围见[前两期验收](acceptance.md)、[React 迁移](react-migration.md)及[声明式模块验收](declarative.md)。

**接入层管理订阅，采集器判断事件是否成立，SDK 负责已接收事件的投递。** 假设卡片需要连续可见 1 秒才算曝光。显示了 600 毫秒就被移除，采集器应取消计时。如果曝光已经成立，即使用户立即跳到详情页，上报任务也应继续，且保留原页面信息。

## 三层职责

```mermaid
flowchart TD
    subgraph adapters["第三层 · 接入适配"]
        R["React Hooks"]
        D["声明式接入（可选）"]
    end
    UI["React 组件"] --> R
    HTML["HTML · data-track-*"] --> D
    R -->|"组件生命周期"| B["第二层 · 浏览器采集器"]
    D -->|"事件委托、DOM 订阅"| B
    DOM["原生 JS / 其他框架适配器"] --> B
    B -->|"点击、有效曝光、活跃片段"| C["第一层 · Core SDK"]
    R -->|"组件挂载、自定义事件"| C
    JS["业务函数 / 请求回调"] -->|"track"| C
    C --> Q["按目标分队列、分片、重试"]
    Q --> T["传输接口"]
    Q --> S["失败记录存储接口"]
```

| 层级 | 负责什么 | 生命周期 |
| --- | --- | --- |
| 第一层 · Core | 接收事件、生成 ID、固定上下文、调度、投递和补报 | 每个 tracker 实例独立拥有队列、配置和任务 |
| 第二层 · Browser | 提取点击信息、判断有效曝光、切分活跃时长、处理页面显隐 | 观察器按配置共享，计时按订阅隔离，去重按业务范围管理 |
| 第三层 · 接入适配 | React Hooks 绑定组件和业务身份，[声明式模块](#声明式埋点)解析 HTML 标记并管理订阅 | Hooks 跟随组件，声明式模块跟随指定的 DOM 子树 |

箭头表示调用关系。Core 只依赖普通 TypeScript 接口，不导入 React，不直接读取 `window`、`document` 或 `localStorage`。Browser 提供浏览器环境的具体实现。React 可以直接调用 Core，也可以使用 Browser 中的采集器。普通函数知道业务事件何时发生时，直接调用 `track` 即可。

## 一张卡片如何产生一次曝光

示例要求页面处于前台，卡片至少 50% 的面积连续可见 1 秒。同一次页面访问中，同一张推荐卡片只记一次。1 秒是示例的业务选择，旧调用不自动增加等待时间。

### 在哪里接入

应用入口创建一个稳定的浏览器实例。`createBrowserTracker` 负责把浏览器提供的时钟、页面上下文、传输和存储实现注入 Core，并组装点击、曝光和停留采集器。React 通过 `TrackerProvider` 共享该实例。以下为工作区用法。

```tsx
import { createBrowserTracker } from 'react-track-hooks/browser'
import { TrackerProvider, useTrackExposure, useTrackClick } from 'react-track-hooks'

// 仅在浏览器应用入口创建一次。SSR 项目在客户端启动时创建。
const tracker = createBrowserTracker({
  trackUrl: '/api/track',
  batchTrackUrl: '/api/track/batch',
})

function App() {
  return (
    <TrackerProvider tracker={tracker}>
      <Card id="42" position={3} />
    </TrackerProvider>
  )
}

function Card({ id, position }: { id: string, position: number }) {
  const ref = useTrackExposure<HTMLButtonElement>({
    eventName: 'card_exposure',
    exposureKey: 'recommend/' + id,
    params: { cardId: id, position },
    threshold: 0.5,
    duration: 1000,
    scope: 'page',
  })
  const onClick = useTrackClick('card_click', { cardId: id, position })
  return <button ref={ref} onClick={onClick}>查看详情</button>
}
```

原生页面可以直接使用相同的采集器。Vue 指令也可以在挂载时调用 `bindCard`，在卸载时调用返回的 `stop`，无须再实现曝光计时。

```ts
function bindCard(tracker: BrowserTracker, element: HTMLElement, cardId: string) {
  const stop = tracker.exposure.observe(element, {
    eventName: 'card_exposure',
    exposureKey: 'recommend/' + cardId,
    params: { cardId },
    threshold: 0.5,
    duration: 1000,
    scope: 'page',
  })
  return stop // 节点解绑时由调用方执行，可重复调用
}
```

### 谁做判断

1. **React 绑定节点。** 对象式 Hook 返回稳定的回调 ref。收到节点后注册订阅，收到 `null` 或节点、业务身份、观察规则变化时先取消旧订阅。普通重渲染只更新已提交的业务参数，不能重置计时。旧定时器和回调必须能识别订阅已经失效。
2. **Browser 检查比例和前台状态。** 只有页面可见、元素有面积、`isIntersecting` 为真且 `intersectionRatio >= threshold` 时才开始计时。[观察器也会在相交状态变化时通知](https://www.w3.org/TR/intersection-observer/#update-intersection-observations-algo)，仅配置 `threshold` 无法代替回调中的比例判断。
3. **Browser 判断连续时长。** 达标时用单调时钟记录起点。同一片段内重复回调不重启计时。比例不足、切到后台、解绑或更换卡片均取消本段。回到前台重新观察，连续时长从零开始。到期时先分发观察器积压的记录，再核对订阅身份、前台状态、最新比例和已过时长。
4. **Core 接收事件。** 采集器读取当前卡片的最新参数，附上曝光比例与连续可见时长，调用 `track`。仅在本地接收成功后登记去重标记。网络失败由 Core 补报，采集器不会重新制造一条曝光。

| 时间 | 页面发生了什么 | 预期结果 |
| --- | --- | --- |
| 0 ms | 卡片露出 10% | 继续观察，不计时 |
| 200 ms | 可见比例升到 60% | 开始第一段 |
| 800 ms | 页面切到后台 | 丢弃这段 600 ms |
| 2,000 ms | 回到前台，重新确认可见 70% | 开始第二段 |
| 3,000 ms | 仍满足条件 | 产生一次曝光，交给 Core |
| 3,100 ms | 卡片卸载，随后在本次访问中再次出现 | 解绑旧节点，保留已入队事件和本页去重标记 |

### 如何共享观察器、隔离业务状态

- 每个浏览器实例按 `root` 对象身份、规范化后的 `rootMargin` 和 `threshold` 复用 `IntersectionObserver`。同一元素可有多条订阅，各自持有计时和取消函数。最后一条订阅释放时才 `unobserve`，池中没有目标后 `disconnect` 并移除该观察器。
- `exposureKey` 标识**哪张卡片**。同一 DOM 从 A 复用到 B 时，取消 A 的计时和旧回调，再为 B 注册。B 不能继承 A 的已曝光状态。相同业务对象在两个位置需要分别统计时，把位置也编码进键。
- `eventId` 标识**已经产生的某一次事件**。同一事件的首发、重试共用它。采集去重和服务端幂等分别解决重复触发与重复投递。

| `scope` | 去重范围 | 清理时机 |
| --- | --- | --- |
| `element` | 当前元素与业务对象的绑定，默认值 | 解绑或业务对象变化 |
| `page` | 同一实例内按 `pageViewId + eventName + exposureKey` 去重 | 路由提交新页面访问时，结束旧订阅并更新 `pageViewId` |
| `session` | 按实例命名空间、会话、事件名和业务键去重 | 浏览器适配器维护标签页会话，结束会话或切换用户时清理 |
| `none` | 每个连续达标片段最多一次 | 离开后再次达标才开始下一次，持续可见时不循环上报 |

`page` 和 `session` 需要稳定的 `exposureKey`。去重键按字段组合存储，避免字符串拼接冲突。多处同时展示同一卡片时，在同一实例内同步检查去重状态并提交事件。会话存储不可用时退回内存，并报告降级。

## 声明式埋点

静态落地页、CMS 模板中的按钮和卡片可以直接在 HTML 上声明点击与曝光。需要读取组件状态、判断请求是否成功的事件，继续使用 Hooks 或直接调用 `track`。

声明式模块与 React Hooks 同属接入层。它依赖原生 DOM，代码放在 `browser/declarative/`，通过独立子路径按需加载。它和 Hooks 共用同一个 `BrowserTracker`，曝光比例、连续时长、去重、批量和重试沿用已有规则。

### 启用与卸载

点击按钮内的文字会记录一次 `trial_click`。按钮在前台至少露出 50% 且连续保持 1 秒后，才记录 `trial_exposure`。一次页面访问内，同一位置的这个按钮只记一次曝光。

```html
<section id="landing">
  <button type="button"
          data-track-click="trial_click"
          data-track-exposure="trial_exposure"
          data-track-id="trial"
          data-track-position="hero"
          data-track-key="hero/trial"
          data-track-scope="page"
          data-track-threshold="0.5"
          data-track-duration="1000">
    <span>立即试用</span>
  </button>
</section>
```

```ts
import type { BrowserTracker } from 'react-track-hooks/browser'
import { enableDeclarativeTracking } from 'react-track-hooks/browser/declarative'

// 页面挂载时传入应用共用的 tracker，保留返回的清理函数
function mountLanding(tracker: BrowserTracker) {
  const root = document.querySelector('#landing')
  if (!root) return () => {}
  return enableDeclarativeTracking(tracker, {
    root,
    click: true,
    exposure: true,
    allowedEvents: ['trial_click', 'trial_exposure'],
  })
}

const dispose = mountLanding(tracker)
// 页面卸载或替换容器前调用 dispose()
```

模块默认关闭。导入或创建 tracker 时不扫描 DOM，也不安装声明式监听。启用时显式选择采集类型，`root` 限定查找和监听范围，省略时使用当前 `document`。这里的 `root` 与曝光观察器的滚动容器相互独立。

### 标记约定

| HTML 属性 | 映射与校验 |
| --- | --- |
| `data-track-click`、`data-track-exposure` | 值为对应事件名。未声明、空白或不符合应用事件规则时跳过该类型，另一类型独立处理 |
| `data-track-id`、`data-track-position` | 作为字符串传入 `properties.id`、`properties.position`，不覆盖 Core 的 `eventId` |
| `data-track-key`、`data-track-scope` | 对应 `exposureKey` 和 `scope`。默认 `element`，选 `page` 或 `session` 时必须提供非空业务键 |
| `data-track-threshold` | 0～1 的有限数，缺省为 0.5 |
| `data-track-duration` | 连续可见的毫秒数，非负整数，缺省为 0 |

只读取表中列出的属性。默认允许非空事件名，可传 `allowedEvents` 限定名单。显式传入空数值、越界值或未知范围时跳过该曝光，开发环境默认警告，也可提供 `onWarning(reason)` 接收原因。禁止从 DOM 指定接收地址、覆盖总开关或执行表达式。不要把令牌、联系方式等敏感信息写入标记，也不自动采集文本、输入框值或整个 `dataset`。

### 点击与曝光如何接入

**点击用事件委托。** 在根节点注册一个冒泡阶段的 `click` 监听器。从目标元素向上查找最近的 `[data-track-click]`，查找到根节点为止，忽略范围外的祖先。点击示例中的 `span` 会命中按钮，嵌套标记也只采集最近的一层。解析后调用 `tracker.click.capture`，由共享采集器提取坐标并提交事件。仅启用点击时无需扫描子树或创建 DOM 观察器。若组件阻止事件冒泡到根节点，应改用组件内的点击回调采集。

**曝光按节点订阅。** 首次处理根元素自身和内部带有 `data-track-exposure` 的元素。每个匹配节点调用一次 `tracker.exposure.observe` 并保存返回的取消函数。此后用 [MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver/observe) 监听子树增删和相关属性变化，使用 `attributeFilter` 限定属性。每批变更按节点合并，只检查受影响的节点和子树。

| 变化 | 订阅处理 |
| --- | --- |
| 新增节点或补上曝光标记 | 解析有效配置后注册。对已注册且配置未变的节点不重复绑定 |
| 移除标记、配置失效或节点离开根范围 | 取消对应订阅和未完成的计时，释放节点引用。已交给 Core 的事件继续投递 |
| 同一批变更中节点在根内移动 | 按变更结束时的归属判断，未更换身份和规则时保留订阅 |
| 业务键、事件名或曝光规则改变 | 先停止旧订阅再注册新订阅。仅位置等附加参数变化时读取新值，避免重置计时 |
| 页面卸载或容器整体替换 | 调用 `dispose()` 移除委托监听、断开 DOM 观察器、取消所有本模块订阅。可重复调用，不销毁共享 tracker |

虚拟列表复用节点时，要随内容更新 `data-track-key`。例如卡片 A 连续可见 600 毫秒后换成 B，即使 DOM 节点没变，B 也要重新累计完整的 1 秒。只改 `data-track-id` 会更新上报参数，无法让采集器识别业务对象已经更换。

单页应用切换路由时，先释放旧页面绑定，再调用 `tracker.beginPage(newPageViewId)`，等新页面内容挂载后重新启用。即使沿用同一个根元素，也要让新页面的曝光从头计时。

### 与 Hooks 共存

同一节点上的同一业务事件只选一个入口。可以用声明式曝光配合 Hook 点击。若点击已经由 `useTrackClick` 负责，就移除对应的 `data-track-click`。页面可以把声明式根节点限制在 CMS 内容区，将手动埋点的组件放在范围外。独立触发两次会产生两个 `eventId`，传输重试的幂等机制无法消除这类重复。

同一 tracker 下，重复启用相同或嵌套的根范围时第二次注册会抛错。切换容器前先释放旧绑定。`tracker.setEnabled(false)` 暂停采集与投递，保留声明式绑定。要停止 DOM 监听请调用 `dispose()`。调用 `tracker.destroy()` 时会清理尚未释放的绑定。

## 模块接口与投递规则

### 接口边界

应用按运行环境选择入口。浏览器项目通常只创建一个 `BrowserTracker`，同一实例也能供业务函数直接调用。

| 入口 | 使用方式 |
| --- | --- |
| `react-track-hooks/core` | `createTracker(config, dependencies)` 创建纯 TypeScript 实例。调用方提供传输、存储、时钟、ID 生成和上下文读取实现 |
| `react-track-hooks/browser` | `createBrowserTracker(config)` 组装浏览器依赖，内部调用 `createTracker`，增加点击、曝光、停留和页面生命周期管理 |
| `react-track-hooks/browser/declarative` | 用 `enableDeclarativeTracking(tracker, options)` 启用指定范围内的 HTML 采集，返回取消函数 |
| `react-track-hooks` | 保留现有导出，已增加 `TrackerProvider` 和 `useTracker()`。后者获取当前 Provider 中的实例，无须为每个业务结果单独定义 Hook |

下面列出点击和曝光流程涉及的最小接口。`track` 同步返回是否接收，`flush` 尝试处理当前待发事件，两者均不代表数据已经入库。

```ts
// core
type Properties = Readonly<Record<string, unknown>>
type TrackResult =
  | { accepted: true, eventId: string }
  | { accepted: false, reason: 'disabled' | 'invalid' | 'full' | 'destroyed' }

interface Tracker {
  track(name: string, properties?: Properties,
        options?: { destination?: string, immediate?: boolean }): TrackResult
  flush(): Promise<void>
  setEnabled(enabled: boolean): void
  destroy(): Promise<void>
}

// browser
type ExposureOptions = {
  eventName: string
  params?: Properties | (() => Properties)
  threshold?: number       // 0～1，默认 0.5
  duration?: number        // 连续可见毫秒数，默认 0
  root?: Element | null
  rootMargin?: string
} & (
  | { scope: 'page' | 'session', exposureKey: string }
  | { scope?: 'element' | 'none', exposureKey?: string }
)

interface BrowserTracker extends Tracker {
  click: {
    capture(event: MouseEvent, options: { eventName: string, params?: Properties }): TrackResult
  }
  exposure: {
    observe(element: Element, options: ExposureOptions): () => void
  }
  beginPage(pageViewId: string): void
  onDestroy(cleanup: () => void): () => void
}

declare function createBrowserTracker(config: {
  trackUrl: string
  batchTrackUrl?: string
}): BrowserTracker

// browser/declarative
type DeclarativeOptions = {
  root?: Document | Element
  allowedEvents?: readonly string[]
  onWarning?: (reason: string) => void
} & (
  | { click: true, exposure?: boolean }
  | { click?: boolean, exposure: true }
)

declare function enableDeclarativeTracking(
  tracker: BrowserTracker,
  options: DeclarativeOptions,
): () => void
```

`observe` 接受固定的 `params`，也可以接收一个取值函数。React 适配器用取值函数读取最新已提交的参数。采集器只在事件成立时读取它，Core 只接收可序列化的快照。

### 从事件发生到服务端确认

| 阶段 | 设计约束 |
| --- | --- |
| 接收 | 校验总开关、事件名与参数，生成独立的 `eventId`。此时固定 `occurredAt`、页面标识、允许采集的上下文、投递目标和协议。业务字段放入 `properties`，业务 `id` 不能覆盖内部标识 |
| 排队 | 以实例、目标和协议隔离队列。数量触发发送，首条入队时间限制最长等待，出队时按条数和字节数分片。单发可跳过排队，仍经过同一开关和传输逻辑 |
| 发送 | 每次请求前复核当前开关，单独记录 `sentAt`。页面 A 的事件在页面 B 发送时仍归属 A。切换配置后，已接收事件继续使用原目标，失效目标不能静默改投默认地址 |
| 确认 | 若服务端只提供整批结果，按约定整批确认。若支持部分成功，按 `eventId` 确认成功项，仅重试未确认且可恢复的项。服务端需支持相同 ID 的幂等写入 |
| 补报 | 传输失败按错误类别决定重试或终止。补报沿用原 ID、时间和目标。失败存储按 ID 增量更新，网络请求放在存储事务外，禁止用请求前的旧快照覆盖新增记录 |
| 终止 | 记录拒收、重试耗尽、缓存写入失败和容量淘汰的数量。浏览器退出时只能尽力投递，不能据此承诺零丢失 |

第一阶段复用现有 HTTP 协议，由序列化适配器映射内部字段。新增回执、服务端去重或更改请求体结构需要先与接收端约定版本。

### 生命周期与数据边界

- **应用启动。** 在渲染业务组件前确定配置和采集开关。SSR 期间不启动浏览器监听，不在服务端进程内跨请求共享实例。Provider 传递外部实例，普通组件只释放自己的订阅。开发环境下反复执行[注册和清理](https://react.dev/reference/react/useEffect)后仍应只有一套监听。
- **页面切换。** Browser 集中监听[页面显隐](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API/Timing_element_visibility)。隐藏时取消待定曝光，先结算停留再通知 Core 尝试发送。恢复时重新判断可见性并检查到期的重试。浏览器实例初始化时生成首个页面访问 ID。SPA 路由在新页面绑定前调用 `beginPage`，每次访问使用新的 ID，不能只按 URL 去重。
- **停留与点击。** 停留片段按末次活跃时间减起点计量，隐藏、超时和卸载共用一次结算，先清空起点再发送。React 点击回调传入 `event.nativeEvent`，声明式委托传入原生事件，均由同一个点击采集器提取坐标。请求成功等业务结果由完成回调直接调用 `tracker.track('send_success', { messageId })`。组件挂载、按钮点击和回答曝光是三个独立事件。
- **关闭与销毁。** `setEnabled(false)` 停止接收和新发请求，包括手动补报。暂停期间保留已接收记录，撤回授权时由应用另行清除对应缓存和去重状态，已发请求无法保证撤回。只有实例所有者在应用退出时调用 `destroy`，释放订阅、定时器和传输资源。清理可重复执行，卸载卡片不会销毁实例。

## 迁移路线

改造前先固定[旧版基线](evaluation.md#旧版基线)。各期交付物、依赖和灰度步骤见[开发计划](development-plan.md)，统一场景与选型标准见[对比评估方案](evaluation.md)。

先在同一个 npm 包内划分模块，保留[现有入口](../src/index.ts)。为 Core、Browser 和声明式子路径分别构建 JS 和类型声明，三个入口都不能间接加载 React。在包元数据中将 React 相关的 peer 依赖标记为可选，React 入口仍需宿主提供 React。发布前验证不安装 React 的原生应用能独立导入这三个子路径，并验证原入口的 ESM、CommonJS 和类型解析。

```text
src/                         工作区主要目录
├── core/                    事件模型、实例、调度、重试、传输和存储接口
├── browser/                 实例工厂、页面生命周期、浏览器适配器
│   ├── collectors/          点击、曝光、停留时长等共享采集器
│   └── declarative/         可选入口、标记解析、事件委托和 DOM 变更监听
├── react/                   Provider 和实例上下文
├── track/                   Hooks、节点与业务身份绑定、旧版 API
├── compat/                  旧入口、默认实例、参数及协议转换
└── index.ts                 对外导出
```

| 阶段 | 改造范围 | 合并前的验收条件 |
| --- | --- | --- |
| 1. 抽出 Core | 从 [单发](../src/track/core/sendTrack.ts)、[批量](../src/track/core/sendBatchTrack.ts)和[重试](../src/track/core/retryTrack.ts)中移出模块级状态，旧 API 委托给默认实例 | 无 DOM 环境可测。关停后不补报，A/B 接口不混发，跳转不改变归属，重试 A 时新增的失败 B 不丢失 |
| 2. 抽出 Browser | 将 [曝光](../src/track/hooks/useTrackExposure.ts)、[停留](../src/track/hooks/useTrackPageStay.ts)和[重试监听](../src/track/listeners/useTrackRetryListener.ts)的浏览器逻辑移出 React | 模拟时钟验证上面的曝光时间线，并用真实浏览器检查滚动、切后台、虚拟列表复用。隐藏后立即卸载只结算一次 |
| 3. 精简 React 适配层 | 对接稳定实例和订阅接口，保留旧签名。旧版[初始化 Hook](../src/track/hooks/useTrackInit.ts) 的配置更新与订阅清理分开 | 测试 StrictMode、节点替换、同值配置重渲染、卸载重挂和多实例。旧接入示例仍能通过类型检查 |
| 4. 接入声明式模块 | 在共享采集器上增加属性解析、点击委托和曝光订阅，独立导出，默认关闭 | 未启用时无扫描。仅点击时无 DOM 观察器。验证嵌套点击、动态增删、复用节点、非法属性、重复启用和释放后重新挂载。相同曝光时间线下，Hooks 与声明式入口的计数一致 |
| 5. 灰度切换 | 先对比投递，再逐类迁移采集。双写时由分流前的同一事件生成 ID，业务统计只计一次 | 按事件 ID 比对缺失、重复和字段差异，同时跟踪每千事件请求数及触发至接收的 P95 延迟。保留切回旧路径的开关 |

### 兼容规则

- 保留 `useTrackExposure(eventName, params, config)` 的对象 ref 返回值。新增对象入参重载返回回调 ref，避免破坏读取 `ref.current` 的旧代码。
- `exposureThreshold` 映射为 `threshold`。旧调用保持 `duration: 0`。`exposureOnce: true` 沿用 Hook 实例内一次的旧语义，`false` 保留旧回调触发规则。新调用显式选择 `scope`，不把旧数据静默切换成页面级去重。
- 旧 `batchInterval` 是末次入队后的等待时间。新增 `maxWait` 从首条入队算起，两者单独配置。迁移期间保留原默认值，新增上限按业务验证后再启用。
- `useTrackClick`、`useTrackCustom`、`useTrackFirstRender` 和 `useTrackPageStay` 保留接入形式。已有配置函数和手动重试入口只作用于默认实例。新建实例不与默认实例共享队列、监听或存储命名空间。
