# 第 4 期声明式埋点与本地验收

2026-12-23，**D1、D2、C1 和 E1～E3 通过本地验收。** HTML 和 React 在同一时间线上各写入 3 条卡片曝光，业务键、发生时刻、可见比例和连续时长逐条相同。可在测试环境试用 CMS 模板。本轮使用合成数据，未发布 npm 版本，未开启生产灰度。

## 试用离线示例

在仓库根目录运行 `npm run pilot:cms`，直接打开 `.pilot/cms/index.html`。也可以运行 `npm run pilot`，从试点页进入“CMS 示例”。[模板](../pilot/cms/index.html)和[交互代码](../pilot/cms/demo.ts)不需要 React。单文件内嵌样式与脚本，事件仅显示在页面内。

1. 保持 A 卡可见 1 秒，再点“查看路线”。展开记录可查看曝光和点击的实际参数。
2. 移除卡片再挂回，当前访问中 A 不重复曝光。切到“仅点击”后复用节点展示 B，点击有记录，等待 1 秒也没有曝光。
3. 恢复点击和曝光，更新位置。B 满 1 秒时上报最新位置。开启新访问，在满 1 秒前换回 A，只有 A 达标后才产生新曝光。

## 接入边界

- [最小接入示例](../README.md#cms-和原生-html工作区版本)使用独立子路径 `react-track-hooks/browser/declarative`。默认不启用。只启用点击时，在指定根节点委托一次，取最近的标记。阻止冒泡的组件应在组件内部采集。
- [属性解析器](../src/browser/declarative/attributes.ts)只接收[约定的八个属性](architecture.md#标记约定)。建议给 CMS 指定 `allowedEvents`。事件名、范围、阈值、时长或业务键非法时只跳过对应采集，`onWarning` 可接收原因。标记无法配置目标地址、总开关或任意参数。
- 曝光默认比例 0.5、连续 0 ms、范围 `element`。按页或会话去重需显式设置非空 `data-track-key`。虚拟列表切换对象时同步更换业务键与 ID。单独修改 ID 或位置只更新上报值，保留已累计时长。
- [根范围管理](../src/browser/declarative/index.ts)在注册时拒绝同一实例下相同或互相包含的根。一个业务动作只由一个入口负责。例如 React 负责点击、HTML 负责曝光时，去掉对应的点击标记。
- 关闭模块用 `dispose()`。它解除当前根的委托、DOM 监听和曝光订阅，保留已入队事件和共享实例。总开关 `setEnabled(false)` 暂停采集与投递，仍保留绑定。路由切换先释放，再调用 `beginPage`，新内容挂载后重新启用。销毁实例也会释放绑定。

## 冻结回放与字段核对

[固定版](fixtures/declarative/legacy.run.json)和[工作区](fixtures/declarative/current.run.json)使用相同的试点脚本校验值。种子 42 的[应报明细](fixtures/pilot/expected.jsonl)逐字节一致。[原生页面](../pilot/markup.ts)通过 HTML 采集 3 次点击与 3 次曝光，另有业务回调确认的 1 次成功、共享 Browser 结算的 1 次停留及 2 条多目标投递记录。

| 方案 | 实采 | 网络尝试 | HTTP 请求 | 写入 | 差异行 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.0.8 固定提交 | 14 | 14 | 13 | 14 | 11 |
| 工作区旧签名，保留即时曝光 | 11 | 12 | 11 | 11 | 5 |
| 工作区旧签名，显式指定 1 秒和业务键 | 10 | 11 | 10 | 10 | 0 |
| 独立 Browser | 10 | 11 | 10 | 10 | 0 |
| React Provider | 10 | 11 | 10 | 10 | 0 |
| HTML | 10 | 11 | 10 | 10 | [0](fixtures/declarative/html.diff.csv) |

HTML 的[实采](fixtures/declarative/html.captured.jsonl)、[网络尝试](fixtures/declarative/html.attempts.jsonl)与[本机 HTTP 写入](fixtures/declarative/html.written.jsonl)分别留存。断网点击在恢复后补报，多出 1 次网络尝试。旧版及即时曝光组的差异与[第 3 期](react-migration.md)一致。

**零差异按业务字段对账。** HTML 发送的 `id` 和 `position` 都是字符串。[对账代码](../pilot/reconcile.mjs)仅在[比较副本](fixtures/declarative/html.compared.json)中把 ID 对应到 `buttonId` 或 `cardId`，将本次卡片位置 `"1"` 映射到数字 1。点击序号用场景和时间关联[业务回调记录](fixtures/declarative/html.actions.json)。本脚本内各点击时刻互异。生产接入前要和数据方确认字段类型及动作关联方式。

| 场景 | HTML 和 React 结果 |
| --- | --- |
| C1 | 无关操作不采集。两次点击分别在 10 和 30 ms 记录，只有第二次请求成功，重复回调未多报 |
| E1 | 10%、49% 及 50% 持续 999 ms 都未曝光。50% 持续 1,000 ms 时记录 A |
| E2 | 隐藏打断计时，回到前台后重新累计，3,000 ms 时记录 A |
| E3 | 600 ms 时复用节点将 A 换成 B，1,600 ms 时只记录 B |
| D1 | 同批移动保留计时，变更业务键或规则重新计时。移除、失效、释放和销毁取消未完成的工作。重挂遵循页面去重 |
| D2 | 非法曝光不影响合法点击。越权属性不进入载荷，重叠注册抛错。Hook 负责点击、HTML 负责曝光时各记一次 |

## Chrome 动态节点开销

在 macOS arm64、Chrome 159.0.8154.113 中，用[同一页面](../pilot/check-declarative.mjs)轮换三个模式。每轮创建并插入整组卡片，复用 20 个节点，点击内部图标，移除列表并释放两次。每组预热 2 轮、记录 10 轮。下表为 Chrome 主线程任务累计时间的增量，单位 ms，包含创建 DOM 和测试计数的开销。P95 用最近秩法，10 个样本中取最大值。

| 配置 | 100 张中位数 / P95 | 1,000 张中位数 / P95 | 根首扫 | 点击监听 | DOM 观察器 | 曝光观察器 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 关闭 | 0.153 / 0.265 | 0.764 / 0.899 | 0 | 0 | 0 | 0 |
| 仅点击 | 0.166 / 0.285 | 0.815 / 0.875 | 0 | 1 | 0 | 0 |
| 点击和曝光 | 0.477 / 1.038 | 2.425 / 2.690 | 1 | 1 | 1 | 1 |

相同观察配置的卡片共用一个曝光观察器。移除整组后观察目标为 0，释放后本模块的各类监听和观察器均为 0。独立声明式 ESM 入口经 gzip 级别 9 压缩为 2,472 字节，不含共享 Browser。[原始记录](fixtures/declarative/chrome.run.json)包含逐轮耗时、峰值、释放后计数及示例页事件。

离线示例通过桌面及 390 px 窄屏触摸模拟，HTTP 请求数为 0。动态增删测试在曝光到期前移除整组，连续可见和真实点击由离线页另测。上述数字仅代表本机合成负载，未覆盖目标手机、长时间滚动、网络投递成本或线上 P95。

## 复现与回归

使用仓库锁文件、Node 22、本机 Chrome 和包含 `8f75e7e` 的 Git 历史。在仓库根目录依次运行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run pilot:baseline
npm run pilot:replay
node pilot/check-package.mjs
npm run pilot:html
npm run pilot:browser
npm run pilot:react
```

工作区类型检查、构建、111 项源码测试和 9 项试点测试通过，含 [D1、D2 回归](../src/__tests__/declarative.test.tsx)。[打包验证](../pilot/check-package.mjs)在未安装 React 的临时项目中检查三个独立入口的 ESM、CommonJS 和类型解析，随后检查新旧 TSX 和 React 服务端渲染。[Browser 生命周期](fixtures/declarative/browser.run.json)和[React 回退](fixtures/declarative/react.run.json)复测通过。本机回放与截图保存在 `.pilot/`。第 5 期仍需做横向验证，确认生产接收协议和业务指标后再评估灰度。
