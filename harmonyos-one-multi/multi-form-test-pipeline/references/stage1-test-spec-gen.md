# 阶段 1：test-spec 生成（01-test-spec-gen）

本文件管阶段 1 全程：从 `decisions.json` + `route-map.json` 生成测试点规格。样式参考 Test-design 项目 02-test-point-gen 的结构化工作流（基础设施先行 → 维度公式展开 → 即时定级 → 分批落盘 → 客观自检），按一多场景改造。

**输入**：`.onemulti/decisions.json` + `.onemulti/output/route-map.json`（上游产物，路径不变）
**输出**：`.onemulti/output/run-{时间戳}/01-test-spec.json` + `.md`（时间戳格式 YYYYMMDD-HHMMSS，每次运行新建目录）

---

## 测试点公式（两类）

阶段 3 的用例由测试点 1:1 展开，测试点质量决定用例质量。两类测试点各有公式：

```
UX 适配测试点 = 修改项(issue) + 验证意图(verificationPlan) + 域规则(ruleId) + 目标形态(targetForms)
UX-HEALTH 测试点 = 受影响页面(page) + 6 项视觉检测(detectionItems) + 分形形态(targetForms)
```

- UX 适配测试点回答：**这次改的东西在哪个页面、什么形态下、依据哪条域规则判定适配达成**
- UX-HEALTH 测试点回答：**被改的页面在各形态下有没有视觉回归（遮挡/键盘/弹窗/留白/滑动/大图大字）**

> v2.2 起 L0 功能测试点（FUNC）不再生成：功能冒烟回归由上游功能测试体系承担，本流水线聚焦一多 UX 适配效果与视觉健康两类判定（两者都走多模态 LLM 判定路径，判定链路统一）。

---

## 工作流（4 步）

### 步骤 1：读取修改项

从 `decisions.json` 的 `issues[]` 提取测试对象。

- 读取字段：`issueId` / `batchId` / `page` / `component` / `domain` / `targetForms` / `rootCause` / `proposal` / `verificationPlan`
- `verificationPlan[]`（含 `form` / `checkId` / `routeId` / `check`）是验证意图的第一来源
- 同时收集**受影响页面清单**：issues[].page 去重（工具类/全局组件修改项如 `module.json5`、`BreakpointSystem.ets` 的 page 也计入，其消费页由 routeId 兜底）
- rootCause 记下来用于 `chainSource` 溯源（标注"这条测试点测的是哪个根因"）和测试点 description 回溯——**不得作为 checkpoint/expected_result 的判据数值或措辞来源**（详见 `references/checkpoint-rules.md` §反例值禁止）。rootCause 描述的是被测代码当前的错误（含反例值如硬编码 72vp），取它当判据等于"自证"

> 为什么先读 issue 而不是先读页面：一多测试的边界由「改了什么」决定，不由「页面有什么」决定。整页功能测试是通用 test-case-gen 的职责。

### 步骤 2：构建页面与路由基础设施（先行，防幻觉）

把 route-map 的路由内嵌到 spec 顶部 `pageNavigation`，供阶段 2 直接展开导航、不回头重读 route-map（防页面路径幻觉）。

- `pageNavigation.routes[]`：直接引用 route-map 的 `routes[]`（routeId / targetPage / steps[]）
- `pageNavigation.unresolved[]`：透传 route-map 的定位不唯一标注（阶段 2 写 action 时要用）
- **无匹配路由的兜底**：issue.page 不是可导航页面（工具类/全局组件）时，用 `verificationPlan.routeId` 指向的路由（消费页）；连 routeId 也没有的，该测试点标记 `route: null`，阶段 2 生成静态校验类步骤
- 落盘 spec 顶部骨架（projectName / source / pageNavigation / 空 testPoints 数组）后进入步骤 3

> 基础设施先行的原因同 02-test-point-gen：先骨架后填充，保留认知顺序，防止后面展开测试点时 routeId/pagePath 凭空捏造。

### 步骤 3：生成 UX 适配测试点（1:1 issue）

1 修改项 = 1 UX 适配测试点，严格 1:1。每条：

- **id**：`TP-ADAPT-{域缩写}-{序号}`（与阶段 2 用例 `ADAPT-*` 对应）
- **verificationPlan[]**（设备类型关联的核心）：把 issue 的 `verificationPlan` 项**按设备类型展开为可执行验证项**，每项 `{form, checkId, routeId, verifyStates, check}`。**每项 = 一种设备类型，阶段 2 每项展开为一条独立用例**（该用例 `requires` 绑此设备类型，门禁 skip 不可达设备）：

  > **form 类型识别**（v3.1 新增，防止断点用例漏生成）：读取 issue.verificationPlan[].form 时，先判断 form 值是**设备类型**还是**断点类型**：
  > - `form ∈ {phone, foldable, trifold, tablet}` → 设备类型，走现有逻辑（下方步骤 1-5）
  > - `form ∈ {sm, md, lg, xl}` → **断点类型**，走**断点模式处理**（下方"断点模式"节），不套用设备类型的 orientation/breakpoint 派生逻辑——否则会把 "sm" 误当设备类型，丢失其他断点的用例
  > - `form 含 "-"`（如 `tablet-portrait`）→ 设备类型+方向，走现有逻辑
  > - 判定方法：form 值在 `{phone, foldable, trifold, tablet}` 中 → 设备类型；在 `{sm, md, lg, xl}` 中 → 断点类型；都不在 → 报错

  **断点模式处理**（v3.2 更新，断点→设备类型展开）：
  当 verificationPlan[].form 是断点（sm/md/lg/xl）而非设备类型时，**从 `task.targetForms` 取设备类型列表，按断点→设备类型可达性表展开为多个 spec 项**，每项绑一种设备类型 + 具体 action：

  1. 读取 `task.targetForms` 获取设备类型列表（如 `["phone", "foldable", "trifold", "tablet"]`）
  2. 对每个设备类型，查断点→设备类型可达性表，判断该设备类型能否到达目标断点
  3. 能到达 → 生成 1 个 spec 项（form=设备类型，verifyStates 含目标断点，绑 requires 门禁）
  4. 不能到达 → 不生成（如 tablet 不到 sm、phone 不验 md）
  5. **同 issue 的多个断点项**（如 form=sm + form=md）各自独立展开——sm 项展开为 phone+foldable，md 项展开为 foldable+tablet，不合并

  **断点→设备类型可达性表**（v3.2，含直板机只验 sm 限制；v2.2.42 折叠类按族拆列 + trifold 独立成词）：

  | 断点 | phone（直板机） | foldable（双折/小折） | foldable（阔折） | trifold（三折叠） | tablet（平板） |
  |------|----------------|----------------------|------------------|-------------------|---------------|
  | sm | ✓ 竖屏 | ✓ 折叠态 | ✓ 折叠外屏（Pura X 内屏竖 440vp 亦 sm） | ✓ F 单屏 | ✗ 平板最小 md |
  | md | ✗ **直板机只验 sm** | ✓ 展开态 | ✓ 内屏（Pura X 横 707 / Pura X Max 竖 664） | ✓ M 双屏（G 竖 776 亦 md） | ✓ 竖屏 |
  | lg | ✗ | ✗ 双折/小折不到 | ✓ Pura X Max 展开横屏 939vp | ✓ G 三屏 | ✓ 横屏 |
  | xl | ✗ | ✗ | ✗ | ✗ | ✓ 大屏平板横屏 |

  > **v2.2.42 词表口径**：`foldable` 一个词覆盖双折/阔折/小折三族（device_gate 分类不细分），`trifold`（三折叠）独立成词。断点模式按族列判定后**合并回 form 词**——targetForms 含 `foldable` 时对双折/小折+阔折两列取并集，任一族可达即生成 foldable spec（lg 仅阔折族可达：spec 执行侧若绑定双折/小折设备，断点判定不达 lg 按现行口径如实处理，不静默吞）；targetForms 含 `trifold` 时按三折列展开（F=sm / M=md / G=lg；G 竖 776×1107vp 实为 md——朝向不改形态档映射，断点档以 verifyStates 声明为准）。

  > **直板机只验 sm**（v3.2 用户明确要求）：即使直板机横屏物理上能到 md，也不生成 md 用例——直板机只验竖屏 sm 断点下的布局。理由：直板机横竖屏切换不是一多适配的核心场景（横屏 md 只是竖屏 sm 的简单拉伸），一多适配的重点在折叠/平板的断点跨越。

  **spec 项结构**（断点模式展开后，每个 spec 项与设备类型模式结构一致）：
  - `form`：设备类型（phone/foldable/trifold/tablet，从可达性表展开得到，**不是断点值**）
  - `checkId`：含断点值，如 `phone-sm` / `fold-md` / `tab-lg`
  - `verifyStates`：`[{"orientation": "<方向>", "breakpoint": "<目标断点>"}]`，orientation 按设备类型+断点推导（phone+sm→portrait、foldable+sm→collapsed、foldable+md→expanded、trifold+sm→folded、trifold+md→expanded、trifold+lg→full、tablet+md→portrait、tablet+lg→landscape）
  - `check`：取 xlsx 判定标准或 decisions.json check（同设备类型模式）
  - `requires`：绑设备类型门禁（同设备类型模式：phone→{phone:true}、foldable→{foldable:true}、tablet→{models:[...]}）
  - `formType`：`"breakpoint"`（标记来源是断点模式展开，区别于直接声明设备类型的 spec 项）

  > **与设备类型模式的区别**：设备类型模式的 spec 项来自 issue.verificationPlan 直接声明的设备类型；断点模式的 spec 项从断点值 + task.targetForms 经可达性表展开得到。展开后的 spec 项结构与设备类型模式一致——阶段 2 生成用例时两者无区别。

  **设备类型模式处理**（现有逻辑，form 为设备类型时）：
  - `form` ∈ {`phone`, `foldable`, `trifold`, `tablet`}——**设备类型**词汇（非抽象形态）：`phone`=直板机、`foldable`=折叠屏（双折/阔折/小折）、`trifold`=三折叠屏、`tablet`=平板，来自 `issue.targetForms` 与 `references/device-matrix.md`（v2.2.42 起三折叠独立成词）。一个 issue 按 targetForms 产出**多项，每项一种设备类型**——同一设备类型上要验的多个断点/布局状态合并进该项的 **`verifyStates` 结构化数组**（v1.4 治本：不再压进 check 文本，避免方向/断点维度从结构化降级为自然语言导致下游漏展开），阶段 2 按 verifyStates 数组逐元素展开为该设备用例的多步形态序列
  - `checkId`：稳定标识，如 `fold-md` / `tablet-lg` / `phone-sm`（建议含设备类型+断点）
  - `routeId`：指向步骤 2 内嵌的 `pageNavigation.routes` 中的路由（如何到达被测页）
  - `check`：结构化判定意图，翻译自 issue.verificationPlan.check + xlsx 检测项判定标准。**【强制规则】checkpoint 判定标准来源优先级**：
    1. **第一来源（强制优先）：ux-detection-items.json 命中检测项的判定标准**
       - **必须遍历**：按 issue.domain 从 `domainToCategories` 定位 xlsx 分类，**逐条遍历**该分类下所有检测项，不可跳过任何一条
       - **匹配条件**：verificationPlan.check 文本包含检测项 keywords 中的 ≥2 个关键词
       - **命中** → check 取 xlsx 判定标准填充（强制，不可改写），spec 测试点绑定 `uxItemIds`（记录命中的检测项 ID）
       - **遍历后未命中** → 必须记录遍历过的检测项 ID 列表和未命中原因，证明确实完整遍历过，才可进入第二来源
    2. **第二来源（仅未命中时兜底）：issue.verificationPlan.check**
       - 仅当第一来源遍历完毕后确认无命中时才可使用
       - 使用时必须标 `compliance=unknown`
       - **禁止跳过第一来源直接使用第二来源**
    **同设备类型多个断点的验证点合并写进同一 `verifyStates` 数组**（v1.4 治本：check 文本只作语义描述，不再是断点/方向信息的唯一载体，避免下游从自然语言猜断点）。**check 禁含 issue 代码的反例值**（v1.3 新增，对齐 `references/checkpoint-rules.md` §反例值禁止）：禁止写"不再硬编码 72vp""替代固定 104vp"等含被测代码当前错误数值的措辞——check 用 xlsx 正向判据描述（如"md 断点下卡片两列并排"），反例值只能留在 chainSource.rootCause 溯源字段。check 同样适用数值硬约束（A 含 xlsx 判定标准数值 / B 标 compliance=unknown 二选一），无数值且未标 unknown 的 check 必须补 xlsx 数值或降级
  - `verifyStates`（v1.4 新增，断点覆盖治本）：结构化数组，每项 `{"orientation": "<方向>", "breakpoint": "<断点>"}`，记录该 verificationPlan 项要验证的全部"方向+断点"状态。**数组长度 = 验证意图数，结构上不漏断点**。每个 state 在阶段 2 展开为一组步骤（到达 action + 断点 checkpoint + 布局 checkpoint），总 checkpoint 步数 = verifyStates.length × 2（断点切换验证 + 布局验证），总步数 = 导航链 + verifyStates.length × 3。生成规则（按序推导）：
    1. **issue form → orientation**：issue.verificationPlan 项的 `form`（如 `tablet-portrait`）按 `-` 分割——第一段是设备类型（合并进 spec 的 `form`），第二段是方向（`portrait`/`landscape`/`expanded`/`collapsed`）写入 `verifyStates[].orientation`。issue form 无方向后缀时（如 `phone`），按设备默认态取（phone→portrait/sm、foldable→collapsed/sm、tablet→portrait/md）
    2. **orientation + 设备类型 → breakpoint**（device-matrix 通用映射，硬编码，v1.6 含 xl）：`tablet+portrait→md` / `tablet+landscape→lg` / `tablet+landscape-xl→xl`（≥1440vp 大屏平板横屏，如 MateBook Fold/MatePad Edge）/ `foldable+collapsed→sm` / `foldable+expanded→md` / `phone+portrait→sm` / `phone+landscape→md`。**xl 派生条件**：tablet + landscape 且设备横屏 vp ≥1440（device-matrix.md 大屏平板），check 文本含"xl"或"lg/xl"时派生 xl state
    3. **聚合**：同设备类型的多个 issue 项合并成 1 个 spec 项时，每项贡献一个 state 聚合成 verifyStates——**意图数 = 数组长度**，保留 issue 的独立验证意图边界（如 issue 有 tablet-portrait + tablet-landscape 两项，spec 合并成 1 个 tablet 项但 verifyStates 有 2 个 state，不丢意图）
    4. **可达性过滤**（v1.6 修订，xl 纳入 tablet 可达集）：派生的 breakpoint 不在该 form 可达集（`FORM_REACHABLE`：phone={sm}、foldable={sm,md}、tablet={sm,md,lg,xl}）→ 标 `compliance=unknown` 并记录过滤原因，不静默移除。**xl 不再静默丢弃**——device-matrix.md 明确 MateBook Fold（18 英寸 1831vp）、MatePad Edge/MateBook Pro/MateBook 14 鸿蒙版（14.2 英寸 1642vp）横屏可达 xl（≥1440vp），xl 是 tablet 的合法可达断点。xl state 保留在 verifyStates 中，阶段 2 生成 xl 用例，阶段 3 无 xl 可达设备时 skip（不进通过率分母），与 phone/foldable 无匹配设备 skip 逻辑一致
    5. **推断项补 verifyStates**：为缺失设备类型推断的 verificationPlan 项（见下"推断项"），其 verifyStates 也须从域分册推导（含该断点数值），不得为空数组——空数组等于无数值可展开，阶段 2 会退化成漏断点
    > 阶段 2 按 verifyStates 数组逐元素展开 test_steps（到达 action 由 orientation 决定：portrait/landscape→旋转、expanded/collapsed→折叠/展开、默认态→保持），每个 state 展开为一组：到达 action + checkpoint 验证断点切换成功 + checkpoint 验证布局适配。首个 state 若为起始默认态（preconditions 已置），到达 action 可省略，只生成断点 checkpoint + 布局 checkpoint
  - **推断项必须从域分册推导**（根因修复 v1.2）：当 issue.verificationPlan 未覆盖 targetForms 全部设备类型时（如 targetForms 含 foldable 但 verificationPlan 只有 tablet 项），需要为缺失的设备类型**推断**一个 verificationPlan 项。推断时**必须从域分册判定规则独立推导**该设备类型在目标断点下的可观测判据，**禁止复用其他设备类型 check 的措辞**（如不得把 tablet 项的"图片不变形"直接搬到 foldable 项）——复用措辞会导致阶段 2 expected_result 从 check 改写而非从域分册推导，触发 lint 禁止话术/相似度违规。正确做法：读域分册提取该断点下的数值（span/offset/vp/列数），用这些数值构造 check 判据
  - **设备类型门禁预判**：每项标注该设备类型需要的硬件能力（`phone` 项需手机（非折叠屏非平板，竖屏 sm 断点可达）、`foldable` 项需折叠屏、`tablet` 项需平板或横屏可达 lg 的设备），供阶段 2 绑 `requires`。**阶段 3 agent 不做形态可达性推理**——门禁在用例级由 `requires` 处理，agent 只管验证方法学（视觉判定）
- **verificationPoints[]**：verificationPlan 各项 check 的可观测化翻译（2-4 条），每条遵循 checkpoint 三要素（形态/断点条件 + 可见对象 + 预期判据），总则见 `references/checkpoint-rules.md`。**xlsx 判定标准硬约束（强制）**：每条 verificationPoint 必须满足以下二选一——
  - **A. 含 xlsx 判定标准数值**：判据含命中的 xlsx 检测项"判定标准"列的具体数值（如 UX-06-01 的 sm 4 / md 8 / lg 12 栅格、UX-06-03 的 span8/offset2、断点 600/840vp），从 `references/domain-checkpoints/ux-detection-items.json` 按 xlsx 检测项 ID 查取。**必须先遍历 xlsx 检测项确认命中后填充，禁止跳过遍历直接使用 verificationPlan.check**
  - **B. 标 `compliance=unknown`**：遍历 xlsx 检测项后确认未命中 → verificationPoint 标 `compliance:"unknown"`，降级为"只验功能可用性"（页面加载/核心交互/导航），checkpoint/expected_result 用 decisions.json verificationPlan.check 填充。**必须记录遍历过的检测项 ID 列表和未命中原因**
  - 禁止态：无数值又未标 unknown，用"比例协调/宽度合理/布局协调"等话术填充（详见 `references/checkpoint-rules.md` 禁止话术清单 + xlsx 判定标准硬约束节）。**uxItemIds 为空且未标 compliance=unknown 也属于禁止态——说明跳过了第一来源**
- **domain / ruleIds / uxItemIds**：绑定域分册与命中的 xlsx 检测项 ID（如 `size-layout` / `R-SL-01` / `UX-06-01`），阶段 2 直接按 uxItemIds 从 ux-detection-items.json 加载判定标准
- **targetForms**：来自 issue.targetForms（与 verificationPlan 项的 form 集合一致）
- **level**：L1（形态/断点切换 + 设备观察）；纯静态声明校验点（如 deviceTypes 扫描）标 L2
- **chainSource**：`{issueId, batchId, rootCause}` —— 溯源链，阶段 2 与验证结论都要回指它

> **设备类型 vs 断点**（关键区分，来自原始一多设计）：`form`（phone/foldable/tablet）描述「在什么设备类型上验」；断点（sm/md/lg/xl，由窗口宽度 vp 决定）描述「验什么布局状态」。同设备类型不同断点（如 foldable 折叠态=sm / 展开态=md）合并进同一 verificationPlan 项的 **`verifyStates` 数组**（v1.4 治本：不再合并进 check 文本）。设备类型与断点的映射基准见 `references/device-matrix.md`。GLOB 测试点验证安装启动即可——module.json5 的 `deviceTypes` 声明 `phone`/`default` 覆盖手机+折叠屏、`tablet` 覆盖平板（禁止写 `foldable`），但**测试只验「装得上、起得来」，不审声明文本**。

> 其它域（avoid-area / window-form / orientation / fold-form）：已同步进 `domain-checkpoints/`，按对应域分册的 ruleId 绑定规则；无显式 ruleId 时 verificationPoints 按域文档直接翻译。

### 步骤 4：生成 UX-HEALTH 测试点（按页面去重，每页 1 条，6 项检测合并，标准隔离，v5.3 按 targetForms 声明分形）

对步骤 1 收集的受影响页面清单，每页生成 **1 条** UX-HEALTH 测试点（`detectionItems` 数组含 6 项检测）。**v5.3 按 targetForms 声明分形**（同 ADAPT）：阶段 2 生成用例时按 issue 的 targetForms 声明展开为 N 条设备专用用例，不依赖在线设备探测结果，无在线设备的类型生成用例后在阶段3执行时 skip。每条：

- **id**：`TP-UXHEALTH-{页面缩写}-{序号}`（无 A~F 后缀，1 页 1 条测试点）
- **category**：`ux-health`
- **detectionItems**：数组，含 6 项检测（遮挡/键盘遮挡/弹出框遮挡/留白/滑动区域/大图大字——大图大字自 v4.11 起含图片宽高比失真子判据），1 页 6 项全量
- **issueIds[]**：影响该页的全部修改项（页面级溯源，非 1:1）
- **level**：L1（视觉健康检查，非冒烟）
- **form**：`phone`（基线形态，阶段 2 按设备类型分形展开）
- **标准隔离**：本测试点的检测标准独立于域分册与 ADAPT 用例内联判据，按 所选 `ux-judge` 的规则与证据要求判定，由该 Skill 完成多模态判定。阶段 2 每条测试点按 issue 的 targetForms 声明分形展开为 N 条用例（phone 1条4步无遮挡、tablet 2条5步、foldable 3条5步、trifold 三折 5条5步），每条声明 requires 门禁

> 为什么按页面去重而不是按 issue 1:1：一个页面常被多个 issue 改（如 HomeView 被 B01-UI-001/002 同时改），视觉健康验证的是「页面整体无视觉回归」这个整体事实，重复 N 条只是冗余。这与 UX 适配测试点的 1:1（每个 issue 的适配意图都不同）形成互补。

> **为什么 v5.3 按 targetForms 声明分形**（同 ADAPT）：v5.0 按"声明的设备类型"生成但实际依赖在线设备探测结果，无在线设备的类型不生成用例。**v5.3 改为与 ADAPT 完全一致**：按 issue 的 targetForms 声明生成用例，不管有没有在线设备都生成，无在线设备的类型在阶段3执行时 skip（不进通过率分母）。导航 action 在进入页面前先约束设备形态（旋转/折叠/展开），字号阈值 X 按设备类型预填。直板机不生成遮挡 action。

### 步骤 5：自检

写盘前逐项检查，不信任自述：

- [ ] **1:1**：UX 适配测试点数 = issues 数，不多不少
- [ ] **UX-HEALTH 覆盖**：受影响页面清单中每页 1 条 UX-HEALTH 测试点（`detectionItems` 数组含 6 项：遮挡/键盘遮挡/弹出框遮挡/留白/滑动区域/大图大字），标准隔离于域分册/§3；阶段 2 按 issue 的 targetForms 声明分形展开为 N 条用例（phone 1条、tablet 2条、foldable 3条、trifold 三折 5条），不依赖在线设备探测结果
- [ ] **verificationPoints 非空且 ≥2 条**：每条 UX 测试点有结构化验证点，不是空的意图复述
- [ ] **ruleIds 有效**：每条 UX 测试点绑定的规则 id 在对应域分册中存在
- [ ] **域分册数值硬约束**：每个 ADAPT verificationPoint 要么含域分册数值（栅格/span/offset/vp/TH-xx/%），要么标 `compliance=unknown`，二者必居其一——无数值且未标 unknown 的必须补数值或降级，禁止用"比例协调/宽度合理"等话术填充
- [ ] **xlsx 命中遍历完整**（强制）：每个 ADAPT 测试点的 check 字段，必须先遍历 `references/domain-checkpoints/ux-detection-items.json` 中 domain 对应分类的全部检测项。命中的 → `uxItemIds` 非空，check 含 xlsx 判定标准数值；未命中的 → `uxItemIds` 为空但必须记录遍历过的检测项 ID 列表和未命中原因，且标 `compliance=unknown`。**禁止 `uxItemIds` 为空且未标 `compliance=unknown`**（说明跳过了第一来源直接使用第二来源）
- [ ] **check 禁反例值**（v1.3）：verificationPlan[].check 不含 issue 代码的反例值（如"不再硬编码 72vp""替代固定 104vp"）——check 用域分册正向判据描述；反例值只在 chainSource.rootCause 出现。逐条 check 扫描"硬编码/写死/固定值"及 issue.rootCause/proposal 里的具体数值，命中即改写为域分册正向数值
- [ ] **verifyStates 完整**（v1.4；v1.6 xl 纳入可达集）：每个 ADAPT verificationPlan 项都有 `verifyStates` 数组且非空；issue.verificationPlan 每个 issue 项的方向都映射成一个 state（如 `tablet-portrait` + `tablet-landscape` → 2 个 state，不丢意图边界）；每个 state 的 breakpoint 在该 form 可达集（FORM_REACHABLE：phone={sm}、foldable={sm,md}、tablet={sm,md,lg,xl}）内，不可达的标 `compliance=unknown` 并记录原因（不静默移除）；check 文本含"xl"或"lg/xl"时必须派生 xl state 并保留；推断项的 verifyStates 也从域分册推导非空。空数组或漏 state 会导致阶段 2 漏断点 checkpoint，必须补全
- [ ] **溯源完整**：每条测试点 chainSource/issueIds 非空，能回指 decisions.json
- [ ] **形态覆盖**：UX 测试点 targetForms 覆盖 issue.targetForms 全部设备类型
- [ ] **verificationPlan 设备类型项齐全**：每条 UX 测试点按 targetForms 产出多项，每项一种设备类型（form ∈ {phone, foldable, tablet}），form/checkId/routeId/check 完整；**每项在阶段 2 展开为一条独立用例**
- [ ] **同设备多断点合并**：同设备类型的多个断点验证点合并进同一 verificationPlan 项的 check（如「折叠态 sm + 展开 md」），不拆成多项
- [ ] **形态与断点区分**：verificationPlan 项的 form 是设备类型，断点（sm/md/lg/xl）由窗口宽度决定，不混淆
- [ ] **被测对象跨形态核对**：同一issue在各形态的验证计划不得无故遗漏被测对象；布局或可达性不同须在对应计划中说明依据，不强求相同阈值、步骤或截图数量。
- [ ] **检查位置明确**：完整性、遮挡、存在性检查写明目标区域与操作/滚动位置；首屏、中部、终点不能混用。采集计划覆盖真实检查点，不按文件名前缀推断证据。
- [ ] **路由自洽**：绑定的 routeId 在 pageNavigation.routes 中存在（或显式 route:null）
- [ ] **推断项域分册推导**（v1.2）：issue.verificationPlan 未覆盖的设备类型，其推断的 verificationPlan 项 check 从域分册独立推导（含该断点数值），未复用其他设备类型 check 的措辞——逐项检查推断项是否含域分册数值（span/offset/vp/列数），无数值且未标 unknown 的推断项需补数值或标 unknown

### 步骤 6：设备覆盖确认门（v1.7 / v2.2.92，spec 落盘后立即执行）

01-test-spec.json 写盘后、进入阶段 2 前，把「本次 spec 涉及的设备类型」与「当前连接设备」对照打印交用户确认——整类设备缺席不再等到阶段 3 闸门才暴露：

```
python assets/hypium/spec_device_confirm.py --spec <run目录>/01-test-spec.json            # 预览矩阵（agent 先跑这个交用户）
python assets/hypium/spec_device_confirm.py --spec <run目录>/01-test-spec.json --confirm  # 用户确认后落 receipt
```

- **设备类型全集**：逐点遍历 testPoints 的 `verificationPlan[].form` ∪ `targetForms` 并集（ADAPT 点主源前者、UX-HEALTH 点主源后者，并集双兼容；id 键 `pointId`/`id` 双兼容）；与 `summary.deviceTypeCoverage` 交叉校验，不一致 WARN 以逐点为准，旧版 spec 无此节降级为单条提示
- **在线设备**：复用 `device_gate.probe_devices()` 同口径（class + fold_family，零重复探测逻辑）；unknown 分类不猜测不参与覆盖判定
- **覆盖矩阵**：`OK` / `PARTIAL`（foldable 仅 small/unresolved 家族在场——不参与家族扇出，fold 用例将全量 skip）/ `MISS`（N 个测试点将全量 skip，不进分母）
- **缺口允许继续**（用户裁决 2026-10-13）：缺口记入 receipt 后 y/--confirm 可继续，对应类型阶段 3 自然 skip，对齐 v5.3 按声明生成的哲学
- **receipt**：`spec-device-confirm.json`（involved / online_devices / gaps / spec sha256 / confirmed_by）——**阶段 2 前置硬门禁**：`--check` 校验 receipt 存在且 spec 指纹一致；spec 变更后旧 receipt 判 stale，须重新确认
- tty 直跑预览会追加 y/N 交互；agent 非交互终端两段走（预览 → 用户在会话里确认 → `--confirm`）

---

## 产物 schema（01-test-spec.json）

```json
{
  "projectName": "TouristAttraction1",
  "source": {
    "decisions": ".onemulti/decisions.json",
    "routeMap": ".onemulti/output/route-map.json"
  },
  "pageNavigation": {
    "routes": [ { "routeId": "R-B01-HOME", "targetPage": "HomeView", "steps": [ ... ] } ],
    "unresolved": [ ... ]
  },
  "testPoints": [
    {
      "id": "TP-ADAPT-SIZE-001",
      "category": "ux-adapt",
      "issueId": "B02-UI-001",
      "title": "Attractions 页限宽层与列数适配",
      "level": "L1",
      "domain": "size-layout",
      "ruleIds": ["R-SL-01", "R-SL-04"],
      "page": "features/home/src/main/ets/pages/Attractions.ets",
      "routeId": "R-B02-ATTRACTIONS",
      "targetForms": ["phone", "foldable", "tablet"],
      "verificationPlan": [
        { "form": "foldable", "checkId": "fold-md", "routeId": "R-B02-ATTRACTIONS", "check": "折叠态 sm 列表单列居中；展开进入 md 列表切换双列、居中限宽" },
        { "form": "tablet", "checkId": "tablet-lg", "routeId": "R-B02-ATTRACTIONS", "check": "竖屏 sm 列表单列居中；旋转横屏进入 lg 列表切换三列、居中限宽" }
      ],
      "verificationPoints": [ "..." ],
      "chainSource": { "issueId": "B02-UI-001", "batchId": "B02", "rootCause": "..." }
    },
    {
      "id": "TP-UXHEALTH-HOME-001",
      "category": "ux-health",
      "issueIds": ["B01-UI-001", "B01-UI-002"],
      "title": "HomeView 页面视觉健康检查",
      "level": "L1",
      "page": "features/home/src/main/ets/pages/HomeView.ets",
      "routeId": "R-B01-HOME",
      "form": "phone",
      "detectionItems": ["UX-H-01", "UX-H-02", "UX-H-03", "UX-H-04", "UX-H-05", "UX-H-06"]
    }
  ],
  "summary": { "totalPoints": 9, "uxAdapt": 5, "uxHealth": 4 }
}
```

完整示例见 `assets/test-spec-template.json`。

### 01-test-spec.md

- 首章：规格生成概述（修改项数 / 页面数 → 测试点数、两类分布、域分布）
- 测试点表：`| 测试点 ID | 类别 | 标题 | 级别 | 域 | 绑定修改项 | 路由 | 形态 | 验证点 |`
- 末章：修改项 → 测试点覆盖追溯

---

## 防 stall：分段写盘

测试点多时（>20）分批追加：步骤 2 落盘顶部骨架 → 步骤 3 UX 适配测试点一批 → 步骤 4 UX-HEALTH 测试点一批。Write/Edit stall 时退避重试同一片段，不跳过。

---

*阶段 1 版本 1.7.0（v1.6 之前见历史；v1.7 设备覆盖确认门〔v2.2.92〕——spec 落盘后步骤 6 运行 spec_device_confirm.py：预览涉及类型×在线设备×覆盖矩阵，用户确认落 spec-device-confirm.json receipt，缺口允许继续留痕，阶段 2 前置 --check 硬门禁；v1.5 断点模式改为断点→设备类型展开——从 task.targetForms 取设备类型列表，按可达性表（含直板机只验 sm 限制）展开为多个 spec 项，每项绑设备类型 + requires + 具体 action，展开后与设备类型模式统一；v1.6 xl 纳入 tablet 可达集——FORM_REACHABLE tablet={sm,md,lg,xl}，xl state 保留不静默移除，device-matrix.md 明确 MateBook Fold/MatePad Edge 等大屏设备横屏可达 xl ≥1440vp）*
