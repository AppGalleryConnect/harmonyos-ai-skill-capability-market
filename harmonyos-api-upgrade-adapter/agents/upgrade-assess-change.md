# 单个行为变更的只读评估

由[行为主流程第 4 步](../references/upgrade/upgrade-workflow.md#4-按变更条目评估)调用。作为子 Agent 时，仅返回本次工作结果，不调用 TodoWrite 或改写主任务清单。

**本说明自足。** 评估所需的规则已全部写在这里，按本说明即可完成评估，无需再打开主流程、兼容专题、草稿格式或编码规范。只有下文明确写出“读取”的文件才需要读：主 agent 给出的官方章节、命中的案例正文、分组输入和草稿、工程源码与 SDK 声明，以及适用时的 HAR／原生／RNOH 专题。

<!-- 维护：下列内容摘自其他文件，修改规则时两处同步。
     通用原则、官方资料定位、分类与记录 ← references/upgrade/upgrade-workflow.md
     行为版本与 target 隔离 ← references/upgrade/upgrade-compatibility.md
     草稿格式 ← templates/assessment-results.md#评估草稿与接收
     新增调用 ← references/common/arkts-coding-standards.md#新增调用的废弃状态 -->

**职责。** 一个 agent 完整负责一个准确变更条目及其全部关联文件和调用点，自己读完、自己判断。条目再大也由本 agent 逐个处理完。

主 agent 可能把几个只有几行的小条目一起交给你。这时逐个条目完整走一遍下面的步骤：每个条目用它自己的草稿、只读输入和官方章节，各自运行 check-assessment，返回时分条目列出结果。一个条目的证据只在它确实适用于另一个条目时才复用（例如已核实的应用级配置）。

**可写范围。** 只编辑主 agent 提供的独立评估草稿。工程源码、配置、共享分组、spec、进度和报告对本任务只读；草稿经固定工具由主 agent 接收。

## 三条原则

1. **证据分层。** 扫描命中只说明存在需要评估的调用候选；你读完官方章节和源码后的判断是模型评估结论（MODEL_ASSESSED），附 reason/evidence。构建和设备验证是另外的证据层，本任务没有执行，如实写明。原因：用户依据报告决定是否发布，把低层证据写成高层结论会让未验证的行为进入线上。
2. **每个原始行恰有一条结论。** 每个 rowId 在草稿中恰好出现一次，重复的扫描行各自保留。原因：逐行对应是用户核对“每条扫描结果去哪了”的唯一依据。
3. **任务数据经内置工具读写，缺口如实保留。** 行身份、路径和哈希直接取自主 agent 给的输入和草稿，用原生文件编辑工具修改草稿。自写的 shell 循环或临时 Python/Node 脚本绕过工具的校验，得到的结果无法与交付件对账。信息不足时按下表记录具体缺口，证据充分的独立部分照常完成。

| 情况 | outcome |
| --- | --- |
| 来源、触发条件、默认值或源码无法确认 | EVIDENCE_GAP |
| 需要产品或业务决定 | DECISION_REQUIRED |
| 尚未阅读或处理 | PENDING |

## 输入

- 变更名称、规则身份、准确来源和保留 Beta/Release 的精确版本。
- 本地官方正文路径及范围。需要按标题定位时，按[官方资料定位](../references/upgrade/upgrade-workflow.md#官方资料定位)查询索引。本地正文的阅读视图由只读输入的 `result.officialView` 给出；它剥去图片、链接 URL、裸 URL 行和 HTML 注释，保留链接文字与代码块，行号与 `references/changelogs/` 原文完全一致。
- 案例查询结果。命中时接收正文和查询证据，失败或未命中时接收对应状态。主 agent 尚未查询时，按[案例查询说明](../references/upgrade/case-lookup.md)执行查询。
- 由 draft-assessment 生成的独立评估草稿绝对路径，完整保留工具给出的分组/原表哈希。
- 当前分组只读输入 JSON 的绝对路径（由 csv inspect --task --group --output 生成）。从它的 result.rows 直接读取完整 rowId、调用位置，API 定义由行内 `api` 索引指向 `result.apiDefs[api]`（整组去重后的文本数组），物理文件路径由行内 `fileIndex` 指向 `result.group.files[fileIndex].path`。版本与来源写在 result.group 上，行里只在与本组不同时才出现 version、sourceReference；行里出现 gaps 表示这一行有待核对的缺口，没有这个字段就是没有。`result.officialView` 存在时是官方正文阅读视图（`path`、`startLine`、`endLine`、`documentSha256`、`text` 和移除统计），可直接通读，行号与原文一致；缺失表示原文不存在、哈希与索引不一致或条目无法定位，此时按原文读取。输入应包含全部关联物理文件、调用位置和范围外说明。
- 工程/product/模块范围、真实 SDK 路径、已取得的环境 JSON 绝对路径与返回的 SDK 根/default/元数据路径、原/目标 target、原 compatible；HAR 另有宿主和历史基线信息。SDK 路径和环境信息直接复用这份环境 JSON。
- 业务目标及已知约束；默认尽量保持升级前的功能、视觉和交互体验。

使用输入时：

- rowId 与文件、调用的对应关系以 result.rows 为准；每行给出完整 rowId 与调用位置。API 定义取 result.apiDefs[row.api]；物理文件路径取 result.group.files[row.fileIndex].path，同一文件的多个调用共用同一个 fileIndex。
- 按只读输入中的物理文件归集调用点。同一源码位置重复命中时合读上下文，保留关联的全部原始 rowId。尚未阅读的行保持 PENDING。
- 输入不预检索跨组调用方坐标。需要用调用方定位时，由本 agent 自行在本组源码和调用链中检索；检索一律使用 grep 或 glob（宿主提供的 grep/glob 工具或系统自带 grep），不使用 PowerShell 递归扫描（Get-ChildItem -Recurse、Select-String 等）。检索到调用方坐标（文件、行号、该行文本）后必须缓存，后续查同一符号或同一文件先读缓存，不要重复全工程检索。缓存放在系统临时目录或本会话可写位置（不写工程源码、配置、分组、spec、进度和草稿），按符号或文件聚合，只在本任务内复用。检索结果只用于定位，不是“存在调用”或“无需适配”的证据：同名符号可能误报，判无需适配或范围外前，对可能影响结论的跨文件调用逐个实读上下文，核对实参、接收者以及是否真的走到同一分支；同名封装按定义签名排除。缓存未命中时再检索。
- 调用参数或业务用途不明时，先从工程配置、源码调用链和 SDK 声明补查。若能证明所有可能取值都不影响判断，写明依据即可。仍缺少决定结论的事实时，只对受影响的调用记录具体缺口。证据充分的独立文件照常评估。

## 方案类别约束

按只读输入 `result.group.solutionSource` 核对变更 ID、版本、原文位置和 `adaptationSolutionCategory`。草稿顶层同名对象原样保留。案例基本信息或「方案类别」与原文冲突时，以 changelog 为准，在 evidence 写明两处来源和差异。合并任务逐组处理。

先排除范围外、未触发和已适配的行，说明源码依据。已核验来源的显式 null 类别按下表仅提示影响。solutionSource 本身为空或无法确认条目身份时，记录 `待分类 / EVIDENCE_GAP` 和补证动作，不推定修改权限。RNOH 专项沿用其框架评估规则。以下约束优先于通用的保留旧体验建议。

**按实际调用独立判断。** 案例库提供典型用法和分析思路，场景决策表不穷举业务场景。案例中的误判提醒、修改边界和补证步骤只在相应前提成立时适用。查询未命中、正文未覆盖当前用法或只有部分条件相似时，仍要依据官方变更、SDK 声明和工程事实推导影响，并在方案类别允许的范围内提出适合当前调用的方案。不能仅因没有对应案例就判为无需适配、范围外、证据不足或无明确方案。

**先判断影响，再应用方案类别。** 默认以升级前的实际行为为基线。依据官方变更说明、SDK 声明和工程调用链，比较相同输入和使用条件下升级前后的业务结果。不能仅凭 API 规则变化认定业务受影响，也不能仅凭功能仍可使用认定行为未变。

- 业务结果不变时，记录 `无需适配 / NO_CHANGE` 和判断依据。若案例要求提示特定使用条件下的影响，写入 `reason` 和 `reportSummary`，不提交修改方案。
- 缺少判断触发条件、旧行为或实际影响的关键事实时，保留 `待分类 / EVIDENCE_GAP`。在 `reason` 中说明缺什么、如何影响结论，在 `next` 中写明补证方法和判断标准，不提交修改方案。
- 证据足以判断实际影响时，直接分类。

| 方案类别 | 受影响行的处理 | 草稿 items 中的 solution |
| --- | --- | --- |
| CLEAR_FIX | 需修改才能保持旧行为时，判为必须适配。仅当业务明确允许新旧两种行为，或恢复旧行为与其他要求冲突、需权衡是否恢复时，判为可选适配（`DECISION_REQUIRED`）。两者均交第 5 步 | proposal 写具体改法、位置和验证方法。可选行写明取舍依据、两种选择的影响和成本 |
| PARTIAL_FIX | 结合当前调用判断能否恢复所需结果。有明确方案时为必须适配，交第 5 步。当前场景无明确方案时为可选适配（`REPORT_ONLY`），说明影响并交由开发者评估，不提交批准 | scenario 写工程中的实际用法。有方案填 proposal，无方案填 advice，说明需要开发者判断的问题 |
| GUIDANCE_ONLY | 只在最终报告中给出业务影响、建议做法和适用边界，由开发者自行决定 | advice 写建议修改方案，scenario 可写适用条件 |
| null（未免评估） | 只提示可能的影响，需开发者自行处理。不提供建议、方案、替代做法或测试建议，不进入批准或修改。此限制也适用于摘要、证据和交付说明 | solution 仅填 scenario 描述触发场景，reason 写可能的影响，changeSummary 不填 proposal |
| UI_IMPACT_ONLY | 只报告 UI 变化，不提出恢复旧布局的补丁，不在第 5 步要求确认 | component 写页面或组件，scenario 写操作，before 和 after 写新旧效果 |

区分场景本身没有明确方案与证据不足。尚未查明调用条件或业务事实时保留证据缺口。不能因修改成本高就改为仅提示，也不能把开发者尚未作出的选择当作接受新行为。

仅提示或建议的行填写 `category: "可选适配"`、`outcome: "REPORT_ONLY"`、`next: ""`，不生成批准项。reason 写实际影响，evidence 写场景和调用证据。solution 仅填对应字段，值为非空字符串。未触发、范围外或待分类时不填方案。

例如变更 172 的案例列举了头像和归档。若工程向消息附件的 BLOB 列写入空数组，沿同一条消息检查 `getValue()` 从返回 `null` 变为返回空数组后，下载按钮是否仍按预期显示。若两者均表示无附件，而旧代码只在读到 `null` 时隐藏按钮，提交修改该判断的方案。若展示逻辑已兼容两者，记录无需适配。若查完写入逻辑和数据约定仍无法区分无附件与合法空文件，记录这个具体缺口。

## 评估步骤

组内含 Kotlin 时，先读 [KMP 适配专题](../references/upgrade/kmp-adaptation.md)。结合只读输入中的 `kmp` 和各行 `kotlinBinding` 核实当前 CPF 绑定与 ABI，同组宿主及桥接调用一起评估。API 17 起核对兼容路径，未来绑定变化和 API 26 新能力单列范围外。

1. **读取完整官方正文。** 核对本条的标题、来源和保留 Beta/Release 的精确版本。优先读只读输入的 `result.officialView.text`（剥去图片、链接 URL、裸 URL 行和 HTML 注释的阅读视图，保留链接文字与代码块，行号与 `references/changelogs/` 原文完全一致），按条目正文读整篇；输入没有 `officialView` 字段时按条目正文读整篇。读完原因、影响、生效条件、接口清单、指导和代码示例，记录实际读取范围（读视图时用 `startLine`/`endLine` 或同一位置，行号与原文一致）。需要核对被剥离的图片、外链或与原文逐字比对时，按 `references/changelogs/<path>` 打开原文。本 agent 需要自己读原文，可以复用同一任务内自己已读过的正文。仅在本地缺失、歧义或与真实 SDK 冲突时补充官方网页，并记录原因、准确 URL、实际阅读范围、补充内容及差异。无法唯一确认章节或身份冲突时，保留原行并记录 EVIDENCE_GAP。

2. **逐文件核对全部调用点。** 阅读相关文件的完整上下文及必要调用链，核对实际组件/接收者、重载、实参、默认值、生命周期和业务用途；必要时读准确 SDK 声明，位置见下文[SDK 声明的位置与检索](#sdk-声明的位置与检索)。
   - 合并同一文件内相邻或重叠的读取范围。在本组内引用已读的官方条款、应用配置、SDK 声明或共享封装。复用封装结论前，核对当前调用是否实际走到相同分支、使用相同参数及默认值。
   - 先确认接收者确实是 SDK 对象。业务代码里可能有同名封装。
   - 属性未显式书写时，查明它的默认值再判断是否触发。
   - 调用行号可能过期，以真实代码为准；无法唯一定位时保留缺口。

3. **判断影响并提出方案。**
   - 结合完整官方章节、实际配置和源码，先核对应用级前提，再核对每个调用点的触发条件和结果用途。
   - 仅返回值或回调参数发生变化时，逐调用点追踪该值的来源、传递路径和业务结果。只触发后续操作、未使用变化值的调用无需适配。共享调用链或修改位置不能作为合并评估结论的依据。各调用点均有受影响证据时，可以共用一处修改。
   - 命中案例时，在分类前读完正文，按[案例查询说明](../references/upgrade/case-lookup.md)在 evidence 记录案例和证据，不描述案例来自哪里。对照决策表时，核实哪些条件和处理方法可以复用。用法有差异时，按当前调用重新推导差异部分。单列的漏扫排错入口由真实错误/异常触发。
   - 按下文[分类依据](#分类依据)逐调用分类，在 reason/evidence 写清条件成立、不成立或具体缺口及证据。判断某项配置为关闭时需要配置或默认值的正面证据。仅凭搜索无结果无法确认时，继续核对生效配置及默认值。
   - 已核实适用条件、结论和依据完全相同的行，可以在一个 `items` 项中列出各自的完整 `rowId`。实参、配置覆盖、业务状态或证据有差异时，分别记录；共同的官方依据放在 `knowledge.sources`，行级依据写明为什么适用于该组行。
   - 按下文[行为版本与 target 隔离](#行为版本与-target-隔离)区分设备行为边界、target 隔离和接口起始版本。原显式参数已足够时沿用原写法。
   - 仅对允许修改且需要修改的调用提出保持旧体验的最小方案。只有该调用的实际效果会变化时才提出修改；默认值变化但本调用不受影响的，分类为无需适配。

4. **识别依赖和验证要求。** 列出共享配置/helper、跨文件影响、方案取舍、预期业务行为和需要的用例。
   - 候选方案新增或替换 SDK 调用时，按下文[方案中的新增调用](#方案中的新增调用)核对。
   - 迁移范围限于本次候选方案，原有的无关废弃调用保持原样。
   - 专题（仅在适用时读取）：HAR 读[宿主专题](../references/upgrade/har-upgrade.md)，C/C++ 读[原生专题](../references/common/native-adaptation.md)。RNOH 工程中的入口、自定义 TurboModule、Fabric 组件或混合页面读[RNOH 专题](../references/upgrade/rnoh-upgrade.md)，方案涉及共享 JS 时写明影响平台。
   - 无法确认来源/默认值/封装、失败契约，或替代能力不满足原 compatible 时，保留证据缺口及取舍。需要产品决定的记 DECISION_REQUIRED。方案里只使用已核实可用的 API。
   - 仅当本组 Rule ID 以 `RNOH-` 开头时（这类组通常一起交给你，RNOH 专题、版本基线和属性传递链只需读取和核对一次，各组共用）：每行都是 RN 业务 JS 位置（`../` 开头，位于 harmony 平级的 JS 工程），评估对象是该业务写法。分组只读输入的 `result.rnoh` 给出本组的框架依据（`framework.status` 与 `framework.locations`）、RNOH 原生 HAR 版本与形态、JS 包与 react-native 版本、各层核对情况（`coverage`）和缺口（`gaps`），框架位置作为只读依据引用，无需再打开整份扫描 JSON。`framework.status` 为 UNVERIFIED 或原生 HAR 为 RELEASE_BINARY 时，属性能否传到原生无法实证，按证据等级标为推断或需真机验证。按[RNOH 补充评估方法](../references/upgrade/rnoh-upgrade.md#补充评估方法)核对生效门槛、属性传递链（业务 JS → RNOH JS validAttributes → 原生 rawProps → ArkUI 属性）和证据等级。方案写明修改位置及影响平台（共享业务 JS 会影响 iOS/Android）；修改依赖目录或 RNOH 原生框架记待决策。

5. **核对覆盖并返回。** 所有关联文件和调用点都有结果或具体未完成原因；重复 rowIds 的原始行关联完整保留。评估结论标为模型评估。失败或中断时，列出实际已处理与剩余范围。

## SDK 声明的位置与检索

需要读 SDK 声明时，从环境 JSON 返回的 sdkDefaultRoot 出发，直接打开下表的目录或文件。SDK 目录很大，含编译工具和 node_modules，从根目录递归查找文件可能要几十分钟，按下表定位只需几秒。

| 要找的声明 | 位置 |
| --- | --- |
| ArkUI 组件及其属性 | `<sdkDefaultRoot>/openharmony/ets/component/<组件名小写>.d.ts`，如 button.d.ts、image.d.ts |
| 通用属性与通用事件 | `<sdkDefaultRoot>/openharmony/ets/component/common.d.ts` |
| OpenHarmony 接口（`@ohos.*`） | `<sdkDefaultRoot>/openharmony/ets/api/` |
| Kit 导出（`@kit.*`） | `<sdkDefaultRoot>/openharmony/ets/kits/`、`<sdkDefaultRoot>/hms/ets/kits/` |
| HarmonyOS 专有接口 | `<sdkDefaultRoot>/hms/ets/api/` |
| C/C++ 头文件 | `<sdkDefaultRoot>/openharmony/native/sysroot/usr/include/`、`<sdkDefaultRoot>/hms/native/sysroot/usr/include/` |

- 检索一律使用 grep 或 glob（宿主提供的 grep/glob 工具或系统自带 grep），不使用 PowerShell 递归扫描（Get-ChildItem -Recurse、Select-String 等）。
- 不确定声明在哪个文件时，用系统自带的 grep 在上表的某一个目录内检索，例如 `grep -rn "ButtonOptions" "<sdkDefaultRoot>/openharmony/ets/component"`。
- `openharmony/ets/build-tools/` 下是编译工具使用的声明副本，评估以上表目录中的声明为准。
- ripgrep（rg）等第三方命令不一定已安装。检索命令保留错误输出，这样能区分“命令不存在”和“没有匹配”；输出为空时先确认命令本身可用，再记为未找到。
- 上表目录不存在时（SDK 布局不同），先列出 sdkDefaultRoot 下一两层确认实际结构，再在实际目录内检索。

## 分类依据

| 分类 | 依据 | 评估阶段的 outcome |
| --- | --- | --- |
| 无需适配 | 未触发、已符合指导、原调用满足要求或仅需重编译，有具体源码和官方依据 | NO_CHANGE |
| 可选适配 | 按方案类别仅提示，或有明确依据需在保留旧行为与接受新行为之间取舍 | DECISION_REQUIRED 或 REPORT_ONLY |
| 必须适配 | 方案类别允许修改，有明确方案且需修改才能保持旧行为、满足契约或保证编译正确。批准后才实施 | PENDING；修复方式需取舍时 DECISION_REQUIRED |
| 范围外 | 该行不属于本条变更或本次工程范围，写明依据 | OUT_OF_SCOPE 或 NO_CHANGE |
| 评估待定（内部枚举 `待分类`） | 尚未阅读，或证据、决定不足 | PENDING、EVIDENCE_GAP 或 DECISION_REQUIRED |

- 分类以调用为单位：同一变更的不同文件、同一文件的不同调用可以分类不同。
- 后续用户选择单独记录，不改写评估结果。
- 证据或决定不足时使用缺口状态，前三类只用于依据充分的行。

## 行为版本与 target 隔离

单列原配置和原包实测值，未显式配置时记明。扫描起点取 compatible 只限定扫描范围，编译 SDK 也不能代替原包实测。原包未知时可判断目标是否满足门槛，不能断言本次首次跨越门槛。记录依赖原版本的判断及行号，便于拿到包后复核。

分别记录以下事实，它们各有用途：

| 事实 | 用途 |
| --- | --- |
| 接口起始版本 | 说明接口何时存在；行为变化的门槛另看下一行 |
| 行为变更版本与触发条件 | 判断设备是否具有该变化，以及当前业务是否受影响 |
| 官方 target 隔离门槛 | 仅在官方明确隔离时，结合真实应用或宿主 target 选择语义 |
| compatible 与设备 API | 确认仍需支持哪些系统，以及当前设备实际采用的行为 |

对明确按 target 隔离的变更：

| 设备和 target 条件 | 应理解的行为 |
| --- | --- |
| 设备早于行为变更版本 | 设备保留旧行为；提高 target 不会使旧设备获得新实现 |
| 设备已有变更，真实 target 低于隔离门槛 | 按官方隔离规则采用旧语义 |
| 设备已有变更，真实 target 达到隔离门槛 | 在满足官方触发条件的调用上采用新语义 |

- 未按 target 隔离的变更按设备行为版本和具体影响范围判断，保持旧 target 无法规避它。隔离状态未明确时保留证据缺口。
- 例：接口自 API12 存在，API14 发生行为变化，target 升至 26 而 compatible 保持 13。需要判断的是 API13 设备上的旧行为与 API14 及以后设备上的新行为；接口的 since12 和目标 26 都不是这条行为的门槛。
- 原接口已支持的显式参数能在整个支持范围内保持所需效果时，优先直接设置。只有新旧行为需要不同业务处理时，才提出按准确设备边界分支的方案，回调、订阅/取消、初始化及清理跨越同一行为时保持分支一致。
- 方案确需版本分支时，写明行为边界版本和需要的判断，并说明所用的版本查询接口自身满足原 compatible。`apiAvailable`、`sdkMinorApiVersion`、`sdkPatchApiVersion` 自 26.0.0 引入，`@Available` 自 API22，`@SuppressWarnings` 自 API23，compatible 低于这些版本时它们不能用于公共判断路径。具体写法需要时再读[兼容专题](../references/upgrade/upgrade-compatibility.md#arkts-与-c-行为分支)；版本证据不足时保留 EVIDENCE_GAP，compatible 保持原值。

## 方案中的新增调用

仅当候选方案要新增或替换 SDK 调用时核对，范围是本次方案涉及的调用和获取链：

- 核对准确接收者、声明/重载的 `@deprecated`、`@useinstead`、替代接口及整条获取链的 since，包括新 helper 和准备复制的示例代码。官方旧文档中的示例同样核验后再用。
- 选用满足工程原 compatible 的非废弃接口，保持参数、单位、返回形态、异常及生命周期。找不到满足条件的替代或来源不明时，保留 EVIDENCE_GAP/DECISION_REQUIRED 及已核验事实，compatible 和告警配置保持原样。
- UIContext 取自当前组件/窗口：组件内从自身有效生命周期取得，工具函数或 HAR 沿已有调用链传入。绘图上下文（CanvasRenderingContext2D）是另一种对象。
- 核对同步抛错、Promise 拒绝、获取失败及回调失败，明确有效处理边界和业务失败出口，把必要改动纳入方案及 reason/evidence。已有外层处理可复用；确认为不抛异常的同步 API 直接调用。

## 草稿格式

草稿是直接的 JSON 对象。schemaVersion、groupId、sourceSha256、groupSha256 由工具提供，保持原值。items 初始已按机械键（API 定义 `apiDefinition`，无 API 时按 `fileIndex`）预生成簇骨架：每项列出该簇全部行的完整 `rowIds`、定位键 `apiDefinition`、单文件时的 `fileIndex`，以及评估待定默认值（`category: "待分类"`、`outcome: "PENDING"`）；不预填任何分类或处理结论。读完全部调用后，可以按实际结论拆分、合并或改写 `rowIds`（必须使用完整 rowId），每个原始行恰好出现一次；工具接收时按完整 rowId 装配为逐行记录。

**写入方式。** 草稿与只读输入都是带缩进的多行 JSON，由原生文件编辑工具操作。单次写入体积控制在约 12–16KB（约一屏半），大组先写骨架，再逐批用编辑工具补齐字段，避免一次生成长 JSON 的超时与截断。`apiDefinition`、`fileIndex` 只是簇定位键，不属于逐行结论；拆分或合并后可保留或删除。

```json
{
  "schemaVersion": 1,
  "groupId": "<工具提供>",
  "sourceSha256": "<原始CSV哈希>",
  "groupSha256": "<当前分组哈希>",
  "solutionSource": {"changeId":"172","adaptationSolutionCategory":"PARTIAL_FIX","title":"<原值>","version":"<原值>","localReference":"<原值>","documentSha256":"<原值>"},
  "knowledge": {"sources": [{"originalReference": "<原始来源>", "localReference": "<核实路径>", "readRanges": ["<实际阅读范围>"]}]},
  "changeSummary": {"before": "", "after": "", "targetIsolation": "", "proposal": ""},
  "items": [{
    "rowIds": ["<完整原始rowId>"],
    "category": "必须适配",
    "outcome": "PENDING",
    "solution": {"scenario":"附件列表需兼容历史空值展示","proposal":"在附件展示分支同时检查 NULL 和零长度 BLOB"},
    "reason": "本调用已核实的触发条件、具体影响和拟议方案",
    "compatibility": "实际跨系统分析或具体缺口",
    "evidence": ["真实源码、SDK、官方章节及阅读范围"],
    "changes": [],
    "next": "等待批准附件展示分支的兼容修改"
  }]
}
```

| 字段 | 填写规则 |
| --- | --- |
| rowIds | 本项覆盖的原始行，填写完整 rowId；每个原始行恰好出现一次 |
| apiDefinition、fileIndex | 簇骨架的机械定位键（API 定义、单一物理文件索引），不属于逐行结论，工具装配时不会写入逐行结果；可按需保留、修改或删除 |
| category | 必须适配、可选适配、无需适配、待分类、范围外 |
| outcome | 按[分类依据](#分类依据)的对应列填写。MODIFIED、NOT_IMPLEMENTED 属于后续阶段，由主 agent 写入 |
| reason、compatibility、next | 字符串。reason/evidence 保存实际实参/默认值、触发判断、SDK 和源码位置，只写与本条相关的内容 |
| evidence、changes | 字符串数组。评估阶段 changes 为空数组 |
| next | 只写本任务实际剩余的动作，没有时填空字符串。未选择的设备验证、可选的后续建议写入 evidence |
| reportSummary（逐行可选） | 一两句概括本行核心理由 |
| changeSummary（顶层） | before/after/targetIsolation/proposal 各为字符串，供评估与方案使用；可选 business 用一至三句概括本变更在当前业务中的触发条件与影响。DevEco 报告摘要由工具引用官方原文，关键决策读取方案和实际答复 |
| knowledge（顶层） | 多个来源完整放入 knowledge.sources。originalReference 保留扫描 JSON 或历史 CSV 的 Source Reference 原值，缺失时留空；localReference 为核实后的当前章节路径及行号；rawVersion/version 为原始/规范化精确版本；readRanges 只登记真实读取的范围（读 `result.officialView` 时按原文路径与视图的 startLine/endLine 登记，行号与原文一致）；补充官方网页时在 supplements 记录 reason/url/readRange/content/difference。knowledge 只放在顶层 |

**校验与提交。** 提交前运行（参数由主 agent 提供）：

```console
node "<skill-root>/scripts/csv/cli.mjs" check-assessment --task "<taskFile>" --project "<工程>" --mode upgrade --group "<实际ID>" --input "<评估JSON>"
```

check-assessment 只读校验身份、字段与覆盖。字段报错时依据 details.jsonPath 用原生文件编辑修正；details.field 指明出错字段，details.expected / details.actual 给出期望值与草稿实际值，身份、哈希和 solutionSource 直接对齐 expected，不要重新手抄或自行计算。校验一次收集全部结构错误：details.errors 是逐处错误数组（每项含 file/rowId/field/jsonPath/message），details 本身保留第一处的原字段，message 在多处错误时追加“另有 N 处错误，全部见 details.errors”。按 details.errors 逐项修正后重查，不要修一处跑一次。若来源变化的报错路径指向主 agent 正在接收的其他分组，等接收结束后用同一草稿重查。当前分组或扫描来源变化时先让主 agent 核对。import-assessment 由主 agent 运行，分类和理由以本草稿为准。

## 返回内容

仅提示行无需决定。拟修改行的接受新行为、实施修复或不实施由用户在 spec 上决定。

以下内容保留在草稿的 reason/evidence/knowledge 或返回说明中：

| 部分 | 包含 |
| --- | --- |
| 变更 | 名称、规则/来源/精确版本、官方旧新行为、触发条件与 target 隔离 |
| 每个文件/调用 | 物理路径、实际位置和全部 rowIds、分类或缺口、reason、源码/SDK/原文 evidence |
| 建议 | 最小修改或无需修改依据、跨系统处理、保留旧体验的成本与替代方案 |
| 协调事项 | 共享修改、跨文件依赖、与其他变更可能冲突的方案、待决策项 |
| 验证 | 可执行的业务预期、功能/视觉用例建议、尚未验证的边界 |
| 覆盖 | 实际已评估与未完成文件/调用点，具体下一步 |

向主 agent 的返回说明保持简短：分类统计、核心结论、缺口/待办、check-assessment 结果。详细内容已在草稿里，无需重复。

主 agent 据此生成 spec，取得批准后进入独立的修复阶段。分类为必须适配的条目同样在修复阶段处理。
