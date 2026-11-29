# 比赛画面帧协议 v1

[模板中的比赛适配器](../src/game.template.html)通过 `readCourtFrame315()` 读取当前 `match` 和播放器采样，返回 `null` 或一份冻结快照。[Canvas 渲染器](../src/court-renderer.js)消费快照与目标画布。场景描述和球员外观按比赛状态对象与俱乐部视觉输入缓存。每帧只封装当前画面、最多四位球员、当前拍和本场比分。采样器拥有步态和姿态结构，接触点等源数据经标量复制后冻结。画面可在未来时刻重读，已有快照不会随比分或播放进度变化。

## 结构

| 字段 | 语义 |
| --- | --- |
| `version` | 整数 1。渲染器验证协议版本；消除或重释已有字段时建立新版本。 |
| `coordinates` | 球场坐标以米为单位，网的地面中心为原点。沿球场长度是 `x`，横向是 `y`，向上高度是 `h`。未换边时我方位于负 `x` 半场。画面投影只在 `match.flip` 时同时翻转 `x` 与 `y`，高度保持正向。 |
| `match` | `id`、五项 `category`、`doubles`、赛前／进行中／局间／结束 `phase`、当前局序 `set`、当前分 `score`、局分 `sets`、已完赛各局 `games`、下一分发球方 `serverSide`、已提交分 `rallies`、换边状态 `flip`。下标 0 为我方，1 为对手。赛前或区间显示使用已提交比分。 |
| `phase`、`label` | 画面阶段为 `idle`、`approach`、`ready`、`serve`、`flight` 或 `result`，与上层比赛阶段独立。现有裁判等待文案由播放器只读状态导出。不由画布提交比分或触发播报。 |
| `playback` | 秒为现有相对播放时间；`seconds` 包括发球准备和末尾反应时间。就位阶段独立使用 `approachSeconds` 与 `approachDurationSeconds`。未就位时这两项为 `null`。其他字段为 `playing`、倍速 `speed`。 |
| `rally` | 有缓存回合时提供 `id`、跨局连续的一基 `number`、拍数 `events`、不含准备和反应的累计飞行秒数 `flightSeconds`。仅在结果段公开 `winner` 与 `reason`；静止且无待播放回合时整个字段为 `null`。结果段仍待引擎提交。 |
| `event` | `id`、回合内零基 `index`、`kind` 球路、`stroke` 动作规格（含 `highServe`、`flickServe`）、零基球员槽位 `actor`、可能为空的 `receiver`、`durationSeconds`、归一化标量 `progress`、事件起点 `contact` 和名义终点 `target`、`rotation` 与 `terminal`。就位、发球准备引用第 0 拍且进度为 0。分末引用最后一拍。 |
| `athletes[]` | 按我方在前排列；单双打分别为 2 或 4 人。稳定球员 `id`、`side`、`index`、姓名、球衣号、持拍手及 `handSign`（右 +1、左 −1）、就当前机位的 `facing`（右 +1、左 −1）、外观与球衣。 `position` 是采样站位，`drawPosition` 可包含双打显示避碰偏移。 |
| 球员动作 | `action` 为 `ready`、`move`、`prepare`、`contact`、`follow-through`、`reaction`；`progress` 为归一化动作进度，挥拍在 0.5 触球。移动使用步态的行程分数，分末反应使用反应包络强度。球员 `contact` 是其正在准备或完成的挥拍世界锚点，可能属于下一拍。 `pose` 是旧 Canvas 骨架的专用数据，含步态、支援与分末反应。新渲染器优先消费公共动作字段。 |
| `shuttle`、`trail`、`flight` | `shuttle` 是当前三维位置 `{x,y,h}` 或 `null`；`trail` 从较早到较晚记录采样点。 `flight` 包含旧投影下的角度（弧度）、速度（逻辑像素/秒）、颜色及动作规格，可按自身机位重新投影。 |
| `arena`、`prefs` | 场馆等级、主题、场地和原背景缓存键，以及姓名牌和拖尾开关。响应式布局不进入帧。 |

`match.id` 是从现有生涯时间、周次、生涯种子、比赛题名、项目和球员槽位派生的展示标识。同一现有比赛在存档重载和逐分替换状态对象时一致，旧档或人工复刻的完全相同上下文可重合。应用内把它当不透明字符串使用；`rally.id` 和 `event.id` 在此范围内按顺序派生，适于对齐画面证据。帧标识不写入存档，也不替代既有事件播放去重。

## 生命周期及所有权

`createCourtRenderer315()` 返回 `mount(canvas)`、`resize()`、`draw(frame)`、`dispose()`。主视图按画布节点重新挂载，退出后释放渲染器对节点、上下文和上次场景的引用。后台场馆图采用原有最多 24 张的共享缓存。 `resize()` 只补齐 900 × 490 的逻辑分辨率，CSS 管理显示尺寸，旋转保留同一个画布。 `draw(frame)` 可重复调用，未挂载或版本不支持时返回 `false`。

比赛播放器持有 RAF、倍速、临时回合、得分提交及存档。击球音与观众反馈通过 `pulse1981`；比分播报由分数提交的包装链发送。提取帧时只在就位阶段读取裁判是否仍在等待，画笔不读取全局比赛、生涯或音频状态。

## V3.2 美术消费约定

图集应关联球员外观描述、动作规格、手性、朝向和归一化进度。为关键帧记录脚底、持拍点和拍面中心，逐拍对齐 `contact` 投影，并留出双打避让的 `drawPosition` 通道。人物画质或场馆资源切换由渲染生命周期处理，沿用程序绘制作为找不到资源时的替代方案。程序化肖像可独立消费稳定外观身份；发球／触球声音继续由现有播放事件驱动。其余资产组织见 [美术与渲染](art-and-rendering.md)。
