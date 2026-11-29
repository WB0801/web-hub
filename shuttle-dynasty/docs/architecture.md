# V3.0.0 游戏机制与架构基线

本页供接手 `shuttle-dynasty/index.html` 的维护者使用。复查点固定在提交 `81d264ad874463b803238262848c61ac9456b9f1`，该 HTML 的 Git blob 为 `a1af7929111678865cd098347cd5a143c44fa034`。下文行号均指这个文件。仓库根目录也有一个 `index.html`，使用文末命令时请保留子目录名。

## V3.1.3 源码与发布层

V3.1.3 后，`src/game.template.html` 承载未抽取的经典脚本、HTML 和样式，`src/sdz250.js` 承载四个纯编解码函数。构建读取模板中的唯一插入位置，移除模块末尾的开发导出，把函数按原顺序原样插入经典脚本。构建得到的 `index.html` 是 GitHub Pages、预览、PWA 和浏览器回归共同使用的发布产物。独立模块可供 Node 工具导入，运行时仍从原经典脚本查找全局绑定。首次生成与已保留 P1＋P2 的 `e35eedb` 字节一致。

编辑应落到源码，生成文件和 SHA-256 清单由构建更新。构建检查覆盖重复插入标记、缺失或乱序的函数、异常编码、经典脚本语法及过期产物。下文所列历史调用关系按基线行号定位，新实现优先以符号搜索。渲染器和只读画面帧仍为独立设计边界。[构建规范](build.md) · [美术和渲染方案](art-and-rendering.md)

## V3.1.4A 写入边界

`saveSafety314` 在启动加载前记录两槽的预期字节。`saveStore314` 是两槽持久化的统一入口，包住旧配额策略或导入策略的每一步操作。`save()` 的返回值表示主档操作成功且未出现已知存档冲突。建队末次保存还复查两槽，失败时保留内存并提供恢复操作。`localStorage` 的偏好项沿用各自读写。版本更新仍由原 Service Worker 管理，跳转前保存必须通过存档保护。[存档规范](saves.md)

首要维护约束是**复现整条调用链**。例如，赛事页上的“推进”会经过训练、经营、排赛，再依据待赛队列选择保存或完成本周。比赛转播则在一分结束时提交状态并自动保存。直接移动页面渲染、周结算或存储函数，都可能改变比赛外的状态或 RNG 消耗顺序。

## 启动、状态与真实入口

1. HTML 在 L1005 先建立 `#app`、`#headerinfo`、`#ui271Host`、更新提示、toast 与导入控件，随即执行一个启用严格模式的经典脚本。Git 对象共 1,130,504 字节，其中内联脚本内容 946,374 字节、样式内容 183,003 字节，均按原始 LF 和 UTF-8 计算。Windows CRLF 工作副本的字节数会较大。
2. L1007–1016 定义版本、存储键、球员属性和状态。`S` 是生涯，包含 `seed`、`week`、`player`、`tournament`、`match`，成立俱乐部后含 `club`；`view` 是当前页面，`run` 保存 RAF、暂存回合与播放进度。顶层 `let/const` 通过脚本的全局词法环境访问。`window.S` 不能用于取代 `S`。
3. L1146 的 `legacy`、L1309 的 `V14BASE` 与后续闭包会捕获**赋值发生时**的函数。初始化还绑定了导入、音频交互与页面可见性事件（L1143、2196、2489–2490），安装窄屏监听（L4731–4734、4785、4838、4969–4970）和更新检查入口（L5066）。将文件顺序改成 `async` 或直接启动第二套初始化，都会改变这一过程。
4. L5280 先发布 `window.SDTest`，再 `load()`、设置恢复目标页并 `render()`。初始菜单闭包另持 `scene='menu'`（L3061–3082），所以有存档时仍先显示主菜单。“继续”调用 `menuContinue207` 进入游戏，进行中的单场、赛事队列与普通生涯有各自入口。L3119 的 `load` 会在修复当前签表后保存。
5. `render` 的基础实现（L1050）重建 `#app`，按 `view` 填充 `#main`。管理页共用 `S`，窄屏入口会替换展示或移动实际节点（L3532–3579、L4941–4970）。L1302 的渲染调用 `initClub()`，L3970 的渲染可触发排名归档和保存。读屏或做性能采样时，也应观察资金、周数、归档与种子是否变动。

## 玩法路径和模块边界

| 玩家动作或系统 | 生效入口和维护位置 | 应守住的行为 |
| --- | --- | --- |
| 从创始人开始，训练至首冠 | `createGame` L1042、1827、3079、3761；`trainWeek` L1062；`advanceWeek` L1063、1302；`startTournament` L1069、`simulateOtherRounds` L1088、`recordMatch` L1091；`needsClub240/draft240/found240` L3338–3341 | 新档从第 1 周开始，单打阶段记录训练、疲劳、能力、特性和解锁技能；夺冠并结束赛事后进入建队流程。确认队名、地区、协会及主客场颜色后，L1151 将同一创始人身份接入阵容并入账 RM18,000。 |
| 阵容、训练、招募与经营 | 五项 `CAT/CATS` L1147；`unitId/unit` L1155–1156；训练 `actualPlan16/clubTrain16` L1510–1511、2777，`edit1995/apply1995` L2752–2753；合同、转会报价、球探与签约 L1550–1780、4198–4245；`settle16` L1512 | 单打、固定搭档与混双共用真实球员 ID；训练负荷、参赛占用、受伤、员工和代言共同影响可训练天数及财务。签约还需通过协会、意愿、预算和当前赛事状态。 |
| 周推进与赛季交接 | `advanceWeek` L1302 分流；现代俱乐部走 `advanceClubWeek` L1432 → `planned14/weeklyPlan276` L4668–4673 → 训练与 `settle16` → `schedule14` L4674。待赛时 `prime14`、保存并打开赛事页；空队列或 `close14` L1428 后走 `finish14` L1771 | `S.club.cup` 的旧杯赛有单独回退。周结算检查 `life17().lastWeek`，处理 AI 发展、伤病、合同、招聘与排名有效期；第 52 周还会结转赛季、老化或退役及补人（L4621、4633、4645）。不能把一次点击等同于立即增加一周。 |
| 个人与团体赛事 | 年历 `calendarCore256` L3720；个人报名 `entries210` L1321、资格 `eligibleEntries210`；团体确认 `teamConfirm293` L5112；`weeklyPlan276/schedule14` L4668–4679；`aiPlans273` 最终实现 L4513；签表、候补及轮空处理 L4503–4573 | 团体已锁定球员先占用，本周个人资格再筛选；本队赛事进入队列，AI 赛事直接推进；不足人数可能缩编或取消。个人签表、团体对阵和不同赛事的报名阵容分别保存。轮空、实际胜场、积分与奖金有各自规则。 |
| 单打、双打及转播 | `newMatch` L1071、`makeUnitMatch` L1186；`makeRally` L1078、1293、1466、1480、1486；`awardRally` L1086、1288；`tick/skipInterval` L1117–1126、`quick14` L1427；`prepareRally` L1289、`commitRally` L1116、3669 | 比赛引擎用 `m.seed`。转播在副本上生成整分，到最后一拍才提交；跳到间歇处理尚未提交的球后继续推进。三局两胜、15 分须领先 2 分、21 分封顶，决胜局一方先到 8 分时换边。双打另记四人的实际体能、发球位置和统计。 |
| 世界模拟、排名及球员史 | `world14` L1394；`expand270` L4272、`installHistory271` L4379；`aiContext273` L4409、`aiDevelopment275`、`aiWeek17` L4621；`rankingDetail220` L1333、`rank14` L1402、`worldRanks260/recordRanks260` L3932–3943；`captureMatch259` L3886、`appendUnique297` L5225 | 建队时从早期世界扩至 120 支 AI 队、标准每队 10 人，玩家队另计。老档用 `world270/history271/historyArchive272` 等标记判断扩容和前史。每周五个项目的世界排名及峰值档案、H2H 与奖牌均有独立生命周期；轮换战报不是唯一历史来源。 |
| 页面、比赛画面、声效及系统接口 | 菜单 L3061–3082；共享详情层 L3349–3393；战术 L2637–2726；音频、音乐和报分 L2069–2490；窄屏壳 L4706–4997；按赛事报名 L5069–5196 | 保留 HTML 内联调用的全局处理器、详情层焦点及唯一控件 ID、现有 Canvas/记分牌节点、声音解锁手势和页面隐藏时的暂停清理。展示与领域逻辑有明确的输出契约，但当前通过共享对象和函数名连接。 |

## 覆盖链盘点

按文末的 AST 口径，脚本最外层有 **894 个函数声明，894 个名称**。在初始化语句和直接调用的函数表达式中，有 **253 处对这些名称的赋值，涉及 112 个名称**。这些是代码位置数；条件分支、替换式赋值和提前返回决定每次动作真正经过哪些层。内部函数、延迟事件回调、`window.foo`、对象属性与声明为变量的箭头函数均不计入这一组。整个脚本含 1,006 个函数声明，差额为嵌套声明。L5280 的诊断对象写有 286 项，`visible230` 重复一次，运行时得到 285 个不同键。

| 绑定 | 初始行 → 后续赋值行，按脚本顺序 | 维护含义 |
| --- | --- | --- |
| `render` | 1050 → 1302、1800、1831、1861、1877、2862、2917、2976、3008、3042、3082、3393、3427、3464、3529、3636、3659、3661、3928、3970、4018、4701、4728、4780、4837、4938、4963、4997、5065 | 共 29 次。L3082 可以在菜单、创建或建队页提前返回；最后一个函数只追加更新提示。 |
| `settingsPage` | 1139 → 1303、1451、1475、1528、1781、1807、1832、3081、3393、3697、4723、5064 | 共 12 次。旧版说明文字可能被后续层替换，检查最终 DOM 才能确定用户看到什么。 |
| `initClub` | 1151 → 1395、1496、1541、3321、4245、4297、4404 | 建队、世界、经营、生涯、国家、扩容和前史先后接入。多个步骤会保存；已有世界与忙碌赛事走不同分支。 |
| `makeRally` / `awardRally` | 1078 → 1293、1466、1480、1486 / 1086 → 1288 | 基础单打、单双打选择、击球区域分析、个人统计和轮转叠加。跳过中间层可产生看似合法的比分，同时丢失战报数据。 |
| `sampleVisual` | 1127 → 1941、1977、2010、2047、2492、2561、3696 | 球员动作、搭档支持、羽球轨迹与赛前走位属同一采样链；需同时检查正常播放、换边、跳过与恢复。 |
| `schedule14` / `aiPlans273` | 1429 → 4500、4674 / 4459 → 4513 | L4500 将 `schedule14` 指向 `schedule273`，L4674 再整体替换。当前团体优先占用见 L4668 和 L4675。 |
| `save` / `load` / `migrate` | 1041 → 1822、3059、3968、4689 / 1041 → 1823、3119 / 1026 → 3744、3885、4148、5138 | 当前 `save` 直接实现持久化。L3059 的 `compactHistory` 曾被 L3968 通过旧函数调用，L4689 的最终版本没有调用它。合并时要以当前输出为基准，重新接上压缩旧战报应作为单独的行为变更。 |

`save` 是“后面的代码覆盖了什么”的典型反例：只看 `installRC205` 的注释会高估当前节省的空间；删除所有旧定义又会截断 `legacy` 与 `BASE*` 闭包仍在调用的实现。按功能拆分前，应为目标符号记录初版、捕获位置、每个替换、最终消费者四项。对 `window.managerCalendar200` 这类属性赋值另查 L2814、2833、3648。

## 性能风险与复现条件

| 优先级 | 证据及触发动作 | 建议采集 |
| --- | --- | --- |
| 高：每分的同步保存 | `commitRally` 在每一分结束时调用 `save`（L1116、3669）。最终实现 L4689–4698 将整份生涯转 JSON，做 UTF-8 计数、`pack250` 和同步写入。超过 100,000 个 UTF-16 代码单元后，L1819 的压缩路径再次编码字节。 | 用同一俱乐部档录制完整一局，分别标记回合生成、提交、编码、压缩和主档写入；记录 P50/P95 与最长帧、原文/压缩长度。逐分刷新页面检查已提交比分、发球方与种子。 |
| 高：建队首入与周结算 | `initClub` 经 L4297、4404 同步扩容及生成前史；`simulateWorld271` 按赛历模拟，`aiWeek17` L4621 遍历全体 AI 球员，`worldRanks260` L3932 每次对五项分别取排名并排序。`lastWeek` 和扩容标记能跳过部分重复工作。 | 分开测第一次确认建队、同周再次进入、普通周、赛事周与第 52 周结算。记录 AI 队/人、赛事、排名记录数以及主档写入次数。 |
| 中：整页渲染、重复 DOM 后处理 | L1050 换掉 `#app` 后各层按视图查找、重排元素，手机比赛页会移动真实记分牌。视口变化、详情层、转播动画又有独立入口。 | 浏览器用相同旧档录制导航、横竖屏切换和完整一分；区分脚本、样式/布局、绘制，检查 DOM ID、焦点、监听器和 RAF 数量。不能把 29 个赋值点当成 29 次整页重建。 |
| 中：冷启动传输与解析 | Git 中内联脚本约 946 KB，L3234 的 `FLAGS255` 单行占 160,304 UTF-8 字节。首页、管理和比赛共享这段源。L5224–5229 已用基于数组身份的 WeakMap + Set 对同一归档数组做去重。 | 分别记录冷缓存与热缓存的实际传输字节和解析时间。优化归档时覆盖同长度替换元素的情形；原缓存按数组身份及长度判定是否重建。 |

### 已复核的固定样本

Node 24.22.3，在当前 Windows 工作机上的三个独立 JS VM 上下文中，使用内存键值存储，禁用渲染及 toast。创始人种子 12345、固定创建日期，构造第 1 周首冠后直接调用 `found240`。模拟世界使用原游戏代码，绕过了取得首冠的操作。三个样本都得到 120 队、1,200 人、1,068 个排名键，生涯 JSON 长 5,673,438、主档值长 644,211（均为 UTF-16 代码单元）。单次建队调用含 8 次 `setItem`；马上再次 `initClub()` 为 0 次写入。建队耗时 1,299 / 1,178 / 1,177 ms，同周再次初始化 3 / 4 / 3 ms，单独调用一次 `save()` 耗时 271 / 257 / 258 ms。浏览器磁盘配额、实际 DOM、画面帧率及移动设备耗时须由对应环境测量。

同一引擎在无生涯状态下，固定四名球员、比赛种子和战术默认值，连续重放两次均得到下表。比赛归档前另比较 `m.stats`、`memberStats`、体能及 `m.seed`，可发现“比分相同但随机流或统计偏移”的回归。

| 模式 | 球员/球队 | 分局比分 | 总分数 / 总拍数 | 终局种子 |
| --- | --- | --- | --- | --- |
| 单打 | a 对 b | 15–9、12–15、15–11 | 77 / 677 | 3650837696 |
| 混双 | a+c 对 b+d，两组默契均为 50 | 10–15、12–15 | 52 / 433 | 1294438753 |

## 分段迁移与回退

### V3.1.5A 比赛绘制边界

`tick` 继续拥有时间、播放事件及分数提交。 `drawCourt` 适配当前画布和文字，向 Canvas 渲染器传递 v1 只读帧。场馆解析、球衣颜色、外观和裁判等待在适配层完成；运动采样沿用历史包装。画笔和缓存位于独立 Canvas 源码，共用原有骨架、轨迹几何及场馆色板。在经典脚本末尾装入模块并启动游戏。设备旋转仅更新布局和画布尺寸约束，离开画面清除挂载引用。独立渲染器可以替换这个消费端；音频与主档沿用比赛动作入口。[帧协议与构建边界](render-frame.md) · [调用审计](stage315-report.md)

每一步单独形成可回退的变更。基线版本仍由同一路径提供，使用临时浏览器配置或测试副本导入旧档。固定日期与种子，记录操作前后 JSON、页面目标、队列和完整比赛末态，保留原档与上一版应用文件。

| 顺序 | 最小迁移单位 | 合并条件与停止信号 |
| --- | --- | --- |
| 1 | 从无副作用的常量与纯计算开始，例如比分展示、固定表和不读 `S` 的计算；在原位置保留相同的经典脚本绑定。先移一个域并按依赖顺序加载。 | 空档、已有生涯和进行中赛事均能从原菜单进入；`SDTest` 对外键名、模板调用函数均可解析；两个固定比赛样本逐项相同。出现未定义名、未初始化访问或离线入口缺文件，即撤回该次资源及加载调整。 |
| 2 | 拆出菜单、管理页和 Canvas/音频展示。先在原调用顺序委托给新实现；用显式入口管理事件、RAF 与页面销毁。保留内联 HTML 使用的全局动作适配器。 | 桌面/窄屏在同一比赛旋转、暂停、跳过、返回再继续；校验单个记分牌与 Canvas、一个活跃 RAF、详情层焦点和语音解锁。仅浏览或切换展示时，与旧版走相同步骤后比对生涯与种子。 |
| 3 | 对比赛引擎先提取显式 `m`、随机源和返回事件；保留“临时生成一分 → 显示 → 提交”边界。随后提取训练、报名、周推进、历史及经营，各自保留一次提交入口。 | 相同输入验证逐分比分、局间和决胜局 8 分换边、双方体能与统计、最终 RNG；覆盖候补、轮空、确认团体抢占同周个人赛、忙碌时重复推进和跨年。比对现金/账本、阵容 ID、赛后队列、积分、奖牌、H2H 与周号。任何差异均先撤回当前域委托，再按同一输入复现。 |
| 4 | 最后分离 `migrate/load/save` 与应用启动；将排行快照、世界初始化的变更显式放回原动作边界。若需要延迟或合并写入，以独立变更评审，保留提交点和恢复语义。 | 导入、导出、启动、每分后刷新、主档损坏/空间不足恢复、忙碌与空闲跨周均能读取；连续初始化无二次扩容或重复发奖。加载和压缩耗时在相同设备上复测。数据形状或键发生变化时，先验证旧版能读回回退用样本，再决定上线。 |

回退演练使用**上一版完整应用资源与同一测试档**。先保存故障现场的导出和版本信息，再在隔离配置里还原旧入口并重放失败操作。页面、脚本、样式和离线资源属于同一发布单元。发现新版档案含旧版无法识别的字段语义时，恢复事先导出的对应基线副本并核对周次、赛事和资金；不要用覆盖用户原档来验证可逆性。

## 复核命令

下列两个 PowerShell 片段从仓库根目录运行，只读取 HTML；第二段使用内存存储。第一个依赖 Node 24 随附的 Acorn 内部路径，其他 Node 发行版可用 Acorn 8 对同一源和遍历规则复算。

```powershell
@'
const fs = require('node:fs');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const html = fs.readFileSync('shuttle-dynasty/index.html', 'utf8');
const match = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(html);
const offset = html.slice(0, match.index).split('\n').length - 1;
const tree = acorn.parse(match[1], {ecmaVersion:'latest', locations:true});
const declared = tree.body.filter(n => n.type === 'FunctionDeclaration');
const names = new Set(declared.map(n => n.id.name)), assigned = new Map();
function visit(n) {
  if (!n?.type) return;
  if (n.type === 'CallExpression' &&
      ['FunctionExpression', 'ArrowFunctionExpression'].includes(n.callee.type)) {
    visit(n.callee.body);
    return;
  }
  if (['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(n.type)) return;
  if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && names.has(n.left.name)) {
    if (!assigned.has(n.left.name)) assigned.set(n.left.name, []);
    assigned.get(n.left.name).push(n.loc.start.line + offset);
  }
  for (const child of Object.values(n)) {
    if (Array.isArray(child)) child.forEach(visit);
    else if (child?.type) visit(child);
  }
}
visit(tree);
console.log(declared.length, names.size, assigned.size, [...assigned.values()].flat().length);
console.table([...assigned].map(([name, lines]) => ({name, count:lines.length, lines:lines.join(',')}))
  .sort((a,b) => b.count-a.count));
'@ | node --expose-internals -
```

第二段执行原脚本全部声明与安装代码，仅略过末尾的真实页面启动 `if(load()) … render()`。比赛使用发布时捕获的 `SDTest` 函数；随后在独立运行时中设置测试生涯并关闭渲染。定时结果会随机器、JIT 与后台负载变化。

```powershell
@'
const fs = require('node:fs'), vm = require('node:vm');
const {performance} = require('node:perf_hooks');
const html = fs.readFileSync('shuttle-dynasty/index.html','utf8');
const script = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(html)[1];
const end = script.lastIndexOf('if(load()){view=');
if (end < 0) throw Error('启动位置已变更，请重新核对');
function sandbox() {
  const data = new Map();
  const ctx = {
    document:{getElementById(){return {}},querySelector(){return null},addEventListener(){}},
    navigator:{}, matchMedia(){return {matches:false,addEventListener(){}}}, addEventListener(){},
    localStorage:{writes:0, getItem(k){return data.get(k)??null},
      setItem(k,s){this.writes++;data.set(k,s)}, removeItem(k){data.delete(k)}},
    console, performance, TextEncoder, TextDecoder, structuredClone, URL, Blob, atob, btoa
  };
  ctx.window=ctx;
  vm.createContext(ctx);
  vm.runInContext(script.slice(0,end),ctx);
  return ctx;
}
const game = sandbox().SDTest;
const make = (id,gender,style,seed) => game.makePlayer(id,gender,20,'右手',style,60,game.rng(seed),id);
const a=make('a','男','attack',1), b=make('b','男','defense',2);
const c=make('c','女','balanced',3), d=make('d','女','control',4);
for (let i=0; i<2; i++) {
  const ms=game.autoMatch(a,b,12345);
  const xd=game.simulateUnit(game.unit('XD',[a,c],50,'my'),game.unit('XD',[b,d],50,'ai'),12345);
  for (const m of [ms,xd]) console.log(JSON.stringify([m.games,m.rallies,m.totalShots,m.seed]));
}
for (let i=0; i<3; i++) {
  const ctx=sandbox();
  console.log(vm.runInContext(`
    render=()=>{}; notify=()=>{};
    BASE19.createGame({name:"Fixture",gender:"男",age:20,style:"attack",hand:"右手",
      country:"MAS",region:"KL"},12345);
    S.created="2025-01-01T00:00:00.000Z"; S.champion=true; S.trophies=1;
    draft240().short="QA";
    let before=localStorage.writes, start=performance.now();
    let founded=found240(), done=performance.now(), writes=localStorage.writes-before;
    before=localStorage.writes; initClub();
    let repeat=performance.now(), repeatWrites=localStorage.writes-before;
    let raw=JSON.stringify(S), saveStart=performance.now(); save(); let saveEnd=performance.now();
    ({founded,teams:cp14().teams.length,athletes:cp14().teams.reduce((n,t)=>n+t.roster.length,0),
      ranks:Object.keys(cp14().rank).length,rawChars:raw.length,packedChars:localStorage.getItem(KEY).length,
      writes,repeatWrites,ms:[done-start,repeat-done,saveEnd-saveStart].map(Math.round)})
  `,ctx));
}
'@ | node -
```
