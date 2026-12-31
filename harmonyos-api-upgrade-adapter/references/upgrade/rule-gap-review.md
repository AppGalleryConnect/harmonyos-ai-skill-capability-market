# 主 Agent 自动评估指定未覆盖条目

按[升级流程第 4.2 节](upgrade-workflow.md#42-主-agent-自动评估指定未覆盖条目)执行。最后一批主表和 RNOH 第二轮任务成功派出后，由主 agent 亲自处理。没有任务可派时直接核对。主 agent 在核查节点优先接收结果、补派和续评，不为补评派发子 agent。保持工程只读，按工程串行写进度。

## 只筛选三项

```console
node "<skill-root>/scripts/csv/cli.mjs" inspect --summary --task "<绝对taskFile>" --project "<工程>" --mode upgrade
```

本节开始后先核对回执。来源有效且 `ruleGapActionRequired=true` 时执行下方 `prepare-rule-gaps`，按返回的 entries 逐项处理。需要只读核对入选依据时，将上方 `--summary` 换成 `--rule-gaps`。筛选由工具读取同批次 `officialComparison` 完成，不手工提取全量清单。仅下表中身份明确、`from < 变更版本 ≤ to` 且状态为 `MISSING_RULE` 的条目进入评估。按精确 SDK 版本及阶段筛选。范围外及其他未覆盖条目不查案例、不读正文、不检索工程、不登记、不转交其他步骤。已有规则零命中、仅清单覆盖、无可执行规则、工程排除均不进入本节。

| changeId 与变更版本 | 核对条件 | 有影响时的 solution |
|---|---|---|
| SD2025020721034 · 5.0.2(14) Beta1 | target ≥ 14。分别追踪 showClose 和 SheetOptions.title（含标题 Builder）的实际值。隐藏关闭按钮且使用系统标题区域时才说明可用宽度差异。仅内容 Builder 中自行绘制的标题不能作为系统标题受影响的证据 | UI_IMPACT_ONLY 填 component、scenario、before、after，仅说明界面变化 |
| 328 · 5.0.3(15) Beta1 | target ≥ 15。核对 PC/2in1 的静态 supportWindowMode 和动态 StartOptions.supportWindowModes。区分最终生效路径、实际浮窗支持和业务预期，参考[窗口启动案例](examples/328.md) | GUIDANCE_ONLY 填 advice，按需填 scenario。若只配置全屏和分屏且需保留自由窗口，建议在生效路径保留原模式并增加 floating 或 FLOATING。明确期望全屏时无需适配 |
| SD2026032368425 · 26.0.0(26) Beta1 | ArkWeb 的 Chromium 内核从 132 升至 144。无额外 target 门槛。核对 Web 组件、封装、实际加载内容及官方正文引用的版本差异。勿混入 JSVM | 已核实的显式 null 仅填 scenario，reason 只写可能影响，任何交付内容均不给修改、替代或测试建议 |

聊天进度、审批和交付均不转述缺规则总数、候选 ID 清单、补评数量或调度过程。旧回执中的 `ruleGapCount`、`missingRuleCount` 和 `INCOMPLETE` 也不得用于生成提示、待办、人工确认或测试建议。补评专用回执中 `ruleGapCandidateCount` 为入选数。`ruleComparisonPendingCount` 记录映射或阶段待核对数。无比对时说明覆盖未知，`ruleComparisonSourceStale` 为 true 时先重新取得可信比对。

`ruleGapPendingCount` 包含未补评、需复核和已登记的证据缺口。`ruleGapActionCount` 只计前两类。大于 0 时不能生成方案、登记批准或通过交付核验。已登记具体 `next` 且依据未变的缺口可部分交付，不重复登记。

## 准备与登记

```console
node "<skill-root>/scripts/csv/cli.mjs" prepare-rule-gaps --task "<绝对taskFile>" --project "<工程>" --mode upgrade
```

优先使用宿主的文件检索工具，按工程范围限定路径和文件类型。使用 shell 时给通配符加引号，例如 `--include='*.ets'`。检索报错、路径不存在或结果被截断时先补查，不能当作零命中。检索 bindSheet 时区分系统标题、自绘内容和封装传参。确认未使用受影响标题区且无其他影响时记无需适配，无法确认有效参数时记待分类。328 要核对每个生效模块及动态启动路径。ArkWeb 要追踪导入、别名、封装和网页加载入口，第三方目录中的命中单列来源。记录实际检索范围、排除条件、文件及结论。

按回执中的 document、startLine 和可用的 endLine 阅读完整官方章节，单条文件缺少 endLine 时读至文末。仅在本轮源码与配置范围内追踪真实调用，排除 build、oh_modules 和生成目录。按[评估说明](../../agents/upgrade-assess-change.md#sdk-声明的位置与检索)核对真实 SDK。RNOH 只查宿主层。独立判断，不复用主表结论。

逐项准备 JSON。id 使用工具返回的完整 official ID，不用 changeId 或 rowId。files 包含实际核对的源码、配置和 SDK 声明文件，支持工程相对路径及绝对路径。证据与位置按实际情况填写。确认无需适配时，reason 首句用工程事实简述为什么不涉及，例如未使用相关接口、未配置相关选项或当前配置已满足要求。其后列出完整触发条件和核对过程。同一条目的不同场景在相应字段中按位置分行说明。

```json
{
  "id": "<工具返回的完整ID>",
  "category": "可选适配",
  "reason": "工具页从自由窗口启动变为全屏启动。",
  "evidence": ["<官方章节及当前工程配置依据>"],
  "locations": ["<实际生效的 Ability 配置位置>"],
  "files": ["<实际核对的文件>"],
  "solution": {
    "scenario": "在 2in1 设备上启动工具页",
    "advice": "若需保持自由窗口启动，建议在此 Ability 的 supportWindowMode 中保留 fullscreen、split 并增加 floating。"
  },
  "next": ""
}
```

```console
node "<skill-root>/scripts/csv/cli.mjs" record-rule-gap-review --task "<绝对taskFile>" --project "<工程>" --mode upgrade --input "<独立评估JSON>"
```

- 证实未触发或已满足预期填「无需适配」，不填 solution，next 为空。工具登记 NO_CHANGE。
- 有依据确认影响或可能影响填「可选适配」，按表填写 solution，next 为空。工具登记 REPORT_ONLY。三项均无修复批准、源码修改或独立测试待办。
- 证据不足填「待分类」，不填 solution，在 next 写具体补证动作。工具登记 PENDING。每次读取回执，确认剩余数量。

## 输入变化与复核

- `inspect --summary` 和 `validate --summary` 仅用 `ruleGapActionRequired` 判断是否需补评。专用 `inspect --rule-gaps` 中的 `ruleGapRechecks` 按条目列出 `changedFiles`。工具跟踪官方正文、工程配置、显式文件和本次范围内相关调用及模块清单。检索线索只用于发现变化，主 agent 仍须检查封装及调用链，把额外依据写入 files。引文按实际行号填写。
- 原 target、目标、扫描终点和 product 可核实时，只有该 product 的 target 按计划更新且其余配置值不变，才可沿用补评。此规则不授予修改权限，不替代批准、配置回读或构建校验。
- 发现失效时重新执行 `prepare-rule-gaps`，只处理返回的待办。若条目含 `recheck`，逐个读取 `recheck.changedFiles` 和当前差异，重新检索新增、删除或移动的调用，更新分类、位置、依据及文件。登记 JSON 顶层增加 `"recheckKey": "<当前 recheck.key>"` 和 `"recheckReason": "<具体变化、核对位置及结论依据>"`，即使结论不变也要填写。不可原样重放旧 JSON。复核期间输入再变时重新准备；缺证记待分类并明确 next。首次评估不填这两个字段。

## 交付与恢复

记录保存在 progress.ruleGapReviews。旧决定仅作历史证据。重新准备时保留仍有效的结果，旧批准不授权继续修改。对输入变化的记录重新核对，失效结论不进入报告。已完成或登记缺口后按主流程汇总。

报告在「变更扫描」表中展示本工程入选条目的依据、位置和结论。inspect --rule-gaps 的 ruleGapAssessedCount 与 ruleGapPendingCount 只统计候选，原始 CSV 的 pendingCount 不变。
