# 第 1 期和第 2 期本地验收

2026-12-23 按[开发计划](development-plan.md)先验收 Core，再接入浏览器采集器。**曝光与停留的差异从 8 条降到 0 条。** 工作区 Hooks 和独立 Browser 各采集 10 条，测试端各写入 10 条。[场景脚本](../pilot/scenarios.ts)固定种子 42，[旧版](fixtures/pilot/baseline.run.json)、第 1 期和两个新入口生成的[应报明细](fixtures/pilot/expected.jsonl)逐字节相同。

| 方案 | 实采 | 网络尝试 | HTTP 到达 | 接收端写入 | 差异行 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [手写单发](fixtures/pilot/manual.attempts.jsonl) | 10 | 10 | 9 | 9 | [1](fixtures/pilot/manual.diff.csv) |
| [旧版 1.0.8](fixtures/pilot/legacy.attempts.jsonl) | 14 | 14 | 13 | 14 | [11](fixtures/pilot/legacy.diff.csv) |
| [第 1 期 · 旧 Hooks 与新 Core](fixtures/pilot/phase1.attempts.jsonl) | 14 | 15 | 14 | 14 | [8](fixtures/pilot/phase1.diff.csv) |
| [第 2 期 · 工作区 Hooks](fixtures/pilot/current.attempts.jsonl) | 10 | 11 | 10 | 10 | [0](fixtures/pilot/current.diff.csv) |
| [第 2 期 · 独立 Browser](fixtures/pilot/browser.attempts.jsonl) | 10 | 11 | 10 | 10 | [0](fixtures/pilot/browser.diff.csv) |

两组新入口均有 1 次离线尝试未到达，联网后补报成功。差异按[对账规则](pilot.md#冻结的脚本与口径)逐行计算。零差异的 CSV 只含表头。点击、曝光、停留和投递使用同一组输入，额外的边界测试与真实浏览器测试单独统计。

## 第 1 期投递

[第 1 期运行记录](fixtures/pilot/phase1.run.json)保留了采集器改造前的版本、校验值和检查结果。此时仍有 8 条采集差异。以下验收覆盖[独立 Core](../src/__tests__/core.test.ts)、[默认适配器](../src/__tests__/compat.test.ts)和[测试接收端](../src/__tests__/receiver.test.ts)。

- **T1**　在无 DOM 环境运行两个实例，交错入队后按目标分发。页面跳转后 A、B 分别到达 `/a`、`/b`，保留原页面和 0、20 ms 两个发生时刻。
- **T2**　断网 10 秒后恢复，保留原 ID 与时间。另测 A、B、C 整批收到 503 后重试。接收端确认 A、永久拒收 B、漏回 C，下一轮仅补 C。丢回执实验中，旧协议重发写入 2 次，携带稳定 ID 并由测试端去重后写入 1 次。
- **T3**　补报 A 期间 B 失败，A 完成后 B 仍可恢复。另测存储不可写、容量淘汰和重试耗尽。已被淘汰的在途记录再次失败也不会顶掉新记录。
- **T4**　禁用后触发刷新队列、手动重试和页面切换，新增请求为 0。恢复后失败记录使用原目标。快速跳转和关闭标签页的实测到达量见下文。

默认 HTTP 仍按整批状态确认。逐条回执由自定义传输显式返回，服务端幂等还需要双方约定事件 ID。客户端接收成功仅表示已接手投递。

## 第 2 期采集

[最新运行记录](fixtures/pilot/current.run.json)包含两个入口的计数。试点明确启用 50% 且连续 1,000 ms 的规则，旧签名默认等待仍为 0 ms。[原生采集测试](../src/__tests__/browser.test.ts)和 [Hooks 回归](../src/__tests__/hooks.test.tsx)补充验证计时、重挂和清理。

| 场景 | 第 1 期的差异 | 第 2 期复核 |
| --- | --- | --- |
| E1 | 10%、49%、999 ms 各误报 1 条，足时样本提前 1 条 | 四个独立样本依次为 0、0、0、1，最后一条在 1,000 ms 成立 |
| E2 | 切后台的样本提前 1 条 | 隐藏前 600 ms 作废，恢复后重新满足条件，在 3,000 ms 成立 |
| E3 | 误报 A、漏报 B 各 1 条 | 原节点在 600 ms 换卡，只有 B 在 1,600 ms 成立。另测页面范围去重，同页重挂不报，新访问可再报 |
| S1 | 隐藏后卸载重复结算 1 条 | 只结算一次 3,000 ms。另测 1,900 ms 舍弃，超时后卸载不重复 |

C1 的两次嵌套图标点击和一次业务成功分别核对，失败、重复回调、无关控件和输入内容均未多报。相同根节点、边距和比例的订阅共享观察器，最后一次解绑会断开观察。页面、会话和连续可见片段的去重范围由独立 Browser 配置。

### 真实浏览器复核

[Chrome 记录](fixtures/pilot/chrome.run.json)与[原始请求](fixtures/pilot/chrome.requests.jsonl)来自本机 Chrome 159 的独立运行。使用临时浏览器上下文、两个标签页、真实滚动和原生显隐事件。

- 首次 503 后禁用，新增请求 0。重开页面后收到 1 条补报。快速跳转和关闭标签页各到达 1 条，再次打开没有新增写入。
- A 首次只显示 10% 时未报，切回前台后连续可见 1,001 ms 上报。B 约 400 ms 就被替换，未报。C 在两次页面访问中各报 1 条，同页重挂没有多报。隐藏后立即解绑只产生 1 条 2,205 ms 停留。

### 复跑

以下记录对应第 2 期快照，当前工作区另见[第 3 期复跑方法](react-migration.md#复跑)。使用 `.nvmrc` 指定的 Node 22.23.5、包含 `8f75e7e` 的 Git 历史和本机 Chrome。先构建再执行浏览器测试。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run pilot:baseline
npm run pilot:replay
node pilot/check-package.mjs
npm run pilot:browser
```

`pilot:replay` 包含类型检查、构建和 80 项测试，并将可达请求回放到本机 HTTP 接收端。生成的应报明细偏离冻结文件，或任一新入口出现差异，都会使回放失败。完整明细写入 `.pilot/<runId>/`。包检查在未安装 React 的临时项目中验证 Core 与 Browser 的 ESM、CommonJS、类型声明，另查 React 入口 SSR 导入。交互试点用 `npm run pilot` 启动。

本轮为本机合成数据。未测移动设备、线上到达率或业务服务实际入库，未执行远程 CI 或发布。React 入口单文件 gzip 级别 9 从旧版的 10,208 字节增至 12,726 字节，应用实际下载增量仍待测。后续的 Provider、对象式 Hook 与按事件回退见[第 3 期验收](react-migration.md)。
