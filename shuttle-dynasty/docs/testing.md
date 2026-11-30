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

## V3.1.1 回归与性能复现

工程阶段编号与游戏发布版本分别记录，本阶段测试原版 V3.0.0。以下命令从游戏目录运行。

```shell
node tests/stage311-fixtures.mjs
node --test --test-concurrency=1 tests/*.test.mjs
node tools/profile-save.mjs
node tools/profile-summary.mjs
node tools/profile-save.mjs --long-career-comparison
node tools/profile-summary.mjs --long-career-comparison
```

历史样本生成器需要完整 Git 历史和两个固定历史提交。日常回归使用已入库样本，可在缺少历史对象的源码包中运行。样本清单记录 gzip 内容摘要、实际版本与周次；压缩主档和明文 JSON 分别保存。人工设置赛周、年龄或比分的测试要保留构造说明；连续推进的周数另行注明。

比赛基线覆盖五项目与五种种子，独立 golden 文件记录稳定结果。更新 golden 前先解释任何比分、终局种子或统计差异，提交审核。边界用例可直接调用原规则函数，报告中需说明动画及界面覆盖来自哪些独立测试。

性能工具使用隔离 Chrome。钩子计时与无钩子动作分开运行；同一段含子调用的时间不可重复加总。用 Long Tasks 和 rAF 观察实际浏览器主线程，每条动作记录采样时长、回合/保存数量、错误和状态变化。LocalStorage 调用返回耗时只代表同步 API 开销，磁盘落盘由浏览器管理。分位数随 JIT、后台负载与平台改变，原始样本随包交付，优化前后需同机同档重跑。测试期间关闭其他压测。

观赛默认每倍率 12 秒。本阶段团体赛主轮在 PowerShell 以 `$env:PROFILE_PLAY_MS='30000'` 加长至 30 秒，W157 对照使用 12 秒。对照模式在 W157 上载入同一比赛的局间状态，结果写入独立目录，档案与原团体赛队列的差异见专项报告。[性能测量](stage311-performance.md)

实体设备人工验收与待解决问题见 [问题登记](open-items.md)。阶段审阅包在提交后通过 `python tools/package-stage.py V3.1.1 --base faaca83 --output <目标ZIP路径>` 生成，包含源码补丁、提交信息、测试输入与已记录证据，并逐文件校验。依赖安装目录由锁文件重建。

Web Storage 的同步 API 特性和长任务观测阈值参照浏览器文档。Long Tasks 只报告达到其阈值的任务，rAF 间隔还会受后台节流及刷新率影响。需要分析具体堆栈时，可在 Chrome Performance 面板重新录制同一输入。[Web Storage](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API) · [长任务接口](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming) · [Chrome 性能录制](https://developer.chrome.com/docs/devtools/performance/reference)

## V3.1.5A 比赛渲染验收

```shell
node --test --test-concurrency=1 tests/build.test.mjs tests/stage315-render.test.mjs tests/stage315-toast.test.mjs
node tools/stage312/playback.mjs --stage315
npm test
```

专项通过同一台设备上的真实 Chrome 分别加载基准 `a1797c1` 与生成版。确定性对照固定生涯时钟、比赛种子及采样时刻。PNG 使用 Chrome CPU Canvas 路径逐字节核对，同时比较源事件、站位、击球点、比分、比分提交与音频触发。定点采样和构造的决胜局边界属于自动化场景；倍速播放使用原有 RAF 和真实计时。横屏 toast 用三个独立 Chrome 视口复查，实际点击或触摸入口。实体设备的软键盘、安全区、音频和长场性能另行登记。

性能运行要与其他 Chrome 测试串行。默认两轮按场景交替运行，使用同一 V2.9 团体赛进行档。帧提取为旧采样器与 v1 帧适配器各自的实测；公共绘制口径为整次绘制减帧提取，包含 DOM 文案桥接，候选另有纯 Canvas 样本。保存、相邻 RAF 间隔和 Long Tasks 各自单列。确认比分、随机种子、主档、恢复点、刷新恢复和保存顺序后再判定性能差异。`raw.json`、摘要、截图与日志位于 `.artifacts/stage315/`。

## V3.1.0 发布验收

```shell
npm run build:check
npm test
node tools/restore-voices.mjs
npm run test:release
node tools/release-files.mjs
```

常规套件可在缺少可选音库的测试环境运行。正式升级专项需要四组真实 WAV/JSON 和署名，通过恢复或工作流生成取得。用 Git 固定的 V3.0.0、正式候选和更高版本标记的上一可用实现，在临时 HTTPS 源和同一浏览器配置中演练。测试报告记录主档摘要、缓存、旧页竞争、保存后继续比赛与语音完成回调。它们与人工听感、Safari、实体系统休眠和 PWA 独立模式分开记录。[最终审阅报告](stage310-report.md)

## V3.2.1 赛事验收

使用 `node --test tests/stage321-events.test.mjs` 运行赛事专项，`npm test` 运行完整套件，`node --test tests/release-scenarios.mjs` 重跑本地 HTTPS 发布兼容演练。赛事专项从已校验的合成团体档派生个人项目，使用固定种子，真实浏览器执行比赛引擎和存档。通过真实配额错误注入、双标签外部写入及刷新验证检查点。退赛、弃权及历史缺失用明确标注的记录样本检验显示。竖屏包含 390px 与 320px；横屏触控视口和桌面分别验证。专项图片与指标输出到 `.artifacts/stage321/events/`。触控视口为桌面 Chrome 仿真，实体设备继续待验。

## V3.1.2 压缩试验

从游戏目录运行以下命令。交替性能采样和真实游戏流程使用同一台机器与同一浏览器，分别串行执行。

```shell
node tools/stage312/bench.mjs
node --test --test-concurrency=1 tests/*.test.mjs
node tools/stage312/playback.mjs
```

微基准原版压缩函数固定于 `3da8035`。整页复测从同一提交读取原版 HTML，从工作目录读取待测版本。通过 `--smoke` 检查环境和脚本可达性。正式数据存于 `.artifacts/stage312/`。设备规格、重复次数、内存含义和时间门槛见 [阶段报告](stage312-report.md)。

审阅包的 `review/prior-archive.json` 列出从 V3.1.1 审阅包原样沿用的大型素材和测试档，以及每个相对路径的 SHA-256。若从 ZIP 复现，解压后按这些路径补齐素材和数据。整页性能测试还需要包含 `3da8035` 的 Git 检出。

在正式 V3.0.0 的发布提交上运行线上文件摘要核验。压缩优化分支的候选 HTML 与在线文件的摘要不同，线上状态验证以发布提交为准。

## V3.1.3 构建回归

日常执行 `npm run build`、`npm run build:check`、`npm test`。构建测试包含连续生成、独立 ESM 与经典绑定往返、无效模板输入及过期文件拒绝。提交前检查构建清单，并在首次抽取时按 Git 对象而非不同换行符的工作区副本核对基准。具体入口见 [构建规范](build.md)。

本轮专项从游戏目录运行。性能采样应独占设备，建队和跨标签可在其他时间复现。工具输出写入 `.artifacts/stage313/`。

```shell
node tools/stage313/profile.mjs
node tools/stage313/foundation-audit.mjs
node tools/stage313/cross-tab.mjs
```

## V3.1.4A 存档安全

```shell
node tools/build.mjs
node tools/build.mjs --check
node --test --test-concurrency=1 tests/*.test.mjs
node tools/stage312/playback.mjs --stage314
node tools/stage314/research.mjs
```

正式回归新增真实 Chrome 双标签和建队故障用例。后台返回可用浏览器事件注入复现遗漏通知，结果需与操作系统休眠区分。注入的配额拒绝与恢复点还原失败用于覆盖故障分支，不依赖设备真实配额。近同时写入测试核对后续保护，页面关闭及旧版混用也单独运行。性能模式以 `f7b9045` 为基准，串行交替测量实际比赛、周推进和建队，对照双槽字节与保存次数。研究工具独立运行，其异步路径不属于游戏。[双标签验证](stage314-tabs.md) · [V3.1.4B 候选](stage314b-options.md)

## V3.2.2 Mobile First

```shell
node tools/build.mjs --check
node --test --test-concurrency=1 tests/stage322-mobile.test.mjs
node --test --test-concurrency=1 tests/*.test.mjs
node --test tests/release-scenarios.mjs
```

移动专项从 Git 对象 `9e5682a` 取得同一地址、同一合成档的基线 HTML。预览与注入仅用于本地测试上下文。它在 Chrome 的 320、375、390、430px 触控视口验证长名字、筛选、训练保存、弹层与关闭后焦点；在横屏、平板和桌面验证导航与操作；在注入 CSS 安全区的视口核对布局。旧赛事专项继续验证首轮出局、十六强、冠军、三局列对齐及历史状态。新证据位于 `.artifacts/stage322/`。`SD322_BASELINE_ONLY=1` 可独立采集改动前的走查，完整前后比较使用默认命令。需要包含该基线的 Git 检出。

浏览器性能从高频导航按同一路线重建页面，同一路线预热一次后保留五轮原始样本。长任务记录包含预热。训练单独记录一次点击的处理耗时和主档写入，阈值与本机限制见阶段报告。安全区注入及桌面 Chrome 触控视口用于自动回归。实体 iPhone、Android、Safari 与 PWA 全屏实际遮挡继续按人工脚本复验。

## 正式 V3.1.1 发布候选

保持常规 107 项回归。`node --test tests/release-scenarios.mjs` 使用 `a302871` 的正式 V3.1.0 Git 对象作为起点，演练 HTML 与 worker 不同步、保存后刷新、旧比赛续玩、待赛项目整项模拟、混用标签、离线语音和以 V3.1.2 标记回退。证据位于 `.artifacts/release-v311/upgrade/`，临时 HTTPS 服务器与浏览器配置独立于线上。V3.1.0 的历史演练及其工具可在 `a7547e7` 查阅。
