# 通用轻量进度格式

在所选功能主流程要求的节点初始化和更新，供逐文件记录、核对交付及断点继续使用。本页只定义共用布局和基础字段；业务决策、分类、特定证据字段与完成判据由各主流程定义。总览保持简短，当前分组按需读取；没有运行脚本、冻结协议或自动可信账本。

## 建议目录

先按[任务输出契约](../references/common/task-output.md)初始化任务。全部工程、失败重试与导入共享一个任务时间戳，各工程独立 batchId；输出根固定为启动目录下的 .api-change-output 或初始化时明确选择的根，不能根据扫描工程或切换后的 cwd 重算。

```text
<任务目录>/
  .internal/task.json
  .internal/<功能>/<工程键>/scans/<ID>/ # 元数据、扫描/导入证据和失败尝试
  upgrade/                            # deprecated使用同级deprecated/
    api-adapt-report.html                # 本功能唯一汇总报告
    <工程键>/
      scan-results-<批次ID>.csv         # deprecated原表为apiChange_<任务时间戳>.csv
      adapted-results-<批次ID>.csv
      progress.json
      groups/b001.json
      spec.md                          # 行为修复批准依据
      test-report.html                   # 按需生成，宿主实际执行时库引用它
      evidence/runtime/
```

扫描和导入均使用 outputLayout 实际返回的 taskFile、deliveryDirectory、rawCsv、adaptedCsv、taskReportPath 和 evidenceDirectory。两类结果名复用本工程初始扫描 ID，继续任务不重新命名；行为仍通过[格式化函数](results.md#格式化接口与文件调用)输出四列逐行结果，设备测试另在末尾追加截图列。scanner 不预填模型结果，原始行身份和业务结论格式不变。

导入通过 import-csv --task 使用同一任务，原 CSV 字节和伴随来源保持；旧内部资料只进入本次扫描目录的 imported/，不覆盖新元数据、不恢复旧状态。成功初始原表只发布一次，失败尝试和废弃复扫只保存为内部证据，不另起时间戳或覆盖基线。历史目录不自动移动、重命名或迁移；已有交付被用户修改时另存版本并记录实际路径，不改扫描 ID 冒充原任务。

任务索引仅由路径工具维护；当前工程的业务批准、验证和下一步写入本 progress。每轮源码或配置修改后，编译回到 NOT_RUN，旧通过按真实输入变化重新核对；仅模型写过完成不构成证明。跨工程共享批准或构建/宿主证据写明关联范围，功能总报告回读全部参与工程，包括未开始或失败项。

## 总览示例

```json
{
  "mode": "<当前功能>",
  "batchId": "<本工程初始扫描12位随机ID>",
  "taskFile": "<返回的绝对taskFile>",
  "projectKey": "<实际工程目录键>",
  "delivery": {
    "directory": "<任务目录>/<功能>/<工程键>",
    "adaptedCsv": "<任务目录>/<功能>/<工程键>/adapted-results-<批次ID>.csv",
    "report": "<任务目录>/<功能>/api-adapt-report.html"
  },
  "project": "<真实工程绝对路径>",
  "product": "default",
  "scope": {
    "modules": [],
    "directories": []
  },
  "source": {
    "originalPath": "<原件>",
    "copyPath": "<字节副本>",
    "sha256": "<实际计算>",
    "inputRows": 0
  },
  "versions": {
    "oldTarget": "<旧值>",
    "oldCompatible": "<有依据时记录原最低兼容版本>",
    "compatible": "<最低>",
    "target": "<目标>",
    "from": "<精确起点>",
    "to": "<精确终点>",
    "compileSdk": "<真实版本或未知>"
  },
  "decisions": {
    "baselineBuild": { "action": "SKIP" },
    "target": {
      "answer": null
    },
    "repair": {
      "plan": "<本次汇总方案位置>",
      "answer": null,
      "approvedItems": []
    },
    "runtime": {
      "mode": "<当前主流程确定的方式或未要求>",
      "answer": null,
      "scope": []
    }
  },
  "scanEvidence": {
    "origin": "IMPORTED_CSV",
    "coverage": "UNKNOWN",
    "files": [],
    "gaps": []
  },
  "groups": [
    {
      "id": "b001",
      "identity": "<准确规则和版本或SDK符号>",
      "record": "groups/b001.json",
      "status": "PENDING"
    }
  ],
  "statistics": {
    "records": 0,
    "locations": 0,
    "physicalFiles": 0,
    "workUnits": 0,
    "changes": 0
  },
  "verification": {
    "static": "NOT_RUN",
    "compile": "NOT_RUN",
    "runtime": "NOT_RUN"
  },
  "next": "<下一具体步骤或缺口>"
}
```

0与占位字符串必须换成真实事实。scanEvidence保存实际来源、coverage/diagnostics路径与超时/CSV_ONLY边界。行为升级仅登记第 4.2 节入选的补评项，其他缺规则条目不写入进度。

## 直接编辑本进度

仅主 agent 直接维护用户决定、验证状态和补充建议等指定字段。行为流程的 `decisions.repair` 由方案与批准命令维护，`verificationSources` 用 `record-verification` 登记，`configurationImplementation` 用 `record-versions` 登记。不要直接改写这些工具维护的字段。

**从读取到校验结束，同一工程只允许一个写入者。** 每次直接编辑都按以下顺序执行，等待答复、展示方案、交付或正常结束本轮前确认本轮每次编辑均已通过第 4、5 步。

1. **回读最新原文。** 首次登记等 `csv prepare` 成功，按任务、工程、模式和扫描范围核对返回的 `progress` 路径（`outputLayout.progressPath`）。编辑前立即完整读取该文件，截断时分段补齐。确认是合法 JSON 对象，保留本次编辑前原文供比对。工具可能整体重写进度，若中间有其他写入或状态不明，重新读取并判断是否还需修改。
2. **明确改动。** 按真实答复或证据列出最小字段路径和预期值。更新对象只列变化的子字段，已有值符合预期就跳过写入。
3. **唯一定位。** 从最新原文选取逐字匹配且只出现一次的最小连续文本作为 `oldString`，核对缩进、标点和层级。新增 `decisions.runtime` 时，可在唯一的同级 `"baselineBuild": {` 之前插入新键值和逗号，原样保留锚点。不要匹配整个父对象、孤立的 `source`、闭合括号或逗号。无法唯一定位就停止替换，不尝试模糊匹配或整文件覆盖。
4. **立即回读比对。** 即使编辑工具报告成功，下一步也要完整回读同一文件。核对原文差异仅涉及目标字段和必要的相邻分隔符，目标键在预期层级只出现一次（解析可能掩盖重复键）。确认仍为合法 JSON 对象，按第 2 步在编辑前对象上推导预期结果，逐项核对目标值及其他所有字段、嵌套值和数组顺序。
5. **校验任务结构。** 执行只读命令 `csv validate --task <taskFile> --project <工程> --mode <upgrade|deprecated> --summary`，同一工程有多个扫描范围时追加 `--project-key <工程键>`。确认命令成功，核查新增缺口和异常计数，必要时改用 `--details` 定位。评估中途允许既有待办。摘要仅做结构校验，不能替代第 4 步。

### 直接编辑失败后的恢复

任何一步失败，暂停依赖该进度的写入、方案确认与交付。不得重新初始化任务、删除锁或用旧快照覆盖新进度。

- 本次误改且差异明确时，重读现场，确认没有其他写入，只修复本次引入的错误。仍以最初可信原文和预期变化为准重新比对并校验。
- 原文件已损坏、存在来源不明的并发变化或无法可靠还原时，保留现场并停止写入。报告阻塞、路径、失败步骤、错误和待核实内容，不猜测补填用户决定。
- 参数或其他文件导致校验失败时，核对工程范围、扫描证据或分组文件，处理对应问题后重试，不改写已核对正确的进度。

## 进度字段说明

行为流程单独记录 `decisions.baselineBuild`。新工程默认 `{"action":"SKIP"}`。宿主实际展示独立问题后加 `asked: true`；等待答复期间只有默认动作。用户选择跳过或执行后写 `action: "SKIP"` 或 `"RUN"`，并填写真实的 `answer`、`source`。如果用户在提问前已明确要求跳过、编译原工程或前后对比，直接保存该答复及来源。重试时保留已有提问和答复。先行扫描时主 agent 在 prepare 后、派发评估前更新该字段；后续选择有变化时按最新进度局部更新。旧任务无此字段时保留原有证据要求，恢复后按真实选择登记。已有 IDE 日志可在此决定下附 `log: {source, time, summary}`：分别写日志路径或对话来源、该次构建时间（未知时注明）、核对范围与诊断（含报错位置、原因及处理建议）。交付时作为历史记录展示。只有本轮真实回执能满足已要求的编译。

`decisions.runtime` 记录设备验证安排。`verification` 由模型维护，工具不改写。

`decisions.target` 保存用户的原始请求、解析出的完整配置目标和依据。采用选定 SDK 时注明环境回执及其 `targetResolution`，保留 SDK 平台版本与 API 级别。另行确认过目标时才将该完整版本记为用户答复。

行为流程在 `csv prepare` 完成后、配置修改前用 `record-versions` 登记 `versions.oldTarget`、`versions.target` 和 `versions.compatible`。已核实的原最低兼容版本写入 `versions.oldCompatible`，`compatible` 写本次确认的版本值。前后变化字符串和历史 `{old, current, note}` 对象继续可读。实施后以 `configurationImplementation` 记录实际配置回读与实施状态，同样由 `record-versions` 登记。实际修改过配置或扫描外源码时同时传 `buildInputsChanged: true`；仅有计划目标时无需设置。报告顶部和工程总览共用版本字段，最低兼容显示前后版本或单值，缺少依据时显示未知并记录版本缺项；csv validate 的 `versionPending` 列出待补字段。`from`、`to` 和 `compileSdk` 按扫描区间和编译 SDK 的登记途径单独维护，不经 `record-versions` 写入。

RNOH 工程的 `rnohReview`（第 4.1 节补充核对结论）由 record-rnoh-review 写入和合并，不手工编辑。

行为流程用 `third-party-lookup --record` 写入 `thirdPartyReview`，记录直接及间接依赖的表内评估、未命中时的 target API 核对和待确认原因。HTML、结果 CSV 和交付校验读取这份登记。旧版三方库清单需要重新扫描。

所有decisions记录真实答复和可定位对话来源，null为未取得，不能补造。repair.plan指向本次汇总方案；行为使用实际spec.md路径，declinedItems/declinedSharedItems只记录真实不实施决定，全部变更评估任务返回后由主agent合并冲突再写入。行为approvedItems通过record-approval保存id/groupId/完整rowIds/action/assessmentSha256及实际answer/source/spec依据；不得把调用计数当作选择集合。approvedItems只列确已批准条目及必要共享修改，空数组不表示批准全部。未批准项、验证未选/未要求、当前功能实际要求的缺口分别保存，不改写成范围外或已解决。必要功能字段和验证范围格式见当前主流程。

第 5 步按做法在方案存档保存测试建议。报告按实际改动匹配生效方案的建议。历史进度中的 `progress.testSuggestions` 仍按可选字符串数组校验，保留来源核对，不作为独立测试组。建议与逐行待办、设备授权和验收状态分别记录。

## 分组示例

行为HTML可选使用`rowResults.reportSummary`保存一两句逐行核心说明，`changeSummary.business`保存一次本组业务概括；详细reason、evidence和CSV处理说明保持完整。两字段只影响展示，主agent用[简述更新](assessment-results.md#仅更新html简述)补充，不为排版重评估、不清next或复核标记。真实处理变化后更新简述，决定过期/待复核时回退全文。

使用内置 `csv prepare --task … --project … --mode …` 从原始扫描生成骨架和进度引用，废弃仍由模型编辑实际判断；行为用[固定接收](assessment-results.md)将评估者的独立草稿接收到分组。已有分组不覆盖。`rowResults` 是每个原始逻辑行的唯一判断来源，分类、处理状态、理由及证据不在其他JSON重复维护；行为保留的原始评估是只读输入依据，不是第二套可修改分类。分组changeSummary保存一次变更级旧新行为、target隔离和方案取舍；progress.configurationImplementation保存配置实施事实，verificationSources登记真实验证引用，其中的analysis保存模型登记的构建报错原因与解决方案（经 record-build-analysis 写入），不重复维护报告JSON。分组assessmentSource保存其record/sha256，评估字段更新与处理结果resolution分离。文件级 `outcome` 仅作历史摘要，不能把整个文件的修改扩散到未修改调用。

```json
{
  "id": "<工具生成>",
  "sourceSha256": "<原始CSV完整SHA256>",
  "identity": { "ruleOrSymbol": "<准确身份>", "version": "<精确版本>", "reference": "<官方章节或声明位置>" },
  "overview": "<当前变更及业务影响>",
  "files": [{ "path": "<物理文件>", "rowIds": ["<输入sha256>:1"], "locations": ["<Code Location>"], "plan": "<方案与验证安排>" }],
  "rowResults": [
    {
      "rowId": "<输入sha256>:1",
      "category": "待分类",
      "outcome": "PENDING",
      "reason": "",
      "changes": [],
      "compatibility": "",
      "evidence": [],
      "next": ""
    }
  ]
}
```

`category` 仅行为流程使用，允许必须适配、可选适配、无需适配、待分类和范围外；`outcome` 沿用PENDING/MODIFIED/NO_CHANGE/DECISION_REQUIRED/EVIDENCE_GAP/OUT_OF_SCOPE；行为增加NOT_IMPLEMENTED，表示用户明确不实施。MODIFIED 必须提供本行的实际修改 changes，非 PENDING 须有具体 reason。changes 每条写「文件路径:行号：+或-加内容」，文件路径相对工程根；靠已批准的共享配置生效、调用处源码未改的行，写该配置文件的实际差异，不写调用处文件。changes/evidence 为字符串数组，compatibility/next 为字符串；废弃可另填字符串 impact 作为业务影响，缺省为空。PENDING 默认输出待处理说明，不代填无需适配。

同一文件的5个命中若只修改1个调用，只有对应rowId记MODIFIED，其余分别判断。旧rowClassifications若保留，必须与rowResults分类一致；不能自动把旧文件状态转换成每行结论。旧记录只读核对后，由模型依据spec和差异补齐。

统一生成CSV/HTML成功回读后，工具合并更新delivery.adaptedCsv/adaptedCsvSha256及delivery.report/reportSha256/reportPublishedAt/reportStatus和next，保留其他字段；reportInputs保存本次发布来源摘要（不是语义可信账本），包含当前结果表与相关决定，供verify检查源文件是否变化；旧报告不补造摘要。报告已交付不等于构建或设备验收通过。仍有判断、证据或rowResults.next及报告nextSteps声明的后续事项时保留待办；同步失败时保留HTML、非零退出并列出工程，相同输入与HTML可直接重试补同步，用户改过的HTML另存。

同一准确符号/变更与物理文件构成一个工作单元，一个文件多变更分别登记，原始重复行各自保留。按真实物理文件核对路径与范围。文件状态可为PENDING/PROCESSING/REVIEWED；REVIEWED只表示当前已评估，DECISION_REQUIRED/EVIDENCE_GAP仍未解决。组内不同结果分别记录，不用整组一次修改替代每行结论。

rowResults.reason记录真实判断，evidence关联实际读到的声明/资料/源码或工具结果，尚未处理保持PENDING。涉及特定分类或取材时按当前功能流程补充，不在本通用格式中预填。

逐文件记录真实差异和必要前后哈希/片段来源供安全继续，不复制整工程或建立blob/head/签名回执。attempts按[排错方法](../references/common/troubleshooting.md#定位与停止)保留同一错误的实质失败方案及环境阻断，不通过换组/目录重置次数。输入、源码、配置、SDK或包变化后核对影响，旧结论保留历史说明并标待复核，不继承通过。

行为评估agent只编辑独立评估草稿，修复agent返回实际差异；主agent统一调用接收/批准/处理工具更新本进度与分组，不另派更新agent。进入确认和交付前等待所有任务返回，避免并发覆盖。已有resolution记录处理决定，原category/reason/evidence不因接受新行为而改写。行为设备验证另以runtime记录sourceId/rowId选择、原始白盒事实和实际run路径，结构见[测试契约](../references/common/runtime-contracts.md)。包归档与设备实测证据分别保存在evidence并关联实际路径/哈希，before归档成功不表示before测试通过；修复后变化仅重建after并重测受影响用例，不覆盖原before。

按功能补充验证状态：行为可记录所选对比及原包归档受阻时的baselineDecision，跨系统处理与缺口使用现有compatibility和reason/evidence，不创建复扫或自动最低设备状态；废弃记录真实rescan及明确要求的单次runtime，不创建比较方式、阶段基线或降级字段。已退役项不生成NOT_RUN待办，历史记录只读，按当前动作与范围核对后继续。

## 废弃迁移验证记录

废弃迁移直接维护工程进度，使用本次任务内的真实文件。相对路径从工程交付目录解析。回执、日志及扫描原件保持原样，重试使用新的回执路径。

- `decisions.baselineBuild.receipt` 指向迁移前构建回执，`verification.compileReceipt` 指向迁移后完整构建回执。未修改时允许沿用基线。明确跳过基线时保留 `action: "SKIP"` 及用户答复和来源。修改后重新构建，输入后续变化时把过期的 `verification.compile`、`verification.rescan` 或 `verification.runtime` 标记为 `STALE`，重新取证后更新。
- 失败时分别在 `decisions.baselineBuild.analysis`、`verification.compileAnalysis` 登记分析数组。每项含 `key`、`cause` 和 `solution`。key 为相对工程的文件名加行号及日志已有的列号，形如 `entry/src/A.ets:12:4`，Windows 路径使用小写，目录分隔符统一为正斜杠。无法定位文件时使用原错误行。未核实的原因和解决方案留待分析。
- `verification.rescanBatchId` 保存本轮复扫批次。把逐项核对结果写入 `verification.residuals` 数组，每项含本批次 `findingId`、`kind`、`reason`、`next`。kind 可为合法低版本回退、尚未迁移、依赖代码告警、新增废弃调用或工具缺口。无可靠归属时保留待核实，不用旧行号猜测，不新增 CSV 列。
- `decisions.runtime` 区分未要求、用户明确不运行和要求单次验证。实际选择记录 answer、source 和范围。保留 `verification.runtime`、`runtimeNote` 和逐行实际观测，已有运行审计按 verificationSources 引用。仅有文字说明、安装成功或启动截图无法给出功能通过结论。
