# DevEco规则包未覆盖条目的补充处理

U04b 在主 CSV 只读评估后处理规则缺口，先于 U05 方案展示、设备范围确认和测试语义冻结。输入是同区间官网声明、实际DevEco规则包比对结果、当前源码/配置及真实SDK，不读取或复用CSV对应规则的评估结论。

## 核对比对并登记决定

扫描器取得精确的 (from,to] 官网条目，与 DevEco 完整规则包按来源、官网 ID 和版本比对。采用清单范围时，能确认身份的推荐、可选清单条目也计入规则包覆盖。仅凭清单确认的条目状态为 `RULE_LISTED_NO_EXECUTABLE_MATCH`。在 `officialComparison` 查阅明细及文件哈希。补充评估只处理 `MISSING_RULE`，阶段或身份匹配不确定的条目按待核对状态记录。

完成主 CSV 只读评估后，先读取每个工程的比对结果。

```console
node "<skill-root>/scripts/csv/cli.mjs" inspect --task "<绝对taskFile>" --project "<工程>" --mode upgrade
```

若 `ruleGapDecisionRequired` 为 true，按 [U04b](upgrade-workflow.md#u04b-按需评估-deveco-规则包未覆盖条目)展示各工程的 `ruleGapCount` 并等待明确答复。沿用有效的 `ruleGapReviewDecision`。已开始补充评估的历史任务保留已有记录，按剩余事项继续。零行 CSV、全无需修改或仅评估任务也按实际比对结果处理。

缺少比对字段时记为覆盖情况未知。来源变化时，`ruleComparisonSourceStale` 为 true，重新取得可信比对后再确认。映射或阶段待核对项由 `ruleComparisonPendingCount` 单独记录。确认未覆盖数量为零时直接继续。

取得答复后，按工程将 `action`（跳过用 `SKIP`，补充评估用 `REVIEW`）、`basis`（inspect 返回的 `ruleGapBasis`）、`answer`（实际答复）和 `source`（可定位的对话来源）写入决定 JSON。决定 JSON 只有这四个字段，补充说明并入 `answer`：

```json
{
  "action": "SKIP",
  "basis": "<inspect 返回的 ruleGapBasis>",
  "answer": "跳过并保留缺口",
  "source": "<可定位的对话来源>"
}
```

```console
node "<skill-root>/scripts/csv/cli.mjs" record-rule-gap-decision --task "<绝对taskFile>" --project "<工程>" --mode upgrade --input "<决定JSON>" --receipt-output "<新回执JSON>"
```

决定保存在 `progress.decisions.ruleGapReview`。明确跳过适用于尚未开始逐条评估的工程。若需中止已开始的评估，保留已有结果和剩余事项，按当前进度交付。用户尚未答复时保留待决定。

## 独立评估

用户选择补充评估后，运行准备命令，按返回的独立 ID 逐条处理。

```console
node "<skill-root>/scripts/csv/cli.mjs" prepare-rule-gaps --task "<绝对taskFile>" --project "<工程>" --mode upgrade
```

逐条完整阅读返回的document/startLine/endLine及官网正文，核对生效条件、当前代码、配置和真实SDK。SDK 声明按[评估说明的定位表](../../agents/upgrade-assess-change.md#sdk-声明的位置与检索)直接打开对应目录或文件。分类沿用无需适配、可选适配、必须适配；证据不足保留待分类及具体next。不新增自定义扫描规则，不把检索命中当必须修改，也不把主CSV已经修改当前文件当本条已解决。

主agent准备独立JSON并使用record-rule-gap-review接收；id来自工具，不包含rowId。首次记录示例：

```json
{
  "id": "<工具返回的official-ID>",
  "category": "无需适配",
  "reason": "<官方触发条件与当前工程核对结果>",
  "evidence": ["<实际阅读的官方章节与SDK声明/检索依据>"],
  "locations": ["<实际文件及调用位置>"],
  "files": ["<实际核验的源码、配置及SDK声明文件>"],
  "proposal": "",
  "next": ""
}
```

```console
node "<skill-root>/scripts/csv/cli.mjs" record-rule-gap-review --task "<绝对taskFile>" --project "<工程>" --mode upgrade --input "<独立评估JSON>"
```

files支持工程相对路径或绝对路径，工具保存当前字节哈希；包含所有相关的实际输入，证据文字不能代替文件核对。无需适配不要求批准；有修复计划时在proposal写明业务方案、文件及共享影响，不能只写“已评估”。记录集中在progress.ruleGapReviews，工具不替模型判断语义。

检索工程使用事实时，先限定本轮源码与配置范围。调用 grep 或 glob 前设置路径与排除范围，遍历从源码目录开始，并排除 build、oh_modules 和其他生成目录。

## 按需批准与修复

确需修改时，主 agent 在交付目录保存该条独立方案 `spec-rule-gap-<完整ID>.md`，在 U05 与主 CSV spec 同次展示。仅对新增或实质改变的范围取得实际答复，原CSV方案和仍有效的批准不重复询问。向record-rule-gap-review提交同一id和decision，包含action、answer、source及可选plan；action为APPLY_APPROVED_CHANGE、ACCEPT_NEW_BEHAVIOR或NOT_IMPLEMENTED，接受新行为仅适用于可选适配。默认plan为该条独立方案，工具归档批准时原文并绑定当前proposal、分类和位置。

获批后在 U06 按相同的编码、SDK 失败契约和最小修改规则实施，再提交outcome=MODIFIED、非空changes、实际files和剩余next；已修改不表示构建或设备验收通过。方案实质变化必须重新展示受影响部分；不能只改outcome绕过批准。明确不实施或仅评估时沿用原真实答复与来源，不新询问修复授权；保留分类和未实施结论，不构建修复包。

U05 单列补充项的设备范围，使用官方条目 ID、场景和预期。需要对比时，在 U06 统一使用任何相关修改前归档的原包，修改前确定本项的业务判据。U08 对明确授权的场景单独取证，按条目登记实际阶段、通过或失败及证据路径。未选择、未运行或缺原包时，在本项 next 写明具体原因；原始 CSV 用例和统计保持原有行身份。历史任务发现新增影响时重新确认受影响方案，保留已有基线并如实标明不可比范围。

## 交付与继续

存在确认未覆盖条目时，report render 在 HTML 单列「DevEco 规则包未覆盖条目补充处理」。用户选择跳过时，章节只显示未覆盖数量和跳过摘要。validate/verify 返回 `ruleGapCount`、`ruleGapAssessedCount`、`ruleGapPendingCount`、`ruleGapSkippedCount` 和 `ruleComparisonPendingCount`。已跳过项计入 `ruleGapSkippedCount`，原 `pendingCount` 仍只统计原始 CSV 行。

ruleComparisonPendingCount只统计映射或阶段未定条目，不混入文件数量；规则包或官网来源变化另以ruleComparisonSourceStale=true及gaps表达，不因条目计数为零而认定比对仍有效。

补充完成不修改规则包本身的覆盖事实。官网/规则包来源变化后重新准备并评估，旧记录保留但不继承成功；相关输入或方案变化后重新核对，更新真实当前依据后再发布。U07同时检查补充修改的实际差异、异常处理、批准与剩余事项，全部结论以最终构建及实际验证范围为准。
