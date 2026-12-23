# 源码导读

工作区已从 1.0.8 抽出独立 Core 和 Browser，并接入 React Provider 和可选 HTML 入口。目标模块、接口和迁移验收条件见[分层架构设计](../docs/architecture.md)。使用示例见[项目 README](../README.md#快速开始)。

## React 实例入口

[TrackerProvider 与 useTracker](react/context.ts) 通过 Context 传递外部浏览器实例。对象式曝光和 Provider 内的旧 Hook 共用该实例的采集器。参数在提交后更新，避免挂起的渲染污染当前曝光。参见 [R1 回归](__tests__/react.test.tsx) 和[发布包类型样例](../pilot/consumer.tsx)。

## 从一条默认实例曝光看调用链

1. [useTrackInit](track/hooks/useTrackInit.ts) 写入[全局配置](track/config.ts)，按配置启动批量调度，并注册[失败重试监听](track/listeners/useTrackRetryListener.ts)。
2. [useTrackExposure](track/hooks/useTrackExposure.ts) 返回 DOM ref，通过[兼容适配器](compat/collectors.ts)订阅[曝光采集器](browser/collectors/exposure.ts)。满足比例和前台连续时长后读取最新参数，调用 `submitTrack`，本地接收成功后才登记去重。
3. [sendTrack](track/core/sendTrack.ts) 合并单发或批量目标，将事件交给[默认实例](compat/defaultDelivery.ts)。[Core](core/delivery.ts) 在接收时保存参数、目标和页面，按实例与目标隔离批量队列。
4. 默认适配器使用 `fetch`，失败后通过[失败记录接口](core/failures.ts)写入 `localStorage`。[retryTrack](track/core/retryTrack.ts) 将手动补报交给同一实例。

## 按改动目标找文件

| 改动目标 | 入口 | 现有测试 |
| --- | --- | --- |
| 导出和配置 | [index.ts](index.ts)、[types.ts](types.ts)、[config.ts](track/config.ts) | [配置合并](__tests__/config.test.ts) |
| 点击、自定义、组件首次挂载 | [useTrackClick](track/hooks/useTrackClick.ts)、[useTrackCustom](track/hooks/useTrackCustom.ts)、[useTrackFirstRender](track/hooks/useTrackFirstRender.ts) | [Hooks](__tests__/hooks.test.tsx) |
| 曝光和活跃时长 | [useTrackExposure](track/hooks/useTrackExposure.ts)、[useTrackPageStay](track/hooks/useTrackPageStay.ts) | [Hooks](__tests__/hooks.test.tsx)、[模拟环境](__tests__/setup.ts) |
| 原生 Browser | [实例](browser/index.ts)、[显隐和恢复](browser/lifecycle.ts)、[点击](browser/collectors/click.ts)、[曝光](browser/collectors/exposure.ts)、[停留](browser/collectors/stay.ts)、[存储](browser/storage.ts) | [采集与生命周期](__tests__/browser.test.ts)、[真实 Chrome](../pilot/browser-check.mjs) |
| 可选 HTML 接入 | [根节点绑定和释放](browser/declarative/index.ts)、[属性解析](browser/declarative/attributes.ts)、[CMS 示例](../pilot/cms/demo.ts) | [D1、D2](__tests__/declarative.test.tsx)、[Chrome 动态节点](../pilot/check-declarative.mjs) |
| 独立 Core 与旧协议 | [创建实例](core/index.ts)、[投递](core/delivery.ts)、[默认适配器](compat/defaultDelivery.ts) | [无 DOM 测试](__tests__/core.test.ts)、[兼容性](__tests__/compat.test.ts) |
| 单发、批量与页面隐藏 | [sendTrack](track/core/sendTrack.ts)、[sendBatchTrack](track/core/sendBatchTrack.ts) | [发送与调度](__tests__/sendTrack.test.ts) |
| 失败缓存和退避 | [retryTrack](track/core/retryTrack.ts)、[useTrackRetryListener](track/listeners/useTrackRetryListener.ts) | [重试逻辑](__tests__/retryTrack.test.ts) |

## 阅读时注意

- `react-track-hooks/core` 可独立加载。浏览器上下文、HTTP 和缓存由适配器提供。
- `react-track-hooks/browser` 与旧 Hooks 共用采集器。旧签名保留对象 ref 和 Hook 内去重，原生入口支持页面或会话去重。
- 从仓库根目录运行 `npm run pilot:replay`、`node pilot/check-package.mjs`、`npm run pilot:browser` 和 `npm run pilot:react`，依次验证确定性回放、发布包、真实浏览器生命周期和 React 接入与回退。详见[第 3 期验收](../docs/react-migration.md)。
- `react-track-hooks/browser/declarative` 只依赖 Browser 的类型。完成构建后运行 `npm run pilot:html`，验证离线页面与三种模式的监听、扫描及释放情况。详见[第 4 期验收](../docs/declarative.md)。
- [G4 神策交接](../pilot/comparison/handoff.ts)、[投递负载](../pilot/validation/delivery.mjs)和[灰度检查](../pilot/validation/rollout.mjs)均在试点目录，未加入发布包。构建后运行 `npm run pilot:react`、`npm run pilot:phase5`。结果与限制见[第 5 期报告](../docs/phase5.md)。
