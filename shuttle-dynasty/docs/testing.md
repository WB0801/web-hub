# 开发预览与测试规范

在 `shuttle-dynasty/` 目录运行。建议 Node 24 LTS、npm、Git、已安装的 Chrome 或 Edge。基线使用 Node 24.22.3、Playwright Core 1.62.1。工具锁定在 package-lock.json，遵循 [Playwright Apache-2.0 许可](https://github.com/microsoft/playwright/blob/main/LICENSE)。前端本身无 npm 构建步骤。

```shell
npm ci
node tools/restore-voices.mjs
npm run dev
```

开发地址为 `http://127.0.0.1:4173/web-hub/shuttle-dynasty/`，Ctrl+C 停止。可用 `node tools/preview.mjs 4174` 换端口。服务只监听回环并提供游戏资产。普通 HTTP 开发便于立即看到变动；V3.0.0 自身仅在 HTTPS 注册 worker。需要手动调试 PWA 时设置 `PREVIEW_CERT` 和 `PREVIEW_KEY` 指向本机信任的 PEM 证书及私钥，再启动预览。HTTPS 自动测试会自行生成一次性证书。

```shell
npm test
node --test tests/static.test.mjs
node --test tests/browser.test.mjs
node --test tests/match.test.mjs
node --test tests/saves.test.mjs
node --test tests/pwa.test.mjs
```

Windows 自动寻找 Chrome/Edge。其他平台可设置 `BROWSER_EXECUTABLE` 指向已安装的 Chromium 系浏览器，或在安装 npm 依赖后运行 `npx playwright-core install chromium`。PWA 测试在 Windows 使用系统 PowerShell，在 macOS/Linux 需要 OpenSSL CLI。每次在临时配置下运行，测试证书只为该次浏览器的公钥放行。Codex 工作机已经随运行时提供同版本 playwright-core，可将 `NODE_PATH` 指向其 node_modules 后运行 `node --test --test-concurrency=1 tests/*.test.mjs`。

| 测试 | 观测层与留证 |
| --- | --- |
| static | 解析内联经典脚本与 worker 语法，比较发布版本，逐一请求启动页、manifest 图标与必需离线资产 |
| browser | 三种独立 Chrome 视口，从菜单用点击或触摸创建生涯，进入训练、报名、推进、进入比赛、快进与刷新。检查根页面宽度、Canvas 尺寸、未捕获的页面异常；竖屏还会在暂停中往返旋转。截图与 rAF 样本写入 `.artifacts/browser/` |
| match | 真实 Chrome 调用游戏函数，固定种子重放单打与混双，核对逐局结果、末态随机种子、拍数和重放统计 |
| saves | 真实浏览器 localStorage、文件控件、下载与重载。只有配额写入失败用故障注入；旧赛程重放、经济结算和账本长边界使用游戏函数 |
| pwa | 在临时 HTTPS 子目录启动原应用，真实 worker 自动注册。断网重载、旧 HTML 回退、版本不一致、安全保存并刷新、读取新控制器、缓存清理与新版离线重开。测试端改变临时发布标记，覆盖部署先后顺序 |

首次还原裁判音库需要网络，命令按 V3.0.0 的固定 SHA-256 校验四对 WAV/JSON 与原始署名，写入 Git 忽略目录；已有目录只做核对。本机已完成还原。未来若正式资产更新导致摘要不符，应使用对应版本的已归档构建产物或原构建流程核实新产物。

**独立复核。** 在有历史提交的克隆中，`node tests/saves-legacy.mjs` 可用 V1.9 重生成样本，核对 [摘要](saves.md)。线上只读核查用 `node tools/check-live.mjs`，需要互联网、Git 和临时浏览器。它比较此分支 HEAD 的三个发布文件、检查八项语音缓存并断网重载；正式版本变更后应在对应发布提交上执行。

**判定方法。** 每次报告提交、浏览器版本、视口与触屏设置、操作、通过/失败/TODO 和未验证设备。保留首个失败的堆栈、输入档和截图。截图随随机对手变化，断言使用行为与边界。根页面无横溢不能证明表格内部可滚动或每个浮层可达。手机视口测试使用桌面 Chromium；实体 Android/iOS、WebKit、主屏启动、系统手势、虚拟键盘及实际听感单列验收。主要分支整套串行回归，性能采样期间避免并行运行其他测试。
