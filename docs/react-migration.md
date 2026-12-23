# 第 3 期 React 迁移与本地验收

2026-12-23，**通过本地验收，可进入测试环境试点，暂缓生产灰度。** 在冻结的 10 条应报明细上，Provider 版本及启用连续曝光的旧签名各正确写入 10 条。保留即时曝光时与新口径有 5 条可解释差异。未验证生产幂等、目标移动设备、业务成功入库或线上 P95，也没有真实团队工时数据。

## 接入与回退

- 现有项目可继续使用旧签名、对象 ref、全局配置及手动补报。默认等待 0 ms，首次标记仍属于 Hook。低比例误报和重复结算的修复会改变旧统计。
- [迁移示例](../README.md#react-实例接入工作区版本)在客户端创建稳定的 `BrowserTracker`，经 `TrackerProvider` 传入。可先切换点击和业务成功，后续再切曝光与停留。对象式曝光使用回调 ref，明确指定连续时长和去重范围。外部实例由创建者负责刷新和销毁。
- [本地试点](../pilot/Migration.tsx)用 Git 固定提交 `8f75e7e` 的实际源码作为回退端。新版写入 `/track`，旧版写入 `/legacy`，均为本机测试地址。四类事件可独立切换，或点击“全部切回 1.0.8”。试用结果沿用发起操作时的路径，切换停留会先解绑旧片段。
- 回退演练发现已曝光的 A 卡直接绑定旧版会再报一次。现按页面访问和卡片 ID 固定采集方，**当前卡片和未完成的曝光沿用原路径，开关从下一张新卡生效**。切回和恢复后，A、B 在本轮访问各写入 1 条。已接收记录留在原实例，未把旧版历史队列转入新实例。

## 冻结回放

[旧版运行环境](fixtures/react/legacy.run.json)与[工作区运行环境](fixtures/react/current.run.json)中的试点脚本校验值相同。每组使用种子 42，生成的[应报明细](fixtures/pilot/expected.jsonl)也逐字节相同。实采在采集出口旁路记录，写入由本机 HTTP 接收端独立计数。差异行可落在同一条事件上。

| 方案 | 实采 | 网络尝试 | HTTP 到达 | 写入 | 差异行 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 手写单发 | 10 | 10 | 9 | 9 | [1](fixtures/pilot/manual.diff.csv) |
| 固定旧版 1.0.8 | 14 | 14 | 13 | 14 | [11](fixtures/pilot/legacy.diff.csv) |
| [兼容模式，旧签名即时曝光](fixtures/react/compat.attempts.jsonl) | 11 | 12 | 11 | 11 | [5](fixtures/react/compat.diff.csv) |
| 旧签名，显式启用 1 秒和业务键 | 10 | 11 | 10 | 10 | 0 |
| 独立 Browser | 10 | 11 | 10 | 10 | 0 |
| [Provider 与对象式曝光](fixtures/react/react.attempts.jsonl) | 10 | 11 | 10 | 10 | [0](fixtures/react/react.diff.csv) |

[新版实采](fixtures/react/react.captured.jsonl)与[最终写入](fixtures/react/react.written.jsonl)均含 10 条。多出的一次尝试是断网时发起、联网后补报的点击。兼容组也有独立的[实采](fixtures/react/compat.captured.jsonl)与[写入](fixtures/react/compat.written.jsonl)。

### 旧版 11 条差异逐项归因

| 场景 | 旧版偏差 | 兼容模式 | 新口径 |
| --- | --- | --- | --- |
| T1，2 条 | A 发到 `/b`，时间从 0 变为 20 ms | 目标与时间均已固定 | 同左 |
| T2，1 条 | 断网点击的时间从 10 变为 10,010 ms | 保留 10 ms | 同左 |
| E1，2 条 | 10%、49% 各误报一次 | 实际比例不足时不报 | 同左 |
| S1，1 条 | 隐藏再卸载重复结算 | 仅 1 条 3,000 ms | 同左 |
| E1，2 条 | 999 ms 样本多报，足时样本在 0 ms 提前上报 | 保留即时触发，仍有这 2 条 | 前者 0 条，后者在 1,000 ms 报 1 条 |
| E2，1 条 | 0 ms 低比例时提前上报 | 200 ms 比例达标即报，仍提前 | 切后台取消前段，3,000 ms 成立 |
| E3，2 条 | 同一节点多报 A、漏报 B | 未给业务键，仍有这 2 条 | 600 ms 换卡，只有 B 在 1,600 ms 成立 |

## 回归与发布包

- 工作区 90 项测试通过，含 [8 项 R1 测试](../src/__tests__/react.test.tsx)和 7 项试点测试。覆盖 StrictMode、同值重渲染、节点替换、挂起渲染、共享观察器重绑、嵌套及替换实例、旧 ref 与缺少 Provider。旧版基线在临时目录独立跑，未计入工作区用例。
- [发布包检查](../pilot/check-package.mjs)先在未安装 React 的项目验证 Core、Browser 的 ESM、CommonJS 与声明，再接入 React 主应用，编译[新旧 TSX 样例](../pilot/consumer.tsx)并执行根入口两种格式的服务端渲染。React 入口单文件 gzip 级别 9 为 13,532 字节，比第 2 期增加 806 字节。应用实际下载与 CPU 增量未测。
- [第 1、2 期 Chrome 回归](fixtures/react/browser.run.json)中禁用后新增请求 0，快速跳转和关闭各到达 1 条，重开没有新增写入。隐藏加解绑只结算一次。旧协议仍有写入成功后丢回执导致重复写入的风险，详见[前两期记录](acceptance.md)。
- [React 生产构建验证](fixtures/react/chrome.run.json)覆盖真实标签页切换、各事件路径和整体回退。两次分别只切换点击与业务成功的操作，接收端均只收到选中路径的事件。切回新版后两者都恢复到 `/track`。

## React 接入对照

同一个[初始页面](../pilot/comparison/Screen.tsx)使用 10 个试用按钮和两张推荐卡。改版把列表改成复用一个 DOM 节点的可见窗口，增加位置与成功事件。三组共享页面文件，Git 对象 ID 为 `c062bd5df9f96dc45861b2c5f875c56ea163a142`。各轮使用独立浏览器上下文。神策 SDK 与[曝光插件](https://manual.sensorsdata.cn/sa/docs/tech_sdk_client_web_expose/v0205)均为 1.29.1，仅作为开发依赖，使用本地接收端。

| 组别 | 首次业务 / 公共封装行数 | 改版业务增删 | 封装增删 | 首次 / 改版记录耗时 |
| --- | ---: | ---: | ---: | ---: |
| [G1 直接接神策](../pilot/comparison/revised/G1.tsx) | 17 / 0 | +23 / −6 | 0 | 7.1 / 10.5 秒 |
| [G2 自封装神策 Hook](../pilot/comparison/revised/business.ts) | 12 / 16 | +5 / −5 | +24 / −6 | 8.1 / 11.4 秒 |
| [G3 本项目 Hook](../pilot/comparison/revised/G3.tsx) | 15 / 0 | +15 / −5 | 0 | 6.7 / 9.6 秒 |

行数按 [首次接入](../pilot/comparison/initial)与[改版](../pilot/comparison/revised)执行 `git diff --no-index --numstat`，包括空行。公共页面、SDK 初始化、库本身和测试驱动未计入。时间来自[本次自动编码的本机计时点](fixtures/react/authoring.json)，仅覆盖各组样例编写间隔，包含工具调用等待。三组按固定次序编写，后组可以复用前组经验。**不能据此估算人工接入、改版、排错工时或节省比例。** 联调时另行处理了神策实际接收路径、插件实例和浏览器绘制时机，公共排错未拆分至每组。

[九轮逐条记录](fixtures/react/chrome.run.json)中每组首次均收到两次点击和 A、B 各一次曝光。两种改版各收到两次点击、一次成功和一次曝光。600 ms 仅更新位置时 A 按位置 2 上报，600 ms 替换内容时只有 B 重新满足 1 秒后上报。所有场景卸载后观察目标数为 0。此处记录观察目标和插件绑定，不推断整个第三方 SDK 的全局监听已释放。

三组都完成了本次改版样本。G2 把大部分改动集中到公共 Hook，G3 直接复用了库中的计时和页面去重。当前证据支持在测试环境试用 G3。对已接入神策的应用，保留现有投递路径，待第 5 期用 G4 单测替换采集层的收益。移动端、完整 G1/G2 故障矩阵、团队人时和业务入库仍未验证。

## 复跑

使用 Node 22.23.5、本机 Chrome 和包含固定提交的 Git 历史。在仓库根目录依次执行以下命令。浏览器脚本仅监听回环地址，完整记录写入 `.pilot/`。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run pilot:baseline
npm run pilot:replay
node pilot/check-package.mjs
npm run pilot:browser
npm run pilot:react
```

交互试点用 `npm run pilot` 启动。工作区未发布，版本号仍为 1.0.8，区分代码请核对提交与运行记录中的源码校验值。远程 CI 未执行。
