# react-track-hooks 官方示例

通过旅行卡片观察一次操作如何变成事件。三个入口都使用工作区 SDK，自定义传输把结果保留在当前页面。示例不提交订单、不调用外部埋点服务。数据和插画均为演示素材。

| 示例 | 入口 | 适合查看 |
| --- | --- | --- |
| React 演示台 | [交互组件](react/App.tsx) · [实例与本地传输](react/session.ts) · [事件面板](react/Events.tsx) | Provider、Hooks、实时事件、批量与重试 |
| 原生 HTML | [静态模板](html/index.html) · [初始化和解绑](html/main.ts) | 无 React 时的点击委托、业务键、节点复用 |
| Next.js App Router | [服务端页面](next/app/page.tsx) · [客户端边界](next/app/ClientDemo.tsx) | 服务端渲染、挂载后创建实例、卸载时销毁 |

## 运行 React 和原生 HTML

在仓库根目录使用 [.nvmrc](../.nvmrc) 指定的 Node 版本。首次安装后运行以下命令。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
```

打开 Vite 打印的本机地址。默认进入 React 演示台。在顶部「接入指南」选择「原生 HTML」，可打开不依赖 React 的页面。直接访问开发服务的 `/html/` 也可以。Vite 将公开包名解析到仓库源码，修改 SDK 后可直接预览。

运行 `npm run demo:build` 会生成两个自包含文件。双击 `examples/dist/index.html` 可打开 React 演示台，`examples/dist/html/index.html` 可独立运行原生示例。复制整个 `examples/dist/` 可保留相互跳转的链接。生成文件不包含开发服务器、Next.js 或真实接收端。

## 用一分钟体验事件

1. 打开页面，首次挂载产生 `page_view`。卡片前台可见至少 50% 满 1 秒后产生 `trip_exposure`。快速切换卡片会取消上一张的计时，同次访问切回已曝光的卡片不会重复记录。
2. 点击爱心或者切换卡片，观察 `favorite_click` 与 `trip_switch`。点击「立即预订」先产生 `booking_click`。关闭弹窗不产生成功事件，模拟确认后才会出现 `booking_confirm` 及人数、总价。
3. 停留超过 2 秒后点击「重新访问」。有足够活动的片段会生成 `page_stay`，新访问重新计算页面曝光。界面显示本次访问经过时间，事件的 `stayTime` 取末次活动和片段起点之差。
4. 在「批量上报」连续加入 3 条记录，观察相同的批次编号。单条等待 5 秒也会发送。点击「立即发送」可手动刷新。只有这个实验显式启用了批量。
5. 点击「模拟离线」，再收藏卡片。展开「完整事件」查看失败记录。恢复网络后立即尝试补报，同一事件 ID 的状态和尝试次数更新。模拟离线只影响示例传输。长时间离线仍受 SDK 自动重试和重试次数上限约束。

「采集开启」开关会调用实例的 `setEnabled`。事件面板展示最近 100 条进入传输的记录，可按类型筛选、复制或导出当前结果。完整事件展示示例整理过的记录，省略浏览器 URL，额外标注批次、尝试次数和本地结果。「清空记录」只清空显示，「重置演示」会销毁当前实例并丢弃本地演示队列。

## 运行 Next.js

此示例使用独立依赖和锁文件，链接本仓库已构建的 SDK。先完成根目录安装，然后执行以下命令。

```sh
npm run build
npm ci --prefix examples/next --install-links --ignore-scripts --no-audit --no-fund
npm run demo:next
```

打开终端打印的地址。页面标题和介绍由服务端输出，浏览器挂载后才创建 `BrowserTracker`。这里使用 `--install-links` 把本地包安装为快照，使示例使用自己的 React 版本。修改 SDK 后重复前两条命令更新快照。生产构建可用 `npm run demo:next:build`，然后运行 `npm --prefix examples/next start`。

## 验证

使用本机 Chrome 运行[浏览器检查](check.mjs)。截图写入 `examples/screenshots/`，CI 将离线页面和截图作为 `official-examples` 产物保存。

```sh
npm run demo:check
# 完成 Next.js 安装后运行
npm run demo:next:check
```

第一条覆盖离线文件、桌面和窄屏触摸、浅色和深色、暂停与恢复、曝光去重、停留、预订、批量、补报及原生 HTML。第二条使用本机临时端口启动 Next.js 生产构建，核对初始 HTML 与浏览器挂载后的事件。两组均检查是否出现意外外部请求和埋点 POST。

生产集成前，按[升级指南](../docs/upgrade.md)核对字段权限、传输和回执。工作区新增的子路径与 Provider 尚未发布，示例中的本地模拟成功不能用来判断业务入库。
