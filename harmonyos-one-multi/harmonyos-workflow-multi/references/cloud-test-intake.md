# 云测数据接入契约

云测试黑盒检测作为问题发现方式之一。云测任务的提交、排队、取消与状态查询由接入方/插件负责，Workflow 不感知执行过程；云测数据的下载与目录写入同样由接入方负责，Workflow 只读取。本文定义数据目录契约、报告生成命令和云测问题到 Issue 的映射规则。

## 数据目录契约

接入方按云测任务组落盘，目录位于 `<工程根>/.onemulti/cloud-test/`：

```
.onemulti/cloud-test/
└─ <taskGroupId>/                  ← 云测任务组ID，每次提测天然唯一
   ├─ overview.json                ← 测试结果总览
   ├─ problems.json                ← 问题总览
   ├─ detail-<taskId>.json         ← 问题详情（每设备/子任务一个）
   └─ screenshots/                 ← 由 cloud-report.py 生成（证据截图落地）
```

- `overview.json` 为测试结果总览裸数据（`{categoryResults, analysisSummary}`）；`problems.json` 为问题总览裸数组（`ProblemItem[]`）；`detail-<taskId>.json` 为问题详情裸数据。三者均兼容 `{code, msg, data}` 外壳与 MCP 包装格式（`result.structuredContent`、`result.content[0].text`），`cloud-report.py` 自动解包取业务数据。
- 回归重测产生新 `taskGroupId`，落在平级新目录，互不覆盖。
- 缺少必要文件时视为数据未就绪，明确告知用户并停止云测路径，不猜测补值；需要云测数据时，引导用户经云测接入方提交任务，数据落盘后从当前步骤接续。

## 使用流程

1. **检查数据**：进入第二步前检查 `.onemulti/cloud-test/`。存在多个任务组目录时，列出各目录的任务组ID与数据完整性，由用户选择；仅一个时直接使用并在 SPEC 展示时说明。
2. **生成报告**：

   ```bash
   python3 $OM/scripts/cloud-report.py $OM/cloud-test/<taskGroupId>/
   ```

   输出 `$OM/output/cloud-test-report-<taskGroupId>.html`；证据截图（问题总览 `errorPositions` 关联的截图）下载到 `<taskGroupId>/screenshots/`。生成后按 [报告规则](reporting.md) 调用当前环境提供的 HTML 预览能力将报告交付给用户；没有预览工具或调用失败时明确说明并提供文件路径，不得只在对话中复述结论。截图下载失败在页面中显示占位，不阻断流程。
3. **检查测试障碍**：先区分测试障碍与适配问题。测试障碍是测试本身未跑通（登录失败、未进入目标页面、设备执行异常等），不是应用适配缺陷，不建 Issue。判定依据：
   - `overview.analysisSummary.overallAnalysis.failedCategories` 非空 → 对应类别未完成，记录为障碍。
   - `overview.analysisSummary.deviceTestResult.failedDeviceModels` 非空 → 对应设备测试失败，记录为障碍。
   - `categoryResults[].executeStatus ≠ 3` → 该类别未完成，记录为障碍。
   - `detail` 中 `errorCode` 非空且无 `errorPositions`（即执行异常但无具体规则位置）→ 记录为障碍。

   障碍记入 `decisions.summary`，说明受影响类别、设备和原因，供报告提示未完成的测试范围；不建 Issue，不进入施工或验证计划。云测不提供页面级覆盖清单，未覆盖范围的说明仅限障碍与设备维度。已有适配问题不受障碍影响，照常进入下一步。
4. **生成适配清单**：按下方映射将云测问题转为该批 `issues`（即 SPEC）；确认后进入正常施工、验证与报告。

## 云测问题 → Issue 映射

| Issue 字段 | 取值来源 |
|---|---|
| `issueId` | `<batchId>-CT-<序号>`（CT 标识云测来源） |
| `batchId` / `page` | 页面定位结果（见下） |
| `domain` | 按映射表初判，未命中时 `global-adaptation` 并在 SPEC 中标注待领域确认 |
| `targetForms` | 按 detail `deviceInfo` 映射：直板机 `phone`、折叠屏 `foldable-expanded`、平板 `tablet` |
| `problem` | `useCaseCn` + `ruleNumber` + 规则现象摘要（中文，面向开发者） |
| `source` | `cloud_test` |
| `rootCause` / `proposal` | 由领域 Skill 分析页面代码补充，云测数据不提供根因 |
| `plannedFiles` | 定位到的页面文件 |
| `verification` | 由领域知识生成，与代码分析 Issue 同等要求 |

同一云测问题在多台设备命中同一规则时，`ProblemItem.errorTask` 已天然聚合，合并为一条 Issue，`targetForms` 汇总各设备形态。

`ruleDesc`、`ruleUrl`、证据截图本地路径、`errorCode`、出错截图位置写入 SPEC 展示内容与 evidence，不进入账本字段。

### domain 映射表（初版，按云测 useCase）

| 云测 useCase | 中文名 | domain |
|---|---|---|
| `NAVIGATION_BAR` | 导航栏 | `avoid-area` |
| `UX_APP_ICON_CHECKER` | 图标 | `size-layout` |
| 其他/未命中 | — | `global-adaptation`（SPEC 中标注待领域确认） |

## 页面定位

云测为黑盒检测，不提供代码位置。定位流程：

1. Agent 依据问题规则语义、证据截图与 `route-map.json` 页面清单给出候选页面及理由；
2. 加载命中的领域 Skill 分析候选页面代码，收敛判断；
3. Agent 自行定位到最终页面，不交由用户确认；无法定位的问题不建 Issue，记录到 `decisions`（summary 说明规则号、现象与"待定位"），供报告提示，不得猜测绑定页面。

## 修复后复测

云测复测能力（修复后重新提测验证规则通过）由接入方后续提供。当前验证仍按第四步既有 `testBackend` 执行；云测报告可作为补充证据展示，不替代验证计划。
