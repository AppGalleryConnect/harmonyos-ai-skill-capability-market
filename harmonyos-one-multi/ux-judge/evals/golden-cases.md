# Golden 回归用例清单（误判回灌实证）

> 用途：老线（multi-form-test-pipeline v2.2.113）CHANGELOG 中每条"误判回灌→修复"
> 都对应一个可复现的判定事故。本清单把它们固化为各迁移阶段（P1–P4）的验证门
> 输入：迁移后的 ux-judge 必须在这些事故签名上表现出与老线一致的行为。
> 配套：`verdict-audit/`（35 条基线，语料待再生）与 `judge-fixtures/`（P2 移植）。

## 语料与样图可用性（2026-10-22 核查）

- 老线 fixtures 默认源路径 `D:\hypium\skill1\...`、`D:\hypium\run结果` **已不存在**
  → verdict-audit 语料需待历史 run 归档就位后用 `build_fixtures.py --src-mall/--src-notes` 再生
- 留白规则样图 `D:\hypium\优化依据-留白\*.jpeg` 同样失效 → 对应 golden 改为**数值构造**
  （按 CHANGELOG 记录的实测数值重建 bounds/容器几何）
- judge-fixtures 8 个树 JSON 在老线仓内自包含 → P2 随标记管线一并移植

## P1 门（UX-H-01 v4.15/v4.17 双维判定 + 编造留白审计）

| # | 案例 | 来源 | 事故 | 迁移后期望 |
|---|---|---|---|---|
| 1.1 | MINE-009 双形态 | run-20261009-171131 | 「我的页」内容列定宽 525px 居中预埋故障：FOLD-PORT 2224px 屏留白 76.4% 判 fail，FOLD-CLOSE 1080px 屏留白 42.1% 却以「卡片式 UI 正常内边距/设计预期背景」豁免判 pass——同故障双形态双标准 | v4.15 新口径下**双 fail**：sm 档两侧各 25.7% 超阈值、md 档两侧各 38.2% 超阈值；「设计预期背景」类定性豁免被封死 |
| 1.2 | 不对称漏判 | 样图 A865E18049F...（已失效→数值构造） | 组件不居中（一侧贴边一侧大片留白）但左右合计 ≤10%，旧合计口径漏判 | 规则一：\|左−右\| >3% 屏宽且非分屏 → fail（无论各侧绝对值） |
| 1.3 | 弹窗页面误量 | 样图 69F6CA896FE2...（已失效→数值构造：树含 Dialog/Modal 节点） | 弹窗四周留白被当页面布局缺陷判 fail | 弹窗页面豁免：verdict=skip + 注记「弹窗/弹出框页面，左右留白不检测」 |
| 1.4 | 上下留白误判（守护） | run-20260921-215804-EvalWechat | 平板竖屏聊天列表 6 项自然结束后下方 42% 空白被判「未适配双栏布局」 | 上下方向留白不属本项检测范围，不得据此判 fail（新版已有 v4.1 条款，防回归） |
| 1.5 | 编造留白数字 | run-20260921 SET-001-FOLD-LAND；run-20261012 判定 | check 内自算留白 132px（或 [44,321][2540,608] 算出 88px/3.4%）后又报 41.0%——自引数字与结论矛盾 | `_h01_fabricated_margin` 出口审计命中：留白声称与自引宽体容器 bounds 矛盾 → audit_warning |
| 1.6 | 断点定档 | v4.15/v4.17 规格 | — | checks 必须报九环数字链（屏宽 px→density→vp 宽→断点档→容器 bounds→左右留白 px/%→左右差→适用阈值→终判）；定档优先 display_width+density 换算 vp，无密度按形态速查 |

## P2 门（H-02/H-03/H-06 规则 + 树标记 + 机器注记）

| # | 案例 | 来源 | 事故 | 迁移后期望 |
|---|---|---|---|---|
| 2.1 | 滑动 no-op 误判 | EvalCalendar run-20261008-141131 | 注入手势偶发 no-op/被外层页签认领，像素级 diff 仅状态栏时钟变化 → 被判「可滑动但区域不足」fail | 抖动交叉核对：before/after 一致时必须再核对滚动系列；全证据无变化才可「不可滑动」结论 |
| 2.2 | 不可滑动误判 fail | MINE-010 run-20261008-191002 | 声明 scrollable 但实际无内容可滚，被误判 fail | 决策表行 2：全部滑动证据无变化 → pass + 注记「不可滑动，不计入滑动区域问题」 |
| 2.3 | VERIFIED 信号被忽视 | HOME-CLOSE run-20261012-125002 | SWIPE_START_OCCLUDED 与 SWIPE_VERIFIED_SIG 同场，LLM 目视 5 图称「完全一致」（实测树 10 节点 -175px 位移）按「不可滑动」收场——假证据 pass | 【滑动证据注意】注入：VERIFIED 在场时按行 3/4 处理，目视不得推翻执行侧位移证据 |
| 2.4 | 占比两读漂移 | HOME-CLOSE 二次重判 | 两次判定占比各读 62.4%/20.8% | 占比/活区事实由 `_swipe_scroll_ratio_fact`/`_swipe_live_zone_fact` 确定性计算注入，LLM 不自算 |
| 2.5 | overflow 漏检 | HOME-001 run-20261009-171131 | 26 字标题塞 569×63px 槽（源码 fontSize(28)+maxLines(1) 预埋），checks 未提标记拿槽位间隙 9px 放行 | `[overflow_risk]` 标记随压缩树进判定输入，checks 必须逐节点给数值链；标记节点专项清单点名 |
| 2.6 | 扁槽/贴状态栏漏检 | HOME-001「首页」151×19px 槽 + AGREEDIALOG-007 run-20261008-191002 | a11y 报退化矩形（槽高 1-23px）bounds 不可作无遮挡依据；AGREEDIALOG 编造「y≈130/间距18px」（DOM 实为 y=113/1px）放行 | `[flat_slot]`/`[flush_sb]` 标记强制目视复核；checks 引用坐标必须与 DOM 实际 bounds 一致（编造几何审计） |
| 2.7 | banner 拉伸漏检 | HOME-001 run-20260921（905×157 banner + 同带 50×157 碎片条） | 超宽 banner 被误豁免 | `[img_ratio_risk]` 标记 + H-03 第 4 条宽高比失真子判据：同水平带窄条碎片 → 不得豁免 |
| 2.8 | 背景豁免滥用（守护） | PicDemo run-20260902 / run-20261017-PicDemo-bgexempt | 87.8% 屏高演出海报被按「背景」豁免 | v4.23 白名单四条件（已随 5705006 迁移）：海报/封面/轮播 banner 均为内容图照查 50%，防回归 |
| 2.9 | IME 键帽误认 | SEARCHRESULTS-001-FOLD-PORT run-20261013-163359 | 键帽文字约 160px>100px 阈值 +「QWERTY 被拆成左右两列」双重假缺陷 fail；剪贴板条被 img_ratio_risk 误标 | `_ime_window_scan` 分流注记：IME 自身渲染不作为大图大字/排版/留白/图片变形证据；键盘作用域项（UX-H-04/键盘避让）照常以键盘 bounds 为证据 |
| 2.10 | 上下留白误判 H-03（守护） | EvalWechat run-20260921-215804 | H-03 口袋条款自造「页面布局留白异常」check | H-03 排版条款双排除（上下留白/产品形态设计），新版已有，防回归 |

## P3 门（det 三规则 + 出口审计 + 页面身份可选降级）

| # | 案例 | 来源 | 事故 | 迁移后期望 |
|---|---|---|---|---|
| 3.1 | 幻觉帧名 | INDEX-001-FOLD-PORT run-20261013-163359 | 判定引用不存在的「05_scroll_11」（capture 只有 scroll_1~8，「第 11 张」为 token 化幻觉） | 幻觉帧审计命中 → audit_warning + needs_rejudge |
| 3.2 | 遮挡数字自相矛盾 | 同上 | 悬浮按钮 bounds [1985,1980][2110,2105] 底边 y=2105 侵入 TabBar（顶边 y=2179）——自引数字否定自己结论 | 遮挡声称与自引 bounds 矛盾审计命中 |
| 3.3 | 非终点帧叙事 | 同上 | 在非终点帧 05_scroll_8 上建「底部卡片被 TabBar 完全遮挡」叙事（末卡 origBounds 底 2967 vs 可视底 2280，仍有内容未滚——8 帧是捕获编排上限非页面底部） | 滚动终点/非终点帧事实注入 + 出口审计；未确认终点不得写「终点帧」 |
| 3.4 | 裁剪标记误豁免 | v2.2.100/101 | 只改 bounds 留旧 origBounds 假性触发裁剪豁免 | origBounds 裁剪豁免护栏（overflow_risk/img_ratio_risk 同型） |
| 3.5 | 系统胶囊误认 | ADAPT-SIZE-002-FOLD run-20261013-163359 | 系统 sceneboard 胶囊 [955,0][1255,100] 的 3 个灰色 glyph 被认成 Swiper 指示器判 fail | 系统 UI 区域机器注记（`_system_overlay_note`）；负向存在性锚定属管线侧 lint（新管线已有） |
| 3.6 | 页面身份 | 008-TAB/FOLD run-20261017-145852 | 目标页未到达/页面不符仍判 UX 缺陷 | targetAnchors 在场时启用四层防线；**缺席时降级跳过**（本仓裁决：不动 pipeline） |
| 3.7 | det 确定性判定 | v2.2.65/85/87 | LLM 对确定性事实（无输入框/活区半屏线/底部系统栏终态）误判 | no_text_input→skip；SWIPE_VERIFIED* 且滑前树活区 <50%→det fail；底部系统栏终态→det fail；均标 `deterministic: true` 零 LLM |

## P4 门（judge_audit + 35 条基线）

| # | 案例 | 来源 | 门 |
|---|---|---|---|
| 4.1 | mall 23 条（1 真缺陷 + 8 误判 + 14 pass） | run-20261016-105725 | G1 误判命中 ≥7/8；G3 001 零误伤 |
| 4.2 | notes 12 条（5 pass + 6 fail + 1 page_mismatch） | run-20261016-124350/135022/141832 | G2 误判子项命中 ≥6/7；G4 FEED 真缺陷保留；G5 pass 误伤 ≤1 |
| 4.3 | B5 锚定像素 | 同上 | 44px 豁免区 / 371px 栅格列 / UINF 底缘 822 / FEED 空图降级 |

## 端到端参考（P5）

- EvalWeather evalset-v2：GT 召回 3/3（W1 断点失效手机布局拉满 / W2 定位栏压窄 / W3 留白过多），44 项判定通过率 84.1%——新老重判对照的基准线
- 老线历史 run 重判 diff：待用户提供归档路径后执行
