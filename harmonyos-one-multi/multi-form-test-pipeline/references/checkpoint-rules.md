# checkpoint 判定规则总则

本文件是一多适配测试用例 checkpoint 的**总则**，适用于所有域。各域的具体判据在 `domain-checkpoints/*.md`。总则管「checkpoint 怎么写才算合格」，域分册管「这个域要检查什么、看到什么算通过」。

> 这套规则由项目域知识（`hm-service-agent/skills/harmonyos-one-multi/harmonyos-ui-multi/domains/*.md`）提炼，当前为自主生成版本，可独立迭代。当你发现新的适配症状或判据，直接补进对应域分册，不必改 SKILL.md。

---

## 核心原则：可观测验证

一多适配的 checkpoint 必须描述**用户/工具能在屏幕上看到或测到的事实**，不描述内部实现。

这是本 Skill 最容易翻车的地方：一多适配的「正确」很隐蔽--手机上全宽、平板上居中限宽都是对的。如果 checkpoint 写「布局正常显示」「适配正确」，它就永远通过，毫无测试价值。规则是把隐蔽的「正确」翻译成**可见的判据**。

| 规则 | 说明 |
|---|---|
| 含预期状态/数据/可见元素 | checkpoint 必须有具体的可见结果（列数、留白位置、滚动条位置、断点状态值），不能只写「展示正确」 |
| ≥15 字 | 短于 15 字的 checkpoint 几乎都是笼统的，要补具体预期 |
| 不描述内部实现 | 验证「列表显示 3 列」，不验证「lanes 等于 3」--后者是代码审查不是 UI 验证 |
| 绑定根因 | 每条 checkpoint 背后对应修改项的 rootCause，测的就是这个根因是否被修复 |

---

## checkpoint 的三要素结构

一条合格的一多 checkpoint 通常含三部分（可合并成一句）：

1. **形态/断点条件**：在什么形态或断点下（lg+ 断点 / 平板横屏 / DPI 调大后）
2. **可见对象**：看哪个元素（景点列表 / 标题栏 / 滚动条 / 详情内容区）
3. **预期判据**：看到什么算通过（3 列居中 / 全宽贴左上 / 随内容收窄不贴边 / 居中限宽两侧留白对称）

**对照示例**：

| ❌ 笼统（永远通过） | ✅ 可观测（含三要素） |
|---|---|
| 景点列表适配正常 | lg+ 断点下景点列表切换为 3 列、内容居中、滚动条随内容收窄不贴屏幕边 |
| 详情页布局正确 | lg+ 详情内容居中限宽(span8/12 offset2)，标题栏与返回箭头全宽贴左上 |
| 首页适配良好 | lg+ 首页内容居中限宽、两侧留白对称；sm/md 接近全宽 |
| 断点工作正常 | 拉伸窗口宽度跨 md↔lg 时断点状态正确切换；改系统显示大小后断点刷新 |
| 平板可安装 | 工程全部模块 deviceTypes 含 tablet，平板上可安装并启动入口页 |

### 被测区域与滚动位置必须明确

完整性、遮挡、组件存在性判据必须说明检查哪个区域、处于什么操作状态。可滚动列表底缘露出半张卡片，不等于卡片被遮挡；当前视口或布局树中没有组件，也不等于组件不存在。

| 不完整的判据 | 明确的检查语境 |
|---|---|
| 卡片完整显示 | 滚动至商品列表区域，检查完全进入视口的卡片标题与价格；末项完整性另在确认滚动终点后检查 |
| 宫格保持4列 | 展开态滚动至饮食计算区域后，该区域宫格保持4列 |
| 内容保持可见 | 切换形态后滚动至详情正文区域，正文可见且未被固定底栏覆盖 |

采集点description必须写明真实操作时刻和被测区域，检测项通过evidence显式引用。首屏已覆盖目标时不强制滚动；需要滚动时先到达并验证目标，再采集。未找到组件时记录证据不足，不能仅凭“树中没文字”认定应用缺陷。只有实际确认终点时才能写“终点帧”，达到滚动次数上限不能冒充到达终点。

### 负向存在性检查必须带容器锚点（v2.2.99）

「无指示器」「指示器圆点关闭」「无 XX 圆点」类**负向存在性**子句必须与容器/组件锚点写在**同一子句**内（按 ，。；、 分隔的子句级），否则进判定后目标形状会全截图猎取——系统胶囊/状态栏 glyph 会被误认成应用元素（run-20261013-163359 ADAPT-SIZE-002-FOLD 误判回灌：复合检查点被逐意图拆分后「指示器圆点关闭」子句丢失 Banner 语境，顶部 sceneboard 胶囊 [955,0][1255,100] 的 3 个灰色 glyph 被认成 Swiper 默认指示器判 fail，confidence 0.95）。

| ❌ 无锚（子句丢语境） | ✅ 锚定（证据天然有界） |
|---|---|
| …边缘露出约 12vp，无指示器 | …边缘露出约 12vp，Banner 轮播容器内无指示器圆点 |
| 指示器圆点关闭 | Swiper 容器内指示器圆点关闭（不渲染） |

> **机械拦截**：`scenario_coverage_lint.py` 硬违规 `unanchored_negative_check`（子句命中负向存在性词表且无 Swiper/轮播/容器/banner/组件内/区域内/TabBar/导航栏/列表/网格 锚点词）。判定侧规则和证据注记由任务指定的独立UX Skill维护，一多不复制其内部实现。

---

## 禁止话术清单

下列词汇在 checkpoint 中**禁止单独作为判据**（可作辅助词但不能是全部）：

- 展示正确、功能正常、内容完整渲染、字段信息齐全、对应区块完整渲染、正常显示
- 数据一致、显示无误、渲染正确、信息匹配、页面正常、交互响应、内容同步
- 默认加载完成、加载成功、显示正常、响应正常
- 适配正确、布局正确、适配正常、适配良好、一多正常
- **比例协调、宽度合理、内容密度合理、布局协调、视觉协调、不变形**（无数值时的笼统填词，v2.3 新增）
- **硬编码、写死、固定值、硬性、硬性编码、写死值**（代码实现层词汇，非屏幕可观测事实，v2.7 新增）——"硬编码"是代码审查概念，harmonyrun 执行 agent 无 hdc shell / 应用侧 API 工具，判定只看屏幕可见特征，"是不是硬编码的"不可观测

自检：逐用例扫描 checkpoint，命中以上词且无具体判据的，补具体预期或重写。

> **机械拦截**：`assets/checkpoint_source_lint.py` 会对上述清单做正则扫描（阶段 2 写盘后、阶段 3 前），命中即标 `compliance=unknown`。人工自检不可靠时，脚本兜底。

---

## 形态/断点条件写作规范

一多 checkpoint 必须显式标注形态或断点条件，因为同一个页面在不同形态下「正确」长不一样。

| 条件类型 | 写法 | 示例 |
|---|---|---|
| 断点条件 | `{断点}+ 断点下...` | lg+ 断点下景点列表 3 列 |
| 形态条件 | `{形态} 下...` | 平板横屏下详情内容居中限宽 |
| 状态切换条件 | `{触发} 后...` | 形态切换（折叠/展开/旋转）后断点刷新 |
| 对比条件 | `{A}；{B}` | lg+ 居中限宽两侧留白对称；sm/md 接近全宽 |

> 对比条件尤其重要：一多适配的核心是「不同形态有不同正确表现」。一个 checkpoint 同时写两个形态的预期，比拆成两条更能体现适配意图。

---

## checkpoint 与修改项的绑定

每条 checkpoint 必须能回答：**它在验证哪个修改项的哪个根因是否被修复**。

| 修改项 rootCause 类型 | checkpoint 验证什么 |
|---|---|
| 限宽层位置错 | 收窄后滚动条/容器是否随内容收窄（不贴边=对，贴边=错） |
| value 数组偏离 | 跨断点时是否触发对应档位列数/限宽（lg+ 是否生效） |
| 断点单一事实源 | 形态切换（折叠/旋转）跨断点后状态是否正确切换刷新 |
| deviceTypes 遗漏 | 目标形态设备能否安装启动 |

如果一条 checkpoint 无法对应到 rootCause，它大概率是在测无关功能，应删除或归并。

---

## 检测范围上限（v2.8）

ADAPT 用例的检测范围**只覆盖 issue 声明的修改内容**：检查点、expected_result、prompt 三处一律以 issue 声明的修改对象（含 `verification.check` 的验证意图）为界，**不得为 issue 未声明修改的元素、区域或行为新增检测项、兜底检查点或 prompt 附加判据**。

> 实证回灌（run-20261026-224536 ADAPT-B01-UI-002-MD）：issue 只声明手势条/状态栏的修改，判定 fail 却混入「卡片被页签栏遮挡」——兜底检查点与 prompt 夹带把范围外内容带进判定。范围上限从生成源头堵此通道。

**边界口径**（以下不受本节限制）：

| 场景 | 原因 |
|---|---|
| `compliance=unknown` 的功能可用性降级（页面加载/核心交互/导航） | 执行前提验证，非检测范围扩张 |
| 执行侧页面身份确认（进入目标页、验证锚点与登录条件） | 执行动作，不产出判定判据 |
| 范围外页面异常 | 上报归 Health 通道（整页巡查职责）——ADAPT 不因「顺便看到」扩测，是分工不是漏检 |

**与「checkpoint 与修改项的绑定」的关系**：绑定节管**向下溯源**（每条 checkpoint 必须能对应到修改项）；本节管**向上封顶**（全部 checkpoint 合计不得超出 issue 声明范围）。同时成立：范围内的每条要可溯源，范围外的能溯源也不收。

---

## 自检清单（生成后强制）

写盘前逐项检查：

- [ ] 每个 checkpoint ≥15 字
- [ ] 每个 checkpoint 含形态/断点条件 + 可见对象 + 预期判据
- [ ] 无禁止话术单独作判据
- [ ] 每条 checkpoint 可溯源到 issueId 的 rootCause/proposal
- [ ] 检测项全部落在 issue 声明的修改内容范围内（无范围外兜底检查点）
- [ ] 设备类型覆盖：测试点生成的用例覆盖 issue.targetForms 全部设备类型

---

## 判据来源纪律

checkpoint 的预期判据（"看到什么算对/错"）必须来自独立于被测代码的规范来源，禁止从 `decisions.json` 的代码改述字段（`proposal`/`rootCause`/`afterParams`/`changeSummary`）直接取值——这些是被测对象自述，直接抄等于"自证"。

> **`verification.check` 的定位（v2.7 修订）**：check 是开发者声明的"测什么"（验证意图），**不是**被测代码改述。xlsx 检测项的判定标准里大量出现"按产品声明"（如 UX-06-04 列数、UX-06-10 Swiper 项数），意味着具体数值本就授权取自开发者声明——即 `verification.check`。故 check 是 xlsx 未命中时的**合法第二来源**（不再降级为 unknown），仅 `proposal`/`rootCause`/`afterParams`/`changeSummary` 仍是禁源（反例值防线）。

**来源优先级链**（v2.7 修订，两级来源）：

1. `domain-checkpoints/ux-detection-items.json`（来源：一多适配材料.xlsx，85 条检测项）的"判定标准"列 + "阈值编号"列——**第一优先**。域分册 .md 文件中标注了 xlsx 检测项 ID（如 `[UX-06-01]`），通过 ID 在 ux-detection-items.json 中查到判定标准
2. `decisions.json` 的 `verification.check`——**第二来源（合法兜底）**：当测试点未命中任何 xlsx 检测项（`uxItemIds` 为空）时启用。check 承载开发者声明的目标数值（如 180vp 边距、单/双列、1/2 张 banner），xlsx 授权"按产品声明"即取自此
3. `device-matrix.md` 的设备尺寸与断点基准（辅助）
4. 两级来源都不可用时标注 `compliance=unknown`，只验功能可用性（页面加载/核心交互/导航），不套用数值阈值

**命中逻辑**（v2.7 修订，v5.2 强制化）：
- issue.domain + verification.check 关键词 → 匹配 ux-detection-items.json 中的检测项
- **【强制】必须先逐条遍历** ux-detection-items.json 中 domain 对应分类的全部检测项，不可跳过任何一条
- **命中**（`uxItemIds` 非空）→ checkpoint/expected_result **必须**取 xlsx 判定标准填充；此时若反而照抄 check 文本，`assets/checkpoint_source_lint.py` ③ 仍判复制违规（有 xlsx 标准却偷懒抄 check）
- **未命中**（`uxItemIds` 为空）→ **必须记录遍历过的检测项 ID 列表和未命中原因**，证明确实完整遍历过，才可使用 `verification.check` 填充作合法第二来源；**lint ③ 跳过对 check 的相似度比对**（避免"用 check 兜底却被判复制"死循环）。此时若 check 含可观测数值（vp/列/格/TH/%）→ `compliance=ok` 计入通过率；若 check 无可观测数值（如"无崩溃白屏"）→ ② 仍判 `compliance=unknown`（诚实降级，是判据本身不可观测，非来源问题）

> **限定从句引用与 ③ 相似度共存（v2.2.60 ⑦ 配套）**：xlsx 判据带条件限定从句（如 UX-06-01「sm 4 / md 8 / lg 12 列（GridRow 默认；工程自定义 breakpoints 时按声明值）」）时，checkpoint/expected **必须保留限定词**（默认/声明/自定义——lint ⑦ 软告警核查）；从句可整句嵌入自译句式，③ 是整字段字符 bigram Jaccard，短从句引用不会单独推高相似度（run-20261008-152351 TAB/FOLD 终版同时满足 ③ 阈值与 ⑦ 保留的实证）。**禁止为压 ③ 相似度而删限定语**——那是把"防自证"做成"丢判据"，两规则的可行域是"自译句式 + 原样嵌入从句"，不是"删到不像"。
- **禁止跳过第一来源直接使用第二来源**：`uxItemIds` 为空且未标 `compliance=unknown` 属于禁止态——说明未遍历 xlsx 检测项就直接使用了 verification.check

**禁止来源**（以下字段禁止直接作为 checkpoint **或 expected_result** 的判据来源；**`verification.check` 不在此列，见上节定位**）：
- `decisions.json` 的 `proposal`（修改方案描述）
- `decisions.json` 的 `afterParams` / `changeSummary`（修改后参数/变更摘要）
- `decisions.json` 的 `rootCause`（根因描述，是问题陈述非预期结果；其数值是被测代码的**反例值**）

> **expected_result 同等适用禁止来源**（v2.4 新增；v2.7 收窄）：expected_result 是阶段 3 LLM 判定的预期判据来源（透传进 case.json detectionItems 的 expected，与 checkpoints 一起组成判定意图），语义上就是"预期判据"。若 expected_result 抄自 `proposal`/`rootCause`/`afterParams`/`changeSummary`，测试即"自证"。`assets/checkpoint_source_lint.py` 对 expected_result 做更严检查（阈值 0.5 + 硬违规）。**v2.7 起 `verification.check` 解禁**：未命中 xlsx 时 expected_result 可取 check，lint ③ 不再对此比对。

> `verification.check` 给的是"测什么"（验证意图，含开发者声明的目标数值），xlsx 检测项给的是"怎么判通过/失败"（可观测判据 + 部分硬阈值如 5px 容差、0.4/0.6 占比）。命中 xlsx 时必须用 xlsx 判定标准；未命中时 check 作合法第二来源（合规，不再强制 unknown），由 ② 判据可观测性决定 ok/unknown。

### expected_result 生成顺序约束（v2.6 根因修复）

expected_result 和 checkpoint 的**生成顺序**决定了是否触发禁止话术——先写语义句再检查禁止词，容易用"不变形""宽度合理"等自然语言填词；先取域分册数值再构造句子，自然不会用到这些词。

**强制顺序**（不可反过来了）：

1. **先取数值**：从域分册提取该断点/形态下的具体数值（span/offset/列数/vp/%/倍率）
2. **用数值构造句**：用数值 + 域分册判定动词（交集/侵入/收窄/切换/占比）构造 expected_result
3. **最后检查禁止词**：扫一遍是否命中禁止话术清单，命中则说明第 1-2 步未取到足够数值，需回补而非替换同义词

**反面模式**（先写语义句再替换禁止词）：
```
✗ 先写："图片 aspectRatio(1) 正方形不变形"  ← "不变形"是自然语言填词
✗ 再改："图片 aspectRatio(1) 正方形保持比例"  ← 仍是同义词替换，无数值
✓ 正确："图片 aspectRatio(1) 约束宽高比 1:1，objectFit Cover 保持原始比例不裁切"  ← 从域分册取数值
```

> 当域分册对该场景无数值可取时（如 deviceTypes 声明类、纯功能冒烟类），应直接标 `compliance=unknown` 降级，不要用禁止话术填充——无数值时诚实标 unknown > 用笼统话术假装在测。

### 域分册数值硬约束（ADAPT 用例强制）

每个 ADAPT checkpoint/expected_result 必须满足以下**二选一**，不存在第三态：

| 条件 | 要求 | compliance |
|---|---|---|
| **A. 含域分册数值** | checkpoint 含「形态条件 + 可见对象 + 域分册数值判据」三要素，数值取自 ruleIds 对应域分册节（如 D03-03 的 span8/offset2、D03-01 的 4/8/12 栅格、断点 600/840vp） | `ok` |
| **B. 标 unknown** | 官方未覆盖该场景 → 标 `compliance=unknown`，降级为"只验功能可用性"（页面加载/核心交互/导航） | `unknown` |

**禁止态**（不允许出现）：
- checkpoint 既无数值又未标 unknown，用"比例协调 / 宽度合理 / 布局协调 / 视觉协调 / 不变形"等笼统话术填充——这类判据永远通过，无测试价值
- 直接抄 `verification.check` 原文作为 checkpoint（词级相似度 >0.6），未做域分册翻译

> **为什么必须二选一**：有真数值的判据能确定性判通过/失败（"3 列"可数）；无数值时诚实标 unknown 做功能冒烟，结果可信（无结论 > 假通过）。中间态（笼统话术）是最坏的——看起来在测，实际永远通过。`assets/checkpoint_source_lint.py` 机械强制此规则。

### 反例值禁止（v2.7 新增）

issue 的 `rootCause` / `proposal` / `afterParams` 里描述的"被测代码当前的错误数值"（如硬编码的 72vp / 104vp / 328vp / 215vp / 258vp）称为**反例值**。反例值是被测对象的自述，不是判据——把它写进 checkpoint / expected_result 等于"自证"：开发者说"我不再硬编码 72vp 了"，测试就验"是不是不硬编码"。

**规则**：

- 反例值只能出现在 `chainSource.rootCause` **溯源字段**（标注"这条用例测的是哪个根因"），**不得渗透到 checkpoint / expected_result 判据字段**
- 判据数值的合法来源只有两个：① 域分册数值（`domain-checkpoints/*.md`）② `device-matrix.md` 设备基准
- **禁止把 rootCause 描述的被测代码数值当作判据数值**——即使措辞改写（"非硬编码 72vp""替代固定 104vp"）也算违规，因为数值取自被测对象而非域分册

**判定方法**：判据里每个数值 token，必须满足以下之一：
- 在域分册中存在（`assets/checkpoint_source_lint.py` ④ 已检）
- 在 `device-matrix.md` 中存在
- 否则若该数值能在任意禁止来源文本中匹配到 → **反例值违规**

反例值来源范围（`assets/checkpoint_source_lint.py` ⑤ anti-value 检查的全部比对源；v2.7 收窄）：
- issue 的 `rootCause` / `proposal` / `afterParams` / `changeSummary`（被测对象自述，含被测代码错误数值）
- ~~spec 阶段的 `verificationPlan.check` / `verificationIntent` / `verificationPoints`~~（v2.7 移出：这些是"测什么"意图/产品声明**目标值**，如 180vp 边距、单/双列，非反例值；其数值合法，lint ⑤ 不再从此取反例值 token）

**检查范围限定**：⑤ 仅对 **vp/fp 类固定尺寸数值**（如 72vp/104vp/328vp）做反例值检查——被测代码的反例值特征是"硬编码的固定尺寸"。`span`/`offset`/`列数`/`格`/`%`/`TH-xx` 是合法布局参数，域分册只列推荐示例值（如 span8/offset2）无法涵盖全部合法组合（span6/offset3 同样合法），不作为反例值候选，避免误报合法栅格用法。

**正反例**：

```
issue.rootCause: "卡片高度硬编码 72vp，未随断点调整"
issue.proposal:  "卡片高度改用 aspectRatio，移除 72vp 硬编码"

❌ 判据取自反例值（rootCause 的 72vp）：
   expected_result: "卡片高度非硬编码 72vp，由 aspectRatio 决定"
   → 72vp 来自被测对象，措辞改写也违规；"硬编码"命中禁止话术；⑤ 命中 72vp（vp 类+不在域分册+在 rootCause）

✅ 判据取自域分册正向值：
   域分册数值: aspectRatio 各断点应给不同值；栅格分栏 md+ 出现左右栏、sm 回退单栏
   expected_result: "md 断点下 UserCard 与 OpenVipCard bounds 水平并排（Row+layoutWeight），sm 断点恢复单列垂直堆叠"
   → 数值来自域分册分栏规则，无可观测的反例值
```

> **为什么单独成节**：现有"禁止来源"的判定口径是词级/字符级相似度（lint ③ Jaccard），针对"文本复制"。但反例值是"数值提取 + 措辞翻译"——措辞改了相似度低，③ 拦不住，只有 ④ 能触及且只是软告警。`assets/checkpoint_source_lint.py` ⑤ anti-value 检查把"不在域分册 + 出现在禁止来源文本"升级为硬违规，机械兜底此规则。① 同时把"硬编码/写死/固定值"加入禁止话术，双保险拦截"非硬编码 Xvp"措辞。

---

## 范围外处理

域分册覆盖 7 个域（size-layout / avoid-area / fold-form / orientation / window-form / global-adaptation / immersive-text），未覆盖的场景按以下回退链处理：

1. 查域分册数值 → 命中则用作判据
1.5. 查 `references/domain-checkpoints/detection-items.md` 与 `references/domain-checkpoints/thresholds.md` 确认检测项元数据与阈值编号 → 命中则提供完整元数据（等级/P级/自动化/TH引用）
2. 查 `device-matrix.md` → 命中则用作设备基准
3. 都未覆盖 → **强制标注** `compliance=unknown`，降级为功能冒烟（页面加载/核心交互/导航），不套用域分册数值阈值；lint 脚本 + 阶段 3 执行前检查双重兜底，不依赖人工自觉
4. 不为所有任务强制扩张范围，只在工程涉及对应设备/能力时加入批次检查

未覆盖的典型场景：车机/智慧屏/穿戴（v1.5.0 源规范已移除）、系统级/代码级检测、隐私生物识别。

---

*总则版本 2.8.0（v2.8：新增检测范围上限节——ADAPT 检测范围以 issue 声明修改内容为界，堵兜底检查点与 prompt 夹带通道，SKILL.md/stage2 同句落地；前版 2.7.0 见历史）（v2.7：verification.check 解禁为合法第二来源，lint ③ 条件触发 + ⑤ 反例值源收窄剔除 check；前版 2.6.0 见历史）（v1.0 由域知识提炼；v1.1 补判据来源纪律 + 范围外处理；v1.2 D14 纳入域分册 + 增加检测项/阈值索引优先级；v2.3 扩展禁止话术清单 + 域分册数值硬约束 + compliance 强制降级 + 机械拦截声明；v2.4 禁止来源显式覆盖 expected_result + rootCause + lint 更严检查；v2.5 交叉引用 stage2 v2.5 expected_result 生成步骤——从域分册独立推导而非扩展 check；v2.6 加 expected_result 生成顺序约束——先取数值再构造再检查禁止词，禁止反过来的自然语言填词路径）*
