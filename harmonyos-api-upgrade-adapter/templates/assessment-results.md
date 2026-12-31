# 行为评估接收与获批处理更新

本页定义行为评估派发前的资料标记筛选、模型结果接收、字段一致性和明确范围更新。仅支持 `upgrade`。

## 读取命令回执

`prepare-assessment`、`import-assessment`、`record-approval`、`record-decision`、`record-versions`、`record-verification`、`record-rnoh-review`、`update-resolution` 和 `verify` 可用 `--receipt-output` 指定新文件。工具在操作成功后写入完整的 `{ok,result}` UTF-8 JSON，stdout 继续返回相同结果。用文件读取工具打开指定路径，再使用其中的行数、哈希、批准范围和统计。批量处理时，每次调用使用独立路径并检查本次结果。逐组用 draft-resolution 生成处理草稿，更新回执的 updatedRows 只统计本次提交，交付总数从 verify 读取。

工具在执行前检查目标，已有文件须另存。收到 `RECEIPT_WRITE_FAILED` 时读取 `error.details.committed` 和 `error.details.result`。`committed=true` 表示操作已提交。以 error.details.result 作为本次结果，回读分组或进度确认后继续流程。需要新的核对文件时，分组用 `inspect --output`，交付用 `verify --receipt-output`，分别指定新路径。再次写入处理状态前先确认确有待处理的变更。

## 评估派发前筛选

完成 `csv prepare` 后，先运行：

```console
node "<skill-root>/scripts/csv/cli.mjs" prefilter-assessment --task "<taskFile>" --project "<工程>" --mode upgrade
```

预筛选同时核对方案类别。只读分组和草稿保留 `solutionSource`，含条目身份、版本、来源路径、正文哈希和类别。无法唯一定位时 solutionSource 本身为 null，不能推定类别。来源已核验且 adaptationSolutionCategory 为 null 的非免评估条目，受影响时只记录 REPORT_ONLY，solution 仅填 scenario。评估者按[方案类别约束](../agents/upgrade-assess-change.md#方案类别约束)填写逐行 `solution`，接收前逐行复核。下方示例为 PARTIAL_FIX，实际来源由工具提供，不手填。

工具在本任务的 changelog 索引中按带通道的精确版本查找条目，先匹配标题，未命中时再用 Rule ID 匹配 changeId。结果须唯一，且与已有扫描来源一致。使用自定义扫描资料时传入同一 `--references` 目录。索引中的 `noAdaptationRequired` 为布尔值 `true` 时（随包或自定义资料还需核对本地正文哈希和基本信息），尚未评估的变更条目跳过第 4 步评估和子 Agent 派发，其全部命中行直接登记为「无需适配」，并记录资料来源和哈希。身份含糊、资料不一致或找不到明确标记的分组继续评估。

`assessmentGroupIds` 是普通评估候选，`skippedGroupIds` 和 `skippedRowCount` 对应已经登记的免评估范围。重跑沿用已登记结果和已有模型评估。免评估行保留原始 `rowId`，正常进入结果 CSV、HTML 和用户授权的设备测试范围。

## 评估草稿与接收

筛选后用固定命令为待评估组生成只读输入和独立草稿：

```console
node "<skill-root>/scripts/csv/cli.mjs" prepare-assessment --task "<taskFile>" --project "<工程>" --mode upgrade --receipt-output "<分组JSON>"
```

命令在当前任务内部的工程 `assessment` 目录生成两份文件，回执列出每组的 `inputFile`、`draftFile`、行数、变更来源与版本。主 agent 核对标题后，按[案例查询说明](../references/upgrade/case-lookup.md)取得查询回执，随组派发。使用重复的 `--group <实际ID>` 可限定分组。接收过评估的组和 changelog 免评估组跳过生成。

首次派发和恢复时使用不带 `--group` 的完整回执。`tasks` 按合计 `rowCount` 降序列出可派任务，按 `groupIds` 从 `groups` 取材料。预筛未完成、待接收和阻塞组均不进入 `tasks`。工具不跟踪在途状态，主 agent 根据宿主回执排除已派任务。

`coverage` 始终统计整个工程的原始行，即使通过 `--group` 限定材料范围。`totalRows` 为原始行数，`skippedRows` 为免评估行数，`importedRows` 为已接收且完成评估的行数。`remainingRows` 和 `remainingGroupIds` 标明未覆盖的行数与分组。仅当剩余行数为零时 `complete` 才为 `true`，空派发清单不能代替覆盖检查。

重跑复用同一批次的文件。`NEEDS_ASSESSMENT` 表示草稿还有待评估行，派发时沿用该组已有内容。`READY_TO_IMPORT` 表示草稿已覆盖全组且没有待评估状态，主 agent 先跑 `check-assessment` 再按现有契约接收。回执的 `blocked` 逐组给出输入冲突、草稿过期或格式错误等原因，保留原文件并继续处理其他组。宿主整批中断时按 [第 4 步](../references/upgrade/upgrade-workflow.md#4-按变更条目评估)从已保存的材料恢复。

逐组校验和接收命令如下。显式重新评估时，可继续用 `inspect --group --output` 和 `draft-assessment` 生成独立文件。

```console
node "<skill-root>/scripts/csv/cli.mjs" check-assessment --task "<taskFile>" --project "<工程>" --mode upgrade --group "<实际ID>" --input "<评估JSON>"
node "<skill-root>/scripts/csv/cli.mjs" import-assessment --task "<taskFile>" --project "<工程>" --mode upgrade --group "<实际ID>" --input "<评估JSON>" --receipt-output "<接收回执JSON>"
```

未绑定宿主用量且有本任务成功返回的 OpenCode 直接子任务回执时，主 agent 在首次 `import-assessment` 追加 `--child-session-id <子会话ID>`。从结构化回执取 ID，不写入草稿。接收成功后，`result.usageSource` 返回生效的来源字段名（`usageInput`、`openCodeSessionId` 或 `openCodeChildSessionId`）。重复接收可补登记，已有来源不覆盖。无可用回执时省略该参数。

草稿为直接 JSON 对象。`schemaVersion`、`groupId`、`sourceSha256`、`groupSha256` 由工具提供。`items` 初始按机械键（API 定义 `apiDefinition`，无 API 时按 `fileIndex`）预生成簇骨架，每项只填机械结构与评估待定默认值（`category: "待分类"`、`outcome: "PENDING"`），`rowIds` 列出该簇全部完整 `rowId`，不预填任何分类或处理结论。`apiDefinition`、`fileIndex` 只是簇定位键，模型可按需要保留、修改或删除，也可按实际结论拆分或合并条目。评估者用原生文件编辑工具更新自己的草稿：单次写入控制在约 12–16KB，大组先写骨架，再逐批编辑补齐，避免一次生成长 JSON。逐行核对后，适用条件、结论和依据一致的行可在一个 `items` 项中列出各自的完整 `rowId`，工具在接收时统一装配为逐行记录。存在差异或缺少证据的行各自记录。

```json
{
  "schemaVersion": 1,
  "groupId": "<工具提供>",
  "sourceSha256": "<原始CSV哈希>",
  "groupSha256": "<当前分组哈希>",
  "solutionSource": {"changeId":"172","adaptationSolutionCategory":"PARTIAL_FIX","title":"<原值>","version":"<原值>","localReference":"<原值>","documentSha256":"<原值>"},
  "knowledge": {"sources": [{"originalReference": "<原始来源>", "localReference": "<核实路径>", "readRanges": ["<实际阅读范围>"]}]},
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

顶层 changeSummary 填写 before/after/targetIsolation/proposal 字符串，供评估与方案使用。可选 business 用一至三句概括当前业务中的触发条件与影响。工具为 DevEco 覆盖条目引用已核对的官方原文，从实际答复及对应方案生成关键决策。逐行可选 reportSummary 用一两句概括本行核心理由与处理，详细判断保留在 reason/evidence，CSV 继续输出完整说明。报告直接读取这些来源。

category允许必须适配/可选适配/无需适配/待分类/范围外；仅提示行使用 REPORT_ONLY，next 为空，不计作待答复。其他行的 outcome 使用既有内部状态，评估阶段不能填MODIFIED、NOT_IMPLEMENTED或实际changes；必须/可选适配不能直接填NO_CHANGE，接受新行为必须经过明确决定。reason/compatibility/next为字符串，evidence/changes为字符串数组。next只记录本任务实际剩余动作；没有待办时填空字符串，未安排构建或设备等范围说明写入证据，不作为待办。可选knowledge为顶层对象；多个来源完整保存在knowledge.sources对象数组中。草稿已提供该结构，items内禁止增加knowledge。

每个原始rowId必须恰好出现一次，重复扫描记录不合并；缺失、重复、跨组、哈希不符、非法枚举和非规范字段均拒绝，不接受按API类型或剩余行补默认结论。草稿与处理更新的 `rowIds` 必须填写完整 rowId，不接受短引用。check-assessment只读校验身份、类别来源、方案字段与覆盖，一次收集全部结构错误：`details.errors` 逐项列出每处的 file/rowId/field/jsonPath/message，`details` 保留第一处原字段（兼容单处定位），多处错误时 message 追加“另有 N 处错误，全部见 details.errors”。成功不证明业务语义。格式错误连同完整路径返回原评估者，通过原生文件编辑工具按 `details.errors` 批量修正并重新校验；主agent不搬运、截取或丢弃知识记录。主agent不另派更新agent重建判断。

工具按原始CSV顺序展开items，直接保存模型字段并返回真实分类统计；输入summary不能替代逐行记录。原始评估字节副本保存于当前工程evidence/assessments，group.assessmentSource记录路径和哈希；这仅用于核对复制一致性。当前rowResults仍是CSV/报告唯一投影来源，评估文件不并行维护第二套可修改结论。

相同输入重复接收不重置后续状态。已有不同评估须显式--reassess --reason：保存新来源并保留旧文件，未实施修改的行采用新评估状态；已实施的实际changes和MODIFIED保留并标待复核。复核标记保存于reviewRowIds，不向next拼接机器说明。原处理和验证记录放入previousResolution，不作为本次通过依据。主agent回第 4、5 步核对新方案；原答复仍适用时可沿用真实依据，实质方案改变时重新确认。旧判断没有评估来源时不会自动补接可信来源，需明确重新评估。

## 明确批准范围

全部评估任务返回并完成接收后，主 agent 按[固定方案明细](spec-results.md)填写正文和明确集合，通过 prepare-spec 生成 spec。方案输入绑定完整 rowIds，工具保留原始行及物理调用位置，按做法 ID 查询。14 条原始行若对应 12 处 Toast，输入仍填写全部 14 个 rowId，带背景 Dialog 按实际评估保留其范围。

主agent核实实际答复后保存批准JSON，再调用record-approval；工具不从自然语言推断批准范围：

```json
{
  "plan": "<实际spec.md绝对路径>",
  "proposalSha256": "<用户看到摘要时取得的方案哈希>",
  "reviewSha256": "<展示时工具返回的候选内容哈希>",
  "answer": "<用户实际答复>",
  "source": "<可定位对话/工具答复来源>",
  "approvedSharedItems": ["<确已批准的共享方案ID，可省略>"],
  "approvedItemIds": ["toast-accept-1"]
}
```

plan 填 `output` 路径。`proposalSha256` 绑定版本，`reviewSha256` 绑定本轮展示内容。首轮兼容仅提供版本哈希，补充决定必须带上展示时的两个哈希。历史规格沿用原输入。已有答复对应旧哈希时，先重新展示并确认受影响事项。approvedItemIds 列出用户明确选择的行方案 ID，工具从已校验方案提取动作、分组、完整 rowIds 和 assessmentSha256。已有输入可继续使用 approvedItems，每项只含 id、groupId、rowIds、action、assessmentSha256。两种行批准输入二选一。工具核对范围并归档批准时的方案快照，再同步决定状态。动作使用 ACCEPT_NEW_BEHAVIOR 或 APPLY_APPROVED_CHANGE。批准证据写入 progress.decisions.repair，实际是否修复由后续处理记录证明。

有 `alternative` 时，主方案和备选共用一组原始行。批准输入只填用户明确选择的做法 ID，选择备选时填备选 ID。工具拒绝同组双选及已有有效决定后直接换选。首轮选择用原 spec；变更已登记决定时按[方案替换规则](spec-results.md)重新确认。

同一业务决定的多种写法共用一个做法 ID。批准覆盖该项完整行集。实现名称、章节编号均不能当作批准 ID。按 `inspect --spec --item` 返回的 `item.implementations` 区分各写法，逐行处理仍使用同一 `approvalId`。例如常规和小尺寸按钮可分两批更新 13 行和 7 行。

所选做法有 `requiresSharedItems` 时，每个共享依赖须在本次明确批准或已有有效批准。用户在同次提问中明确接受依赖时，将其 ID 写入 approvedSharedItems。工具校验批准范围和依赖。

```console
node "<skill-root>/scripts/csv/cli.mjs" record-approval --task "<taskFile>" --project "<工程>" --mode upgrade --input "<批准JSON>" --receipt-output "<批准回执JSON>"
```

直接读取批准备执，`approvedItems`、`approvedSharedItems`、`declinedItems` 和 `declinedSharedItems` 是数量。用 `inspect --spec` 读取已登记决定的 ID、动作和覆盖范围。确认登记完成后才实施获批修改。

## 处理更新与原评估分离

先按明确范围生成处理草稿，再用原生文件编辑工具填写本次实际差异、证据和剩余动作。

```console
node "<skill-root>/scripts/csv/cli.mjs" draft-resolution --task "<taskFile>" --project "<工程>" --mode upgrade --group "<实际ID>" --approval "<获批方案ID>" --output "<处理草稿JSON>"
node "<skill-root>/scripts/csv/cli.mjs" draft-resolution --task "<taskFile>" --project "<工程>" --mode upgrade --group "<实际ID>" --review --row-id "<实际完整rowId>" --output "<复核草稿JSON>"
```

草稿预填原表哈希、当前分组哈希、完整行身份及适用的批准 ID 和 outcome。`--approval` 选择当前有效批准的全部行。可重复传入 `--row-id` 选择该批准项的明确子集，`--row-id` 只接受完整 rowId。`--review` 以 `--row-id` 或 `--approval` 选择复核范围，草稿仅包含复核字段。同一集合中实际差异或证据不同的行，按实际情况拆为多个明确更新项。生成文件内的 `next: null` 是待填写值，提交前改为实际剩余动作或空字符串；同时补齐说明、适用的差异及证据。哈希过期时另存新草稿并重新核对。

直接读取 inspect 或 import/update 的 JSON 回执时，当前分组哈希在 `result.groupSha256`，原始评估哈希在指定组 inspect 的 `result.assessmentSha256`。填写后的处理输入如下。

```json
{
  "groupId": "<实际ID>",
  "sourceSha256": "<原始CSV哈希>",
  "groupSha256": "<当前分组哈希>",
  "solutionSource": {"changeId":"CH2026032761266","adaptationSolutionCategory":"CLEAR_FIX","title":"<原值>","version":"<原值>","localReference":"<原值>","documentSha256":"<原值>"},
  "updates": [{
    "rowIds": ["<明确选中rowId>"],
    "approvalId": "toast-accept-1",
    "outcome": "NO_CHANGE",
    "resolution": {"reason": "用户明确接受本调用的新材质", "evidence": ["实际答复来源"]}
  }]
}
```

```console
node "<skill-root>/scripts/csv/cli.mjs" update-resolution --task "<taskFile>" --project "<工程>" --mode upgrade --group "<ID>" --input "<处理JSON>" --receipt-output "<更新回执JSON>"
```

工具只处理明确集合，校验每行属于当前评估和对应批准。接受新行为保持category=可选适配、原reason/evidence/compatibility不变，只更新outcome=NO_CHANGE并追加resolution；实施获批修复使用MODIFIED，必须提供本行实际changes。category、原reason/evidence等评估字段不能放入处理补丁，格式别名不自动转换。

changes和next未提供时保持原值。实施改动时，每条 changes 只写一个实际增删行，格式为「工程相对路径:行号：-原代码」或「工程相对路径:行号：+新代码」。替换时删除和新增分两条登记，分别使用修改前、修改后的行号。跨文件的汇总写在说明中，每处调用只关联对应差异。获批动作完成后，主agent逐条核对原待办并明确填写next：本任务已无动作时填空字符串，仍有真实缺口时写具体事项。resolution.reason为必填处理说明，evidence为字符串数组（无新证据用明确空数组）；不把根配置修改当作每行API修复。并发更新或旧分组哈希直接拒绝，主agent等待当前唯一写入者结束后重新读取。

仅核对既有验证安排的待办时可使用verificationOnly=true，明确rowIds、next和resolution说明/证据，不提供approvalId、outcome或changes。该操作只追加verification记录、保留既有处理决定，不改变评估或实施状态，也不为无需修复行额外请求修复批准；主agent仍须核实真实验证事实，工具不自动证明业务通过。

关闭说明性待办、完成重新评估后的方案复核，或在第 7 步记录本次改动的新增调用复核时，用同一update-resolution入口提交reviewOnly=true、明确rowIds、实际剩余next及resolution.reason/evidence。新增调用复核引用实际 diff、准确 SDK 失败契约与废弃状态、处理位置及复用或新增方式；遗漏返回第 6 步，依据不足保留具体待办。evidence至少包含一条实际依据。该操作保留分类、原评估、outcome、changes及原批准引用，追加resolution.review，已有resolution批准字段和previousResolution按原值保留，并关闭所选行的reviewRowIds。重新评估操作由--reassess保存旧处理到previousResolution。不得同时提供approvalId/outcome/changes/verificationOnly。省略next或证据不完整会拒绝。

```json
{
  "groupId": "<实际ID>",
  "sourceSha256": "<原始CSV哈希>",
  "groupSha256": "<当前分组哈希>",
  "solutionSource": {"changeId":"172","adaptationSolutionCategory":"PARTIAL_FIX","title":"<原值>","version":"<原值>","localReference":"<原值>","documentSha256":"<原值>"},
  "updates": [{
    "rowIds": ["<已实际复核的完整rowId>"],
    "reviewOnly": true,
    "next": "",
    "resolution": {"reason": "已核对本行原待办和当前方案，本任务没有剩余动作", "evidence": ["<实际方案、调用上下文或回执位置>"]}
  }]
}
```

仅清理说明性next通过reviewOnly完成。真实业务判断变化才使用--reassess；未选择的设备验证和后续建议写入证据/报告。已确定OUT_OF_SCOPE保留范围外分类，处理结论为无需适配；存在next时继续计入待办。

## 发布核对

### 仅更新HTML简述

主agent在交付前核对当前处理状态，需要精简展示时仍使用update-resolution，输入根节点设置summaryOnly=true，可选business更新本组业务概括，updates仅列明确rowIds与reportSummary：

```json
{
  "groupId": "<实际ID>",
  "sourceSha256": "<原始CSV哈希>",
  "groupSha256": "<当前分组哈希>",
  "solutionSource": {"changeId":"172","adaptationSolutionCategory":"PARTIAL_FIX","title":"<原值>","version":"<原值>","localReference":"<原值>","documentSha256":"<原值>"},
  "summaryOnly": true,
  "business": "本组普通Text未启用复制，不触发文本选择菜单，无需修改。",
  "updates": [{"rowIds": ["<完整rowId>"], "reportSummary": "普通Text未启用复制，保持原调用。"}]
}
```

同组多行确实同义时可共用一个明确集合；混合结果分别写简述。仅改business时updates可为空，空字符串清除对应简述。该模式只更新group.changeSummary.business和选中行reportSummary，不接受批准、outcome、changes、next或resolution，不关闭reviewRowIds，不为排版使用--reassess；没有旧评估来源的记录仍明确保留原缺口。业务背景、分类、原reason/evidence及批准不能借简述更新改写。

正常处理/复核更新的每个patch也可携带reportSummary；实施、接受新行为、不实施或重新评估后不沿用旧简述，交付前根据当前事实补充。决定过期或尚待复核时，HTML回退完整依据。简述只能由模型据事实组织，不能按句号或字符数机械截断。HTML默认显示简述，同单元格“完整依据”保留处理说明全文和段落；旧任务缺少简述回退全文，业务概括缺少时如实提示，不重复拼接逐行理由。来源校验允许修改business展示文案，其余changeSummary原始评估字段仍受保护。

全部接收和更新完成、后台写入者已结束后，运行固定report render（无需--data，共同生成CSV与HTML）再csv verify。csv write可用于评估阶段单独预览。CSV 评估结论从原评估分类投影。处理说明组合原评估理由、处理决定、验证说明和实际差异。报告分别统计评估分类与处理状态。

```console
node "<skill-root>/scripts/csv/cli.mjs" verify --task "<taskFile>" --project "<工程>" --mode upgrade --receipt-output "<核对回执JSON>"
```

verify可靠解析逻辑行、引号、逗号和单元格换行，核对原字段、行序、重复行与评估和处理四列。按需要支持--adapted和--report实际路径，物理别名按同一身份核对。报告发布记录原表、分组、原始评估、结果表、相关spec/批准及兼容调用的报告输入JSON及真实验证引用的来源摘要，发布后变化会报错，不能通过手写split统计或口头解释放行。

对已关联评估来源的记录，validate/write/report/verify都会核对受保护评估字段，指出不一致的分组、rowId和字段。旧记录没有来源仍可读取，但明确列出未建立来源核对的缺口；旧报告没有摘要返回LEGACY_UNVERIFIED，不补造。verify的STRUCTURE_AND_PROJECTION和哈希匹配只表示字段及交付一致，pendingCount、缺口和业务验收仍分别报告。

validate和verify的pendingCount为各类待处理行的并集。unresolvedCount为业务未决行数，nextCount为非空后续事项行数，reviewCount为重新评估待复核行数，三者可能重叠。交付时逐项报告这些数量与真实缺口；MATCH仅表示交付来源一致。

关闭待办前读取validate --details的全部pendingGroups/pendingRows，逐组处理所有实际需关闭的行。reviewCount只是pendingCount并集中的一部分；如156行中70行带复核标记、86行已处理但next未关闭，应分别覆盖70行的复核和86行的原待办，不能只处理3个复核分组就宣称全部关闭。已核实完成的修复、用户已作出的决定与仍需执行的验证分别写明。

## 明确不实施

record-decision兼容record-approval的批准输入，并增加declinedItems和declinedSharedItems，数组只列实际方案ID。「逐项选择」提交后，将本轮展示的未选方案项和未选共享项分别填入 declinedItems 和 declinedSharedItems。互斥方案选中一个做法时只登记该做法，整组未选或用户明确拒绝整组时，在 declinedItems 填主方案 ID。示例：

```json
{"plan":"<实际spec绝对路径>","proposalSha256":"<展示时的方案哈希>","reviewSha256":"<本轮展示内容哈希>","answer":"只看方案，全部不实施","source":"<真实答复来源>","declinedItems":["<行方案ID>"],"declinedSharedItems":["<配置方案ID>"]}
```

中断后按原输入重试。不得混入已实施的差异，也不得把不实施当作接受新行为。工具保存决定快照、更新所选行NOT_IMPLEMENTED和当前规格，原category/reason/evidence不变。未列出的方案从补充摘要继续确认，当前规格与实施只覆盖生效范围。方案替代时使用新ID，受影响的旧决定待核对；无关批准保留。零行和全部无需修改时，prepare-spec允许items/sharedItems为空，不编造修改。

## 工程级验证引用

真实工具事实只登记一次。构建引用直接使用 build 返回的 `result.receiptPath`。使用csv record-verification --task <taskFile> --project <工程> --mode upgrade --input <引用JSON>。默认从标准输出读取结果，如需落盘可加 `--receipt-output <新回执JSON>`。引用只包含kind（build/runtime）、record（真实receipt.json或audit.json路径）、完整rowIds、可选name/details；build 的 phase 取 baseline 或 final，runtime另有sourceId，不填写通过/失败状态。工具读取回执与日志、保存证据摘要和当前覆盖输入；progress.verificationSources是唯一登记处。build 引用允许 rowIds 为空数组，表示任务级验证（如适配前基线构建，见[基线构建](../references/common/verification.md#基线构建适配前)）：基线按回执与两阶段日志哈希核对。仅配置或扫描外修改也可用空 rowIds 登记 phase=final，修改后回执会核对工程 build-profile.json5。两阶段独立登记。仅评估且跳过构建时，总览显示「未执行」，编译构建区仅说明本次未执行构建。已选择 RUN 或实际实施修改时，缺少对应阶段的回执才计入缺口。`verification` 字段由模型维护，工具不改写。

```json
{"kind":"build","record":"<真实receipt.json绝对路径>","rowIds":["<完整rowId>"],"name":"编译构建","details":"本轮构建覆盖说明"}
{"kind":"build","phase":"baseline","record":"<真实receipt.json绝对路径>","rowIds":[],"name":"基线构建（适配前）","details":"适配前基线"}
```

CSV与HTML读取同一回执状态，按覆盖行投影验证说明和未完成事项。证据变化、缺失或相关源码/处理状态变化时显示UNVERIFIED/STALE，不继承PASS。不实施行拒绝登记修复验收。旧verificationOnly保留兼容；新流程不要再逐行重复填写工程级通过事实。真实业务待办仍由主agent通过update-resolution维护，成功构建不自动证明所有业务待办已完成。

交付摘要读取 `csv verify` 的 `categoryOutcomeCounts`，按展示分类与实际 outcome 逐项呈现。`acceptedNewBehaviorCount` 只统计有当前有效接受批准引用的 NO_CHANGE 行。`categoryCounts` 和 `outcomeCounts` 分别用于全局总数。

## 构建错误分析登记

构建失败后，原因与解决方案由模型分析，不由工具生成。登记回执时返回 `errors`：带文件位置的报错（工程相对路径 `file`、`line`、可选 `column`、首行原文 `text`）。逐条阅读源码与准确 SDK 声明后，使用csv record-build-analysis --task <taskFile> --project <工程> --mode upgrade --input <分析JSON>。

```json
{"record":"<与验证引用一致的receipt.json路径>","errors":[
  {"file":"entry/src/main/ets/pages/Utils.ets","line":7,"column":14,"cause":"<原因>","solution":"<解决方案>"},
  {"text":"<没有文件位置的日志行原文>","cause":"<原因>","solution":"<解决方案>"}
]}
```

每条必须有非空的 `cause` 和 `solution`。`file`+`line`（可选 `column`）对应带位置的报错，`text` 对应没有位置的日志行（如依赖下载类），两者不能同时出现。位置或日志行必须与回执日志里提取到的一致，不一致时命令拒绝并列出全部有效位置；不要凭空登记日志里没有的报错。分析保存在该验证引用的 `analysis` 里，同一次回执重复登记时整体替换，回执重新登记后旧分析丢弃。带位置却没有登记的编译错误由报告列为缺口，进入标题、遗留事项和交付状态。登记后重新生成报告再交付；绕过工具直接改进度里的分析会被 verify 判为报告来源已变化。仅支持行为变更流程。
