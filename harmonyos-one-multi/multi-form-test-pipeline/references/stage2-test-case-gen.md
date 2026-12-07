# 阶段 2：测试用例生成

本文件管阶段 2 全程：把 `01-test-spec.json` 的测试点展开为可执行用例。转换规则样式参考 Test-design 项目 03-test-case-gen（数量门禁、行为驱动标题、action/checkpoint 强制格式、质量门禁清单），并补两类用例的分型规则与设备类型绑定。

**输入**：`.onemulti/output/run-{时间戳}/01-test-spec.json`
**输出**：`.onemulti/output/run-{时间戳}/02-test-cases.json` + `.md`

> **产物生成顺序约束**（v3.1 强制）：阶段 2 必须先生成 `02-test-cases.json`，阶段 3 再从 02 转换为 `cases/{case_id}/` 用例目录（case.json + hypium_script.py）。**禁止跳过 02 直接写用例目录**——02 是 lint 的输入和产物链的核心环节（ADAPT 用例的 checkpoints/expected_result 在转换时逐条透传进 case.json 的 detectionItems），跳过 02 会导致 lint 无法运行、产物链断裂。执行顺序：01-test-spec.json → 02-test-cases.json →（lint 检查）→ 阶段 3 用例目录转换。

> **前置硬门禁：spec 设备确认 receipt（v2.2.92）**：生成 02 之前必须先通过设备覆盖确认门——`python assets/hypium/spec_device_confirm.py --spec <run>/01-test-spec.json --check`（校验 `spec-device-confirm.json` 存在且 spec sha256 指纹一致）。`SPEC_CONFIRM_FAIL`（missing / stale〔spec 已变更需重新确认〕/ corrupt）→ **停止阶段 2**，先跑预览把「涉及设备类型 × 在线设备 × 覆盖矩阵」交用户确认，用户同意后 `--confirm` 落 receipt 再继续。缺口（MISS/PARTIAL）不阻断——已留痕，对应类型用例照常生成，阶段 3 自然 skip 不进分母。见 stage1-test-spec-gen.md 步骤 6。

---

## 核心设计：按设备类型拆用例 + 用例级 requires 门禁

**真实设备不能拉伸窗口**（模拟器才行），形态切换只能物理动作（折叠/展开/旋转）。每类设备能构造的断点集合是固定的：

| 设备类型 | form 标签 | 可构造形态 | requires 门禁 |
|---|---|---|---|
| 直板机 | `phone` | 竖屏 sm + 横屏 md | `{"phone": true}`（非手机设备 skip，不进分母） |
| 折叠屏 | `foldable` | 折叠态 sm（覆盖 phone 基线）+ 展开 md/lg | `{"foldable": true}` |
| 三折叠 | `trifold` | F 折叠外屏 sm + M 展开双屏 md + G 全开横 lg/全开竖 md | `{"trifold": true}`（v2.2.45） |
| 平板 | `tablet` | 竖屏 sm（覆盖 phone 基线）+ 横屏 lg/xl | `{"models": ["<横屏可达 lg 的 model>"]}` |

**用例生成规则**：1 个测试点 → 按其 `verificationPlan` 的设备类型项数 N 生成 N 条用例（通常 ≤3），**每条用例绑一种设备类型**，`requires` 在用例级门禁（不匹配设备 skip 不进分母）。同一设备类型上要验的多个断点/布局状态**合并进同一条用例的 test_steps 序列**（如折叠屏用例内串联「折叠态 sm 验证 → 展开进入 md 验证」）。

> 设备类型通过用例级 `form` 与 `requires` 表达，不在 step 级重复；实际设备能力由执行前检查与 Runner 校验。

> **与"不要每页×设备爆炸"不冲突**：爆炸是 page×5形态拆成 5 条独立用例；这里是 issue×设备类型（≤3），且同设备多断点合并进一条，用例数远小于爆炸。

### 断点模式用例生成（v3.2 更新，与设备类型模式统一）

当 spec 测试点的 `formType` 为 `"breakpoint"` 时（form 值是 sm/md/lg/xl 而非设备类型），说明该 spec 项是由断点→设备类型展开得到的。**展开后的 spec 项结构与设备类型模式一致**——form 已是设备类型、verifyStates 已含断点、requires 已绑设备类型。阶段 2 生成用例时**与设备类型模式无区别**：

- **绑 requires 设备类型门禁**——同设备类型模式（phone→{phone:true}、foldable→{foldable:true}、tablet→{models:[...]}）
- **用例级 form 是设备类型**（如 `"phone"`），不是断点值
- **test_steps 结构**：同设备类型模式——`[导航步骤链] + [形态切换 action（按设备类型写具体操作）] + [断点 checkpoint] + [布局 checkpoint]`
  - 形态切换 action 按设备类型写具体操作（不是通用描述）：
    - phone + sm → "确保设备处于竖屏（若已是竖屏则保持）"
    - foldable + sm → "折叠设备屏幕使窗口宽度进入 sm 断点"
    - foldable + md → "展开折叠屏使窗口宽度进入 md 断点"
    - trifold + md → "展开三折叠使窗口宽度进入 md 断点（内屏双屏）（若已展开则保持，否则调用展开工具展开）"（v2.2.45）
    - trifold + lg → "全开三折叠并旋转至横屏使窗口宽度跨过 840vp 进入 lg 断点（若已全开且横屏则保持，否则先调用全屏工具全开再按需旋转）"（v2.2.45）
    - tablet + md → "确保设备处于竖屏使窗口宽度处于 md 断点（若已是竖屏则保持）"
    - tablet + lg → "将设备旋转至横屏使窗口宽度跨过 840vp 进入 lg 断点"
  - 紧跟 checkpoint 验证断点切换成功
  - 再跟 checkpoint 验证布局（取 xlsx 判定标准或 decisions.json check 填充）
- **id 命名**：`ADAPT-{域缩写}-{序号}-{PHONE|FOLD|TRI|TAB}-{SM|MD|LG|XL}`（设备类型 + 断点双后缀，区分同设备不同断点的用例）
- **formType 标记保留**：用例 JSON 中保留 `"formType": "breakpoint"` 标记，供结果分析时追溯来源

> **为什么展开后与设备类型模式统一**：断点模式在阶段 1 已完成"断点→设备类型"展开，展开后的 spec 项与直接声明设备类型的 spec 项结构一致。阶段 2 不需要区分两种来源——生成用例时按 spec 的 form（设备类型）+ verifyStates（断点）+ requires（设备类型门禁）生成，逻辑完全相同。

---

## 数量门禁（1 测试点 → N 设备用例）

- **1 测试点 = 其 verificationPlan 设备类型项数 N 条用例**（N ≥ 1，通常 1-3）
- 用例 id：`ADAPT-{域缩写}-{序号}-{设备类型后缀}`，后缀 `PHONE`/`FOLD`/`TRI`/`TAB`，与 verificationPlan 项的 `form` 对应（`TP-ADAPT-SIZE-001` → `ADAPT-SIZE-001-PHONE` / `-FOLD` / `-TRI` / `-TAB`）
- **设备类型全覆盖**：测试点 verificationPlan 的每种 form 都要生成对应用例，不遗漏
- **同设备合并**：同 form 项内若 check 含多断点（如「折叠态 sm + 展开 md」），合并进同一条用例的 test_steps 序列，不拆多条

---

## 两类用例的分型生成规则

### ADAPT 用例（UX 适配，category=ux-adapt，v3.1 模板化）

**v3.1 模板化**：导航压缩为 1 步（route-map steps 逗号串联），action 精简（检测方法由 独立 ux-judge 承担），title 含设备类型/断点/页面名/验证内容。

**导航起点必须区分**：route-map 保存 `launch` 到目标页的完整路径；普通用例起点是环境准备已确认的稳定首页。生成导航 action 时，先从完整 route-map 中识别到达稳定首页的边界，只压缩首页之后的路径后缀；不得把 `launch` 或首页之前的引导/权限处理照抄进普通用例，也不得改写 route-map。目标页即首页时导航 action 为空；首页边界或后续路径无法确认时，报告路由信息缺失，不猜路径。仅专门测试首次启动/权限/登录前状态的用例可以声明独立初始状态。

**test_steps 结构**（固定 2-3 步，按设备类型绑定）：

```
1. [导航 action：route-map steps 压缩为 1 句，逗号串联]
   checkpoint: "{页面名}进入成功"
2. [形态切换 + 验证合并 action：旋转/折叠/展开 + 检查XX布局]
   checkpoint: 断点切换 + 域分册判据
3. [形态切换 + 验证合并 action（如有第二断点）]
   checkpoint: 断点切换 + 域分册判据
```

> 同一断点下形态切换与验证合并为 1 步（action 写"形态切换，检查XX布局"，checkpoint 写断点+布局判据）。不同断点各自一组。总步数 = 1 导航 + N（N = 断点数，每个断点 1 步合并）。

- **导航 action**（v3.1 新增）：仅把 route-map 中稳定首页边界之后的 steps 压缩为 1 个 action，逗号串联（同 UX-HEALTH）。格式："从稳定首页点击「XX」，点击「XX」"。route-map 保持从 `launch` 开始的完整应用路由；用例不包含 `launch` 或首页之前步骤。启动和回到首页由阶段 3 `HypiumCaseRunner.restart_to_anchor()` 统一处理，不写入用例导航步骤。目标页即首页时不生成导航 action。checkpoint 固定写"{页面名}进入成功"。页面名从 route-map 最后一步 expectPage 或 app_card.md 取用户可见名
- **形态切换+验证合并 action**（v3.1 合并）：形态切换操作（旋转/折叠/展开）与验证检查合并进同一个 action，格式"形态切换操作，检查XX布局"（如"展开折叠屏使窗口宽度进入 md 断点，检查列表列数与居中限宽"）。checkpoint 同时写断点切换验证 + 布局判据。首个断点若为起始默认态且导航后已处于该态，形态切换部分可省略，action 只写"检查XX布局"
- **验证 action 精简**（v3.1）：验证部分精简为"检查XX布局"（如"检查内容区宽度与左右留白"、"检查导航栏位置与布局"），**检测方法由 独立 ux-judge承担，不在 action 重复**。checkpoint 写域分册判据（span/offset/列数/vp/断点阈值）
- **检测范围上限**（v2.8）：checkpoint、expected_result、prompt 只写 issue 声明范围内的修改对象与判据，不得新增 issue 未声明范围的检测项或兜底判据（范围外异常归 Health 通道；细则见 `references/checkpoint-rules.md` §检测范围上限）
- **视觉异常类 checkpoint**：遮挡/截断/留白/重叠类 checkpoint 仍按 `references/verification-rules.md` 内嵌进 action，但精简为关键指令（如"逐行扫描检查遮挡"），不重复 独立 ux-judge 的完整检测流程
- **expected_result 生成规则**（v2.7 修订，两级来源）：expected_result 是阶段 3 LLM 判定的**预期判据来源**（透传进 case.json detectionItems 的 expected，与 checkpoints 一起组成判定意图）。**第一来源是 xlsx 判定标准**（`references/domain-checkpoints/ux-detection-items.json` 命中检测项），**第二来源是 `verificationPlan.check`**（未命中 xlsx 时启用，承载开发者声明的目标数值，xlsx 授权"按产品声明"即取自此）。check 给"测什么"，xlsx 给"怎么判"，命中时必须用 xlsx、不得抄 check（lint ③ 仍判）；未命中时 check 是合法兜底（lint ③ 跳过比对，见 `references/checkpoint-rules.md` §判据来源纪律）。

  **生成步骤（强制顺序，不可跳步）**：
  1. **读 xlsx 检测项**（v3.0 更新）：加载 `references/domain-checkpoints/ux-detection-items.json`，按 spec 测试点绑定的 `uxItemIds` 取命中的 xlsx 检测项"判定标准"和"阈值编号"。提取判定关键词（如"交集/侵入/bounds/避让区/列数递增/收窄居中"）和数值（span/offset/列数/vp/倍率/阈值）
  1.5. **输出正向数值清单**（v2.7 新增，反例值防线）：列出步骤 1 从 xlsx 判定标准提取的全部数值 token（如 `span8 / offset2 / 列数 4|8|12 / 600vp / 840vp / ≤1.5倍`），写成显式白名单——xlsx 命中时这是 expected_result 取数值的**首选来源**。明确排除 issue 的 `rootCause`/`proposal`/`afterParams` 里描述的被测代码数值（反例值，如硬编码的 72vp/104vp/328vp），**禁止用反例值填充**。**若未命中 xlsx 检测项**，数值改从 `verificationPlan.check` 提取（开发者声明的目标值，合法第二来源），走步骤 B
  2. **构造预期句**：用步骤 1 的关键词和**步骤 1.5 清单内的数值**，描述"页面在目标断点下应呈现的可观测状态"——主语用 xlsx 判定标准的判定对象（如"可交互控件 bounds"、"GridCol 内容区"、"Tab 栏"），谓语用 xlsx 判定标准的判定动词（如"未与避让区产生交集"、"切换为 N 列"、"收窄至 spanN"）。**数值只能从步骤 1.5 清单取**，取自 issue 字段（rootCause/proposal/afterParams）的数值一律违规（详见 `references/checkpoint-rules.md` §反例值禁止）
  3. **命中检查**（v2.7 修订，两级来源）：若 spec 测试点绑定了 uxItemIds（命中 xlsx 检测项），expected_result **必须**取 xlsx 判定标准填充（强制，不可改写；此时抄 check 文本会被 lint ③ 判复制违规）。**若未绑定 uxItemIds（未命中），expected_result 用 `decisions.json` 的 `verificationPlan.check` 填充——这是合法第二来源（不再降级为 unknown）**：check 含可观测数值（vp/列/格/TH/%）→ `compliance=ok` 计入通过率；check 无可观测数值（如"无崩溃白屏"）→ `compliance=unknown`（② 诚实降级，是判据不可观测非来源问题）。lint ③ 对未命中用例跳过 check 相似度比对。
  4. **写后强制自校**（根因修复 v2.6；v2.7 区分命中/未命中）：写完全部 expected_result 后，逐条审问——**xlsx 命中用例**"核心动词/名词来自 xlsx 判定标准还是来自 check/changeSummary？"答不出自 xlsx 的，标来源违规并重写；**xlsx 未命中用例**直接取 check（合法第二来源），跳过此自校。具体审问方法（仅命中用例）：高亮 expected_result 中的每个动词和名词，逐个回溯——"交集""侵入""bounds""收窄""切换""占 N/M"来自 xlsx 判定标准（合规）；"不变形""宽度合理""居中显示""不被遮挡""不溢出"来自 check 或自然语言（命中用例违规，需重写为 xlsx 数值表达）。此自校在 lint 之前执行，是第一道防线；lint 是兜底第二道

  4.5. **数值来源审计**（v2.7 新增，反例值防线）：步骤 4 的动词/名词自校之外，**逐个数值 token 回溯来源**——expected_result/checkpoint 里每个数值必须能在步骤 1.5 的正向清单中找到。命中以下任一即违规并重写（或降级 `compliance=unknown`）：① 数值来自 issue 的 `rootCause`/`proposal`/`afterParams`（反例值，如"非硬编码 72vp"中的 72vp）② 数值不在步骤 1.5 清单且不在 xlsx 判定标准 ③ 含"硬编码/写死/固定值"等代码实现层词汇。审问口诀："这个数是从 xlsx 判定标准读到的，还是从 issue 抄的？"答不出自 xlsx 即重写。lint ⑤ anti-value 是此自校的机械兜底

  **正反例**：
  ```
  issue: B02-UI-003 编辑页安全区（avoid-area 域）
  verificationPlan.check: "横屏下编辑页内容不被侧边挖孔/圆角遮挡"

  ❌ 从 check 改写（起点是 check）：
     expected_result: "横屏下编辑页内容不被侧边挖孔/圆角遮挡、expandSafeArea 覆盖四方向"
     → 与 check 词集高度重叠（"不被侧边挖孔/圆角遮挡"完全相同），相似度 0.85

  ✅ 从域分册推导（起点是 avoid-area.md 判定规则）：
     域分册规则: "在避让区域内，应用窗口内容被遮挡且无法响应用户点击事件"
     域分册数值: 底部导航条 28vp / 折痕区 上16vp 下40vp
     expected_result: "编辑页可交互控件 bounds 均未与系统避让区产生交集，28vp 底部导航条避让区上方无遮挡控件，SafeAreaEdge.START/END 双向避让生效"
     → 与 check 几乎不共享词汇（"交集/侵入/bounds/避让区"来自域分册，"不被遮挡"来自 check），相似度 <0.3
  ```

  **禁止来源**（v2.7 修订，同 `references/checkpoint-rules.md` 禁止来源节）：不得直接取 `proposal` / `rootCause` / `afterParams` / `changeSummary` 的文本作为 expected_result（这些是被测代码改述，含反例值）。**`verificationPlan.check` 已解禁**：未命中 xlsx 时作合法第二来源（见步骤 3），lint ③ 对未命中用例跳过 check 相似度比对。`assets/checkpoint_source_lint.py` 对 expected_result 仍做更严检查（阈值 0.5 + 硬违规）——但仅针对仍禁的 proposal/rootCause/afterParams/changeSummary；lint 是**兜底**而非主力，正确执行上述生成步骤后 lint 不应触发 ③；若 ③ 仍频繁触发，说明 xlsx 命中用例抄了 check（真违规），应回溯生成步骤

**字段**：
- `id`：`ADAPT-{域缩写}-{序号}-{PHONE|FOLD|TRI|TAB}`
- `title`（v3.1 新增）：`{设备类型}{断点范围}下{页面名}验证{验证意图}`。设备类型=直板机/折叠屏/平板，断点范围=验证涉及的断点（单断点写"lg 断点"，多断点写"sm→md"/"sm→lg"表示跨越），页面名从 route-map 或 app_card.md 取，验证意图=核心适配意图不写具体数值（数值在 checkpoint 里）。示例："平板 lg 断点下积分明细页验证内容区居中限宽"、"折叠屏 sm→md 断点下景点页验证列表列数切换"
- `level`：L1（继承测试点定级；静态声明校验类为 L2）
- `form`：单个设备类型（`phone` / `foldable` / `trifold` / `tablet`）——用例级，与 verificationPlan 项 form 一致
- `verifyStates`（v2.2.112 契约透传）：透传 spec verificationPlan 项的 `verifyStates` 数组（`[{orientation, breakpoint}]`）——开发流水线按**计划验证形态**关联（`form + orientation` 复合词如 `tablet-landscape`），不由 Workflow 从动作文本提取；多形态分别列出、数组每个 state 对应一组 checkpoint（到达 action + 断点 checkpoint + 布局 checkpoint，见 v1.4 展开规则）。阶段 3 转换据此构建 stateMap（见 stage3「流水线契约产物」节）
- `issueId` / `domain` / `page` / `chainSource` / `routeId`：透传测试点
- `requires`：设备类型门禁（见下表），不匹配设备 skip 不进分母
- `preconditions`：明确 firstLaunch、loginState、startAnchor 与 availableStartAnchors，按 SKILL.md 的起始锚点规则生成，不使用旧引擎的 null 前置条件约定。
- `postconditions`：没有额外收尾要求时可为 null；用例启动及状态恢复由 Runner 和 execution-plan.json 负责。
- **`compliance` 字段传播**（根因修复 v2.6）：阶段 1 spec 中测试点标了 `compliance: "unknown"` 的，阶段 2 生成的**每条**对应用例**必须**在 JSON 中继承 `"compliance": "unknown"` 字段。未传播此字段会导致 lint 扫描时只看到"无数值"而标为硬违规，而非识别为"已合规降级"。检查方法：生成完 ADAPT 用例后，grep 01-test-spec.json 中所有 `"compliance": "unknown"` 的测试点 ID，确认 02-test-cases.json 中该测试点的每条用例都有 `"compliance": "unknown"` 字段

| form | requires | 说明 |
|---|---|---|
| `phone` | `{"phone": true}` | 仅手机（非折叠屏非平板，竖屏 sm 断点可达）；不匹配设备 skip 不进分母。phone ADAPT 用例验证 sm↔md 断点切换，平板竖屏起始已是 md 无法复现 |
| `foldable` | `{"foldable": true}` | 仅折叠屏（driver.is_foldable 匹配） |
| `trifold` | `{"trifold": true}` | 仅三折叠（v2.2.45：分类口径同 device_gate——name/model 含「mate xt」或 SN 注册）；M 档 md 判据同 foldable、G 横 lg 判据同 tablet |
| `tablet` | `{"models": ["<横屏可达 lg 的 model>"]}` | models 子串匹配 `const.product.model`，大小写不敏感 |

> **requires 与 form 一致**：foldable 用例必须 `requires.foldable=true`；tablet 用例必须 `requires.models` 含能横屏达 lg 的 model；phone 用例必须 `requires.phone=true`。执行 agent 收到的用例都已通过门禁——它不做形态可达性推理，只按 ADAPT 用例内联判据 的验证方法学判定。

> 形态切换与适配效果分成两个 checkpoint：适配效果错可能源于断点没切（基础设施问题），也可能源于切了但布局没跟（页面问题）。分开能定位根因。

### UX-HEALTH 用例（L1 页面级健康检查，category=ux-health，标准隔离，v5.3 按 targetForms 声明分形）

**v5.3 按 targetForms 声明分形**：1 页 → 按 issue 的 targetForms 声明（同 ADAPT）生成 N 条设备专用用例。**不依赖在线设备探测结果**——targetForms 声明了哪些设备类型就生成哪些设备类型的用例，无在线设备的类型生成用例后在阶段3执行时 skip（不进通过率分母），与 ADAPT 用例的设备类型生成逻辑完全一致。每条用例绑一种设备类型（`requires` 门禁），导航 action 在进入页面前先约束设备形态，判定阈值以所选 ux-judge 为准。直板机不生成遮挡 action。

**分形规则**：

| 设备类型 | 用例数 | id 后缀 | title 后缀 | 导航 action 形态约束 | 检测 action | stepsOverride |
|---|---|---|---|---|---|---|
| 直板机 | 1 条 | `-PHONE` | `phone` | 不加设备形态 | 静态+键盘+弹窗（无遮挡） | 40 |
| 平板 | 2 条 | `-TAB-LAND` / `-TAB-PORT` | `tablet-横屏` / `tablet-竖屏` | 确保横屏/竖屏 | 静态+键盘+弹窗+遮挡 | 80 |
| 折叠屏 | 3 条 | `-FOLD-CLOSE` / `-FOLD-LAND` / `-FOLD-PORT` | `foldphone-折叠态` / `foldphone-展开态横屏` / `foldphone-展开态竖屏` | 确保折叠态/展开态横屏/展开态竖屏 | 静态+键盘+弹窗+遮挡 | 100 |
| 三折叠 | 5 条 | `-TRI-CLOSE` / `-TRI-LAND` / `-TRI-PORT` / `-TRI-FULL-LAND` / `-TRI-FULL-PORT` | `trifold-外屏` / `trifold-内屏双屏横屏` / `trifold-内屏双屏竖屏` / `trifold-全屏横屏` / `trifold-全屏竖屏` | 确保外屏/内屏双屏横屏/内屏双屏竖屏/全屏横屏/全屏竖屏 | 静态+键盘+弹窗+遮挡 | 100 |

> **v2.2.45 trifold id 前缀消歧**：三折叠用例 id 后缀统一加 `TRI-` 前缀（`-TRI-CLOSE` 等）——此前与折叠屏共后缀（`-FOLD-CLOSE`），targetForms 同时声明 foldable+trifold 时会生成两条同 id 用例，阶段 3 用例目录 `cases/{id}/` 直接冲突。

**test_steps 结构（按设备类型差异化）**：

直板机（4 步）：
```
1. [导航 action：route-map steps 压缩为 1 句，逗号串联，不加设备形态]
   checkpoint: "{页面名}进入成功"
2. [静态检测 action（固定）]
3. [键盘遮挡 action（固定）：点击输入框唤起键盘，完毕后收起]
4. [弹窗遮挡 action（固定）：触发弹出框检查，无则跳过]
```

平板（5 步，横屏/竖屏各 1 条）：
```
1. [导航 action：确保设备处于横屏/竖屏（若已是则保持，否则调用旋转工具切换），启动应用，进入页面]
   checkpoint: "设备已横屏/竖屏，{页面名}进入成功"
2. [静态检测 action（固定）]
3. [键盘遮挡 action（固定）]
4. [弹窗遮挡 action（固定）]
5. [遮挡逐行扫描 action（固定）：下滑到顶→逐行扫描→上滑检查]
```

折叠屏（5 步，折叠态/展开态横屏/展开态竖屏各 1 条）：
```
1. [导航 action：确保折叠屏处于折叠态/展开态横屏/展开态竖屏（若已是则保持，否则调用折叠工具/旋转工具切换），启动应用，进入页面]
   checkpoint: "折叠屏已折叠/已展开且横屏/已展开且竖屏，{页面名}进入成功"
2. [静态检测 action（固定）]
3. [键盘遮挡 action（固定）]
4. [弹窗遮挡 action（固定）]
5. [遮挡逐行扫描 action（固定）：下滑到顶→逐行扫描→上滑检查]
```

三折叠（5 步，外屏/内屏双屏横屏/内屏双屏竖屏/全屏横屏/全屏竖屏各 1 条）：
```
1. [导航 action：确保三折叠处于外屏（折叠态）/内屏双屏横屏/内屏双屏竖屏/全屏横屏/全屏竖屏（若已是则保持，否则调用折叠工具/全屏工具/旋转工具切换），启动应用，进入页面]
   checkpoint: "三折叠已折叠（外屏）/已展开内屏双屏且横屏/已展开内屏双屏且竖屏/已全屏且横屏/已全屏且竖屏，{页面名}进入成功"
2. [静态检测 action（固定）]
3. [键盘遮挡 action（固定）]
4. [弹窗遮挡 action（固定）]
5. [遮挡逐行扫描 action（固定）：下滑到顶→逐行扫描→上滑检查]
```

- **导航 action 形态约束（v5.0 新增）**：导航 action 在进入页面前先约束设备形态。先读 `<device_state>` 判断当前形态，已是目标态则跳过切换；不是则调用 `set_rotation` / `fold_display` 切换到目标态，再启动应用进入页面
  - phone：不加设备形态约束，直接"从稳定首页点击「XX」..."
  - tablet-横屏："确保设备处于横屏（若已是横屏则保持，否则调用旋转工具切换到横屏），从稳定首页点击「XX」..."
  - tablet-竖屏："确保设备处于竖屏（若已是竖屏则保持，否则调用旋转工具切换到竖屏），从稳定首页点击「XX」..."
  - foldphone-折叠态："确保折叠屏处于折叠态（若已折叠则保持，否则调用折叠工具折叠），从稳定首页点击「XX」..."
  - foldphone-展开态横屏："确保折叠屏处于展开态并旋转到横屏（若已展开且横屏则保持；若已展开但非横屏，调用旋转工具切换到横屏；若已折叠，先调用展开工具展开再旋转到横屏），从稳定首页点击「XX」..."
  - foldphone-展开态竖屏："确保折叠屏处于展开态并旋转到竖屏（若已展开且竖屏则保持；若已展开但非竖屏，调用旋转工具切换到竖屏；若已折叠，先调用展开工具展开再旋转到竖屏），从稳定首页点击「XX」..."
  - trifold-外屏："确保三折叠处于折叠态外屏（若已折叠则保持，否则调用折叠工具折叠），从稳定首页点击「XX」..."
  - trifold-内屏双屏横屏："确保三折叠处于展开态内屏双屏并旋转到横屏（若已展开且横屏则保持；若已展开但非横屏，调用旋转工具切换到横屏；若已折叠，先调用展开工具展开再旋转到横屏），从稳定首页点击「XX」..."
  - trifold-内屏双屏竖屏："确保三折叠处于展开态内屏双屏并旋转到竖屏（若已展开且竖屏则保持；若已展开但非竖屏，调用旋转工具切换到竖屏；若已折叠，先调用展开工具展开再旋转到竖屏），从稳定首页点击「XX」..."
  - trifold-全屏横屏："确保三折叠处于全屏（全面板）且横屏（若已全屏且横屏则保持；若已全屏但非横屏，调用旋转工具切换到横屏；若未全屏，先调用全屏工具全屏再按需旋转），从稳定首页点击「XX」..."
  - trifold-全屏竖屏："确保三折叠处于全屏（全面板）且竖屏（若已全屏且竖屏则保持；若已全屏但非竖屏，调用旋转工具切换到竖屏；若未全屏，先调用全屏工具全屏再按需旋转），从稳定首页点击「XX」..."
- **页面名来源**：从 route-map 最后一步的 `expectPage` 取，或从 app_card.md 页面清单取用户可见名。**不用代码组件名**
- **静态检测 action（固定）**：action = "查看页面标题、功能卡片、图片文字，检查所有字体大小和所有图片高度；在页面不同位置上下滑动；查看页面左右两侧"。checkpoint 中判定阈值以所选 ux-judge 为准。
- **滑动安全区域约束**（阶段 3 脚本生成强制执行）：
  - **上下滑动**：起始坐标避开顶部状态栏（y ≥ 屏高×10%）和底部导航栏（y ≤ 屏高×90%）
  - **左右滑动**：起始坐标避开屏幕最左侧10%（x ≥ 屏宽×10%）和最右侧10%（x ≤ 屏宽×90%）
  - 约束由 `hypium_lib.py` 的 `swipe()` 和 `swipe_horizontal()` 方法自动强制执行，生成脚本时无需额外处理
- **检测 action 固定不变**：所有页面通用，action/checkpoint 文本见 `references/case-format-guide.md` 的 UX-HEALTH 模板表。判定细节由 所选 `ux-judge` 的规则与证据要求由该 Skill 完成多模态判定
- **执行顺序轻→重**：静态 → 键盘 → 弹出框 → 遮挡
- **全量执行 + 独立判定 + 汇总**：各检测项全跑完，某条不通过不阻断后续，每条独立记结果，最后汇总
- **MainEntry+HomePage 合并**：合并为 1 条"首页"用例

**字段**：
- `id`：`UX-HEALTH-{页面缩写}-{序号}-{PHONE|TAB-LAND|TAB-PORT|FOLD-CLOSE|FOLD-LAND|FOLD-PORT|TRI-CLOSE|TRI-LAND|TRI-PORT|TRI-FULL-LAND|TRI-FULL-PORT}`
- `title`：`{页面名}执行UX健康检查 - {设备后缀}`（如"首页执行UX健康检查 - tablet-横屏"）
- `level`：`L1`
- `form`：`phone` / `tablet` / `foldable` / `trifold`
- `issueIds[]`：透传测试点（页面级溯源）
- `requires`：**声明**（同 ADAPT）——phone 用例 `requires.phone=true`；tablet 用例 `requires.models=[...]`；foldable 用例 `requires.foldable=true`；trifold 用例 `requires.trifold=true`
- `category`：`ux-health`（生成阶段标记；阶段 3 转换时 detectionItems 以对象引用所选 ux-judge 规则，并按其证据要求填写 evidence）
- `stepsOverride`：phone=40，tablet=80，foldable=100，trifold=100
- `expected_result`：`{页面名}UX健康检查全通过（{设备后缀}），无遮挡/键盘/弹窗/留白/滑动区域/大图大字布局问题`（直板机不含遮挡）
- `preconditions`：使用结构化的 firstLaunch、loginState、startAnchor 和 availableStartAnchors；`postconditions` 无要求时可为 null。

> **标准隔离**：UX-HEALTH使用任务指定UX Skill的公开规则；ADAPT使用修改项的内联判据。两者均按该版本公开输入与证据契约交付，不依赖内部提示词文件。

> **v5.3 vs v5.0**：v5.0 按"声明的设备类型"生成但实际执行时依赖在线设备探测结果，无在线设备的类型不生成用例。**v5.3 改为与 ADAPT 完全一致**：按 issue 的 targetForms 声明生成用例，不管有没有在线设备都生成，无在线设备的类型在阶段3执行时 skip（不进通过率分母）。导航 action 在进入页面前先约束设备形态（旋转/折叠/展开），判定阈值以所选 ux-judge 为准。直板机不生成遮挡 action。

---

## 三折叠镜像生成（v2.2.45）

**背景**：targetForms 声明不含 trifold 的 issue（如 BT-UI-001 只声明 phone/tablet/foldable）不会走 v5.3 分形生成三折用例——但三折叠与折叠屏共享「展开后 md 断点适配」语义（XT M 档 712-776vp=md、G 横 1107vp=lg），fold 家族覆盖目标天然包含三折。镜像规则补上这个缺口：**生成阶段探测到三折叠在线 + issue targetForms 含 foldable（且不显式含 trifold）→ 在生成 fold 用例的同时，为该 issue 的测试点镜像生成三折叠用例**。

**触发条件**（生成期设备探测，与 device_gate.py classify 同口径）：
- 在线设备分类 = trifold：name/model 含 `mate xt`（v1.9 trifold_keywords，先于 `mate x` 检查——超串），或 SN 在 device-registry.json sn_registry 注册为 trifold
- issue targetForms 含 `foldable` 且不含 `trifold`（显式声明 trifold 的走 v5.3 正常分形，无需镜像）

**镜像用例集**（每命中 1 个测试点追加）：

| 镜像用例 | 数量 | 判据来源 | 形态目标 |
|---|---|---|---|
| `ADAPT-{域}-{序号}-TRI` | 1 | 同 `-FOLD` 用例的 xlsx/域分册判据（M 档 md：列数递增/居中限宽等） | F 折叠外屏（sm 基线）→ 展开 M 档 md；action 用 trifold 模板（见断点模式） |
| `ADAPT-{域}-{序号}-TRI-FULL` | 0-1 | 同 `-TAB` 用例的 lg 判据（G 横 1107vp=lg：三列/全宽双缘等）；**仅当测试点 verifyStates 含 lg 断点项时生成** | G 全开横屏 lg；action："全开三折叠并旋转至横屏使窗口宽度跨过 840vp 进入 lg 断点（若已全开且横屏则保持，否则先调用全屏工具全开再按需旋转）" |
| `UX-HEALTH-{页面}-{序号}-TRI-{CLOSE\|LAND\|PORT\|FULL-LAND\|FULL-PORT}` | 5 | UX-HEALTH 标准隔离体系（与设备类型无关） | 复用 v5.3 三折叠分形模板（5 步结构 + trifold 导航 action 措辞，见上节） |

**字段约定**：
- `form: "trifold"`、`requires: {"trifold": true}`（与 device_gate 闸门二级细筛对齐）
- `mirror_of`：溯源字段（`ADAPT-...-TRI` → `ADAPT-...-FOLD`；`-TRI-FULL` → `ADAPT-...-TAB`；UXH 镜像 → 对应页面测试点 id）——报告可区分「声明生成」与「镜像生成」
- `stepsOverride: 100`（同 foldable/trifold 正常生成）
- ADAPT 镜像的 expected_result/checkpoint 判据生成规则与被镜像用例完全同源（xlsx 命中→域分册数值表达；lint ③ 同样生效），仅形态条件措辞不同（"三折叠展开 M 档 md 断点下…"替换"折叠屏展开 md 断点下…"）

**迟到三折叠（用户裁决）**：生成期无 trifold 在线 → 不镜像生成；执行期三折叠才接入 → device_gate 打 WARN（形态覆盖缺口），需回阶段 2 重放生成镜像用例，**不自动补跑**。

**与家族扇出的关系**：镜像只管生成侧补 trifold 用例；执行侧 foldable 用例的 wide/standard 家族扇出（Pura X Max 阔折 + X5/6/7 普折各执行一次）见 `stage3-test-exec.md` 4b——两机制独立：fold 用例扇出在折叠家族之间，镜像用例绑定 trifold 类设备。

---

## 设备能力探测与 requires 绑定（ADAPT + UX-HEALTH 用例，生成前执行）

探测在**生成阶段**（阶段 2 写用例时）用 hdc 命令执行，不是 agent 运行时。探测结果决定 requires 怎么绑：

1. `hdc list targets` 列在线设备；无设备在线 → requires.models 留占位（`<lg可达设备model>`），阶段 3 校准
2. 逐台探测（三类型全覆盖）：
   - 型号：`hdc -t <serial> shell param get const.product.model`（requires.models 对该值做子串匹配，大小写不敏感）
   - 产品名：`hdc -t <serial> shell param get const.product.name`（用于折叠屏关键词匹配，见下）
   - **三折叠判定（v2.2.45，先于折叠屏判定——「mate x」是「mate xt」超串）**：SN 在 `references/device-registry.json` sn_registry 注册为 trifold，或型号/产品名含 `mate xt` → 该台是 trifold 类 → 触发三折叠镜像生成（targetForms 含 foldable 的测试点）
   - 折叠屏判定（三方法，任一命中即判为折叠屏；trifold 判定未命中才走此链）：
     - 方法 A：`hdc -t <serial> shell hidumper -s 3301` 查 posture（部分设备不返回数据，需兜底）
     - 方法 B：型号（const.product.model）在 `references/device-matrix.md` 折叠屏列表（Mate X5/X6/X7、Pura X、nova Flip、Pocket 2、Mate XT 系列）
     - 方法 C（v3.2 新增，兜底）：产品名（const.product.name）含以下关键词之一 → 折叠屏：`Mate X`、`Pura X`、`nova Flip`、`Pocket`、`Mate XT`
     - 命中 → `requires.foldable: true` 可用
   - 手机判定：非折叠屏（上一步三方法均未命中）且竖屏 vp 宽度 < 600（sm 断点）→ `requires.phone: true` 可用；竖屏 vp 宽度 ≥ 600 且非折叠屏 → 平板
   - 断点可达性：`hdc -t <serial> shell hidumper -s RenderService -a screen` 取分辨率，`宽度vp = 宽度px / (density_dpi/160)`，对照断点阈值（600/840/1440vp）判断该设备横屏能否达 lg
3. 按探测结果给 ADAPT + UX-HEALTH 用例绑 requires：tablet 用例绑 `requires.models`（横屏可达 lg 的在线设备 model）；foldable 用例绑 `requires.foldable:true`；phone 用例绑 `requires.phone:true`。**三种设备类型的 ADAPT + UX-HEALTH 用例统一门禁：无匹配在线设备 → 该类型全部用例 skip，不进通过率分母**

> 设备探测由 device_gate.py、设备注册表与 Hypium Runner 负责，依据实际设备证据绑定 requires。

---

## 前置/后置条件

| 条件 | ADAPT / UX-HEALTH 用例 |
|---|---|
| 前置（phone） | 启动态 + 竖屏形态（「应用已启动；设备处于竖屏的 sm 断点」） |
| 前置（foldable） | 启动态 + 折叠态（「应用已启动；设备处于折叠态的 sm 断点」） |
| 前置（tablet） | 启动态 + 竖屏形态（「应用已启动；设备处于竖屏的 md 断点」） |
| 后置（默认） | 操作完成；可继续其他测试 |
| 后置（断点用例） | 设备形态已恢复初始状态；可继续其他测试 |

> 前置条件**不假设朝向和断点**（见 `references/case-format-guide.md` 前置条件规则）——设备启动时朝向由用户上次使用决定，平板可能竖屏也可能横屏启动。前置条件只声明"应用已启动；设备当前断点由运行态 displayBounds 决定"，断点和朝向由 step 主动设置。大屏平板（≥1440vp）竖横屏都是 xl 断点但高宽比不同，必须用"确保设备处于横/竖屏（若已是则保持）"覆盖同断点不同朝向场景。

## title 规范

- **ADAPT**：行为陈述句，含「进入 X 页 + 设备/形态 + 预期」，10-30 字（❌ 景点列表适配 → ✅ 进入景点页并在折叠屏展开态下检查列表双列居中限宽）
- **UX-HEALTH**：`{页面名}执行UX健康检查 - {设备后缀}`（如"首页执行UX健康检查 - tablet-横屏"）

action/checkpoint 的完整格式标准、导航展开、禁止话术清单见 `references/case-format-guide.md` 与 `references/checkpoint-rules.md`。

---

## 质量门禁清单（写盘前强制）

- [ ] **requires 与 form 一致（v2.2.17 硬项，run-195809 实证反例）**：phone 用例 `requires.phone=true`（不得绑 models）；tablet 用例 `requires.models` 只含平板型号；foldable 用例 `requires.foldable=true`（不得绑其他类型型号）——错填会在阶段3 设备闸门处连累正确类型设备也无法执行（如 FOLD 用例绑平板型号，折叠屏在场仍全 skip）
- [ ] **数量**：1 测试点 = 其 verificationPlan 设备类型项数 N 条用例，id 含设备类型后缀
- [ ] **设备类型全覆盖**：测试点 verificationPlan 的每种 form 都生成了对应用例（phone/foldable/tablet），不遗漏
- [ ] **同设备合并 + verifyStates 展开**：同 form 的多断点验证合进同一条用例 test_steps 序列，未拆多条；**按 verificationPlan 项 verifyStates 数组逐元素展开**（v1.4），数组每个 state 都有对应的到达 action + checkpoint 步骤，数组长度 = checkpoint 步骤数，不漏断点
- [ ] **verifyStates 契约透传**（v2.2.112）：每条 ADAPT 用例 JSON 携带 spec verificationPlan 项的 `verifyStates` 数组（`[{orientation, breakpoint}]`）——开发流水线按计划形态关联的结构化字段（不由 Workflow 从动作文本提取），lint `missing_verify_states` 机械校验
- [ ] **标题行为性**：title 是行为陈述句，非名词短语
- [ ] **checkpoint ≥15 字**：含形态/断点条件（ADAPT）或可见检测对象（UX-HEALTH）+ 预期判据，无禁止话术（含 v2.3 新增：比例协调/宽度合理/内容密度合理/布局协调/视觉协调/不变形）
- [ ] **负向存在性子句带容器锚点**（v2.2.99）：「无指示器/指示器关闭/无圆点」类子句与容器/组件锚点（Swiper/轮播/容器/TabBar…）同子句——无锚子句进判定后 LLM 全截图猎取目标形状，系统胶囊/状态栏 glyph 易被误认成应用元素（run-20261013-163359 ADAPT-SIZE-002-FOLD 误判回灌）；scenario_coverage_lint 硬违规 `unanchored_negative_check` 机械拦截
- [ ] **判据可观测性**（ADAPT 强制，v2.3）：每个 ADAPT checkpoint + expected_result 至少含 1 个数值模式（`\d+列|span\d+|offset\d+|\d+vp|TH-\d+|≥\d+%|≤\d+vp|\d+格|\d+/\d+`），否则标 `compliance=unknown` 降级为功能冒烟——禁止无数值话术填充
- [ ] **反自证**（ADAPT 强制，v2.7 修订）：**xlsx 命中用例**——expected_result 的核心动词/名词来自 xlsx 判定标准（如"交集/侵入/bounds/列数递增/收窄居中"），不得抄 `verificationPlan.check`；**xlsx 未命中用例**——expected_result 取自 `verificationPlan.check` 合法第二来源，此时与 check 高相似是预期（lint ③ 已跳过比对，不算违规）。自检方法：先确认用例 uxItemIds 是否为空（判定命中/未命中），命中用例逐条问"动词/名词从 xlsx 还是 check 抄的"，未命中用例直接用 check 即可。相似度阈值仅对命中用例生效：expected_result 与 check < 0.5
- [ ] **写后自校执行**（v2.6）：expected_result 生成步骤 4 已执行——逐条高亮 expected_result 动词/名词，回溯来源，命中 check/changeSummary 措辞（"不变形""宽度合理""居中显示""不被遮挡"等）的已重写为域分册数值表达
- [ ] **反例值/数值来源审计**（v2.7）：步骤 4.5 已执行——checkpoint/expected_result 的每个数值 token 都能在步骤 1.5 正向清单或域分册中找到；无取自 issue `rootCause`/`proposal`/`afterParams` 的反例值（如"非硬编码 72vp""替代固定 104vp"中的 72vp/104vp）；无"硬编码/写死/固定值"等代码实现层词汇。命中即重写为域分册正向数值或降级 `compliance=unknown`
- [ ] **verifyStates 覆盖**（v1.4）：用例 test_steps 的 checkpoint 覆盖了 spec verificationPlan 项 verifyStates 数组的每个可达 state——每个 state.breakpoint 都有对应 checkpoint 步骤，不漏断点（lint ⑥ 结构版机械兜底；旧格式无 verifyStates 时回退正则）。对照 verifyStates 数组逐个 state 核对，漏即补 checkpoint 步骤
- [ ] **compliance 传播**（v2.6）：spec 中标 `compliance=unknown` 的测试点，其每条用例 JSON 都继承了 `"compliance": "unknown"` 字段——未传播会导致 lint 误报"无数值"硬违规
- [ ] **导航完整性**：从入口到目标页完整导航链，无跳页，与 spec 的 pageNavigation 一致
- [ ] **action 动词开头**：以点击/输入/滑动/旋转/展开/折叠开头；禁止查看/观察/验证开头（形态观察步骤的例外见 case-format-guide）
- [ ] **形态切换设备可执行**：ADAPT 用例的形态动作是折叠/展开/旋转等真机动作，不是窗口拉伸
- [ ] **无 step 级 form**：test_steps 项只有 action+checkpoint，未写 form 字段（schema `additionalProperties:false` 会拒绝）
- [ ] **requires 与 form 一致**：phone 用例 `requires.phone=true`；foldable 用例 `requires.foldable=true`；tablet 用例 `requires.models` 含可达 lg 的 model；ADAPT 与 UX-HEALTH 均声明 requires（按设备类型门禁）
- [ ] **ADAPT checkpoint 来源门禁**（强制）：展开用例前检查 spec 的 `uxItemIds`——非空 → checkpoint/expected_result 从 xlsx 判定标准取值；为空 → 必须确认 spec 标了 `compliance=unknown` 且记录了遍历原因，否则**阻断生成，回退阶段1补做 xlsx 命中**
- [ ] **UX-HEALTH 分形**（v5.3）：UX-HEALTH 测试点 1 页 → 按 issue 的 targetForms 声明生成 N 条设备专用用例（同 ADAPT，不依赖在线设备探测）；phone 1条4步、tablet 2条5步、foldable 3条5步、trifold 三折 5条5步（`TRI-CLOSE`/`TRI-LAND`/`TRI-PORT`/`TRI-FULL-LAND`/`TRI-FULL-PORT`）；导航 action 在进入页面前先约束设备形态；phone 不生成遮挡 action；弹窗遮挡 action 含状态复位；`requires` 声明门禁；字号阈值 X 按设备类型预填；`stepsOverride: phone=40, tablet=80, foldable=100, trifold=100`
- [ ] **三折叠镜像**（v2.2.45）：探测到 trifold 在线 + issue targetForms 含 foldable 且不含 trifold → 已镜像生成 ADAPT-TRI（判据同 FOLD）+ ADAPT-TRI-FULL（仅当 verifyStates 含 lg；判据同 TAB lg）+ UX-HEALTH 5 条 TRI- 用例；镜像用例带 `mirror_of` 溯源字段、`form=trifold`、`requires.trifold=true`、`stepsOverride=100`；生成期无 trifold 在线则不镜像（迟到三折叠由阶段 3 闸门 WARN，回本阶段重放）
- [ ] **视觉验证规则内嵌**：遮挡/截断/留白/重叠类 checkpoint 的 action 内嵌了 `verification-rules.md` 的滑动/停滞/`<ui_tree>`/区域检查流程
- [ ] **verificationPoints 覆盖**：用例 checkpoint 覆盖测试点全部 verificationPoints 的关键名词
- [ ] **绑定溯源**：每条用例 issueId 可溯源，checkpoint 对应 rootCause/proposal
- [ ] 前置条件明确首次启动、登录状态和重启可达锚点，并通过 execution-plan.json 及脚本模板校验。
- [ ] **ADAPT 模板化**（v3.1）：导航压缩为 1 步（route-map steps 逗号串联）；title 含设备类型+方向+断点+页面名+验证内容；验证 action 精简为"检查XX"（检测方法由 agent_prompt 承担）

> **写盘后机械兜底**（v2.5）：以上门禁靠 LLM 自检，不可靠时由 `assets/checkpoint_source_lint.py` 兜底——阶段 2 写盘后、阶段 3 前运行，机械扫描 02-test-cases.json 的 ADAPT 用例，确定性拦截笼统话术/无数值/复制 check/域数值脱节四类违规，违规用例标 `compliance=unknown`。**lint 是兜底而非主力**：若严格执行了 expected_result 生成步骤（从域分册出发 → 不看 check 用词），lint 相似度检查不应触发；lint 频繁触发相似度违规说明生成时未从域分册出发，应回溯生成步骤而非依赖 lint 纠错。详见 `references/stage3-test-exec.md` 执行前检查。

---

## 产物 schema（02-test-cases.json）

```json
{
  "suite": { "id": "MULTIFORM-SUITE", "name": "一多适配测试用例集（UX适配 + UX健康检查）" },
  "adaptTestCases": [
    {
      "id": "ADAPT-SIZE-001-FOLD",
      "issueId": "B02-UI-001",
      "title": "进入景点页并在折叠屏展开态下检查列表双列居中限宽",
      "level": "L1",
      "form": "foldable",
      "verifyStates": [
        { "orientation": "collapsed", "breakpoint": "sm" },
        { "orientation": "expanded", "breakpoint": "md" }
      ],
      "domain": "size-layout",
      "page": "features/home/src/main/ets/pages/Attractions.ets",
      "routeId": "R-B02-ATTRACTIONS",
      "requires": { "foldable": true },
      "chainSource": { "issueId": "B02-UI-001", "batchId": "B02", "rootCause": "列表未按断点递增列数、未限宽居中" },
      "preconditions": "应用已启动；设备处于折叠态的 sm 断点",
      "test_steps": [
        { "action": "点击底部「首页」入口", "checkpoint": "进入 HomeView，轮播图与首页内容区展示" },
        { "action": "在首页热门景点区点击「更多」", "checkpoint": "进入 Attractions 景点列表页，景点以单列展示" },
        { "action": "展开折叠屏使窗口宽度进入 md 断点", "checkpoint": "屏幕已展开，窗口宽度处于 md 断点" },
        { "action": "查看页面 UI 结构判定滑动：区分水平/垂直滚动组件；对垂直滚动组件下滑回顶（连续2次无变化即停），逐屏上滑检查中间区域，到底检查底部导航栏遮挡", "checkpoint": "景点列表双列居中限宽，各区域无重叠压盖、无边缘裁切，滚动条随内容收窄不贴屏幕边缘" }
      ],
      "expected_result": "折叠屏展开 md 断点下景点列表双列、内容居中限宽、滚动条不贴边",
      "postconditions": "设备形态已恢复初始状态；可继续其他测试"
    },
    {
      "id": "ADAPT-SIZE-001-TAB",
      "title": "进入景点页并在平板横屏 lg 下检查列表三列居中限宽",
      "form": "tablet",
      "requires": { "models": ["SGT-AL10"] },
      "test_steps": [
        { "action": "点击底部「首页」入口", "checkpoint": "进入 HomeView，首页内容区展示" },
        { "action": "在首页热门景点区点击「更多」", "checkpoint": "进入 Attractions 景点列表页" },
        { "action": "旋转设备至横屏使窗口宽度跨过 840vp 进入 lg 断点", "checkpoint": "屏幕已横屏，窗口宽度处于 lg 断点" },
        { "action": "查看页面 UI 结构判定滑动并逐屏检查遮挡", "checkpoint": "景点列表三列居中限宽，滚动条随内容收窄不贴屏幕边缘" }
      ],
      "expected_result": "平板横屏 lg 断点下景点列表三列、内容居中限宽、滚动条不贴边"
    }
  ],
  "uxHealthTestCases": [
    { "id": "UX-HEALTH-HOME-001-PHONE", "issueIds": ["B01-UI-001"], "title": "首页执行UX健康检查 - phone", "level": "L1",
      "form": "phone", "page": "...", "preconditions": {"firstLaunch": false, "loginState": "any", "availableStartAnchors": ["home"], "startAnchor": {"type": "home", "text": "首页"}}, "requires": { "phone": true },
      "detectionItems": ["UX-H-01", "UX-H-02", "UX-H-03", "UX-H-04", "UX-H-05", "UX-H-06"],
      "test_steps": [ { "action": "从稳定首页", "checkpoint": "首页进入成功" } ],
      "expected_result": "6 项检测全部 pass 或 skip", "postconditions": null }
  ],
  "summary": { "totalCases": 3, "adapt": 2, "uxHealth": 1 }
}
```

完整示例见 `assets/test-cases-template.json`。MD 产物：首章概述（测试点数 → 用例数、设备类型分布）、ADAPT 用例表（`| 用例 ID | 测试标题 | 级别 | 设备类型 | requires | 前置条件 | 测试步骤 | 预期结果 |`）、UX-HEALTH 用例表、末章修改项 → 用例覆盖追溯 + 设备类型覆盖矩阵。

---

*阶段 2 版本 3.3.1（v3.2 之前见历史；v3.3.1=v2.2.92 前置硬门禁——02 生成前 spec_device_confirm.py --check 校验设备覆盖确认 receipt（spec-device-confirm.json），missing/stale/corrupt 阻断，缺口留痕不阻断；v3.2 修复折叠屏判定——加方法 C 产品名关键词匹配（const.product.name 含 Mate X / Pura X / nova Flip / Pocket / Mate XT），修复 Mate X5 因 hidumper 不返回 posture + device-matrix 缺型号被误判为 phone 的问题；v3.3=v2.2.45 折叠家族化——三折叠镜像生成（探测 trifold 在线 + targetForms 含 foldable → 镜像 ADAPT-TRI/-TRI-FULL + UXH TRI- 5 条，mirror_of 溯源）、trifold id 前缀消歧（-TRI-CLOSE 等替代与折叠屏共用的 -FOLD-CLOSE）、trifold 形态切换 action 模板（M 档 md / G 横 lg）、设备探测加三折叠判定（mate xt 先于 mate x））*

## 用例生成结束前：明确前置状态
每例写入 preconditions.firstLaunch（布尔）、preconditions.loginState（any/anonymous/loggedIn）、preconditions.startAnchor（唯一稳定key或text）；旧顶层loginState若保留须完全一致。不确定先结合源码确认，禁止默认全部loggedIn。首次启动要求与登录状态独立；引导、隐私、登录页目标不得默认从首页开始。生成后按 SKILL.md 执行前状态规划生成 execution-plan.json；不能在生成阶段主动清数据、登录或退出。

### 起始锚点选择规则
`preconditions.startAnchor` 必须含 `type` 枚举 home/login/onboarding，外加唯一 key 或 text。另记录 `availableStartAnchors`（类型数组），仅列满足本例登录状态及引导要求后，源码与设备证据确认重启可直接到达的起点，不能把点击后才能到达的页面列入。生成后脚本与执行模板都校验以下规则：
- 普通用例先完成非被测引导；在不改变本例登录前置条件的范围内，只要home可达就必须选择home。
- 未登录且登录阻塞首页时使用login；不能为了home擅自登录。登录页若需要从首页点击进入，则它是目标页，起始锚点仍为home。
- onboarding仅用于明确测试首次引导/首次隐私流程的用例（firstLaunch=true）；不得为了home跳过被测引导。
- firstLaunch=true使用onboarding；loggedIn不能使用阻塞登录页起点。锚点在对应用例执行时冷启动实测；生成阶段只声明候选起点及可达集合，不逐例提前操作设备。脚本不能只根据枚举推断应用实际状态。
示例：`{"firstLaunch": false, "loginState": "anonymous", "availableStartAnchors": ["home"], "startAnchor": {"type": "home", "key": "home_anchor"}}`。

执行顺序使用设备当前实测状态规划，不能固定首次启动优先。已登录先执行已登录/不限用例，再确认重置；未登录先执行未登录/不限；首次启动才优先引导。使用 `execution_plan.py --run-dir <run-dir> --current-state <firstLaunch|anonymous|loggedIn>`，按输出prepare_actions建立状态，未确认的重置/登录不得执行。未知状态先观察；执行失败/用户拒绝时记录前置未满足，重新观察后调整未执行部分，禁止按预期状态盲目继续。
