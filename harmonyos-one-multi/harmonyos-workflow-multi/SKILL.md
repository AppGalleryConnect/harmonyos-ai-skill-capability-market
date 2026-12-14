---
name: harmonyos-workflow-multi
license: Apache-2.0
metadata:
  version: v1.0.0
  created: "2026-10-30"
  updated: "2026-10-30"
description: 判断 HarmonyOS 一多适配请求是直接修复、全量分析还是按预定流程交付。范围和预期明确的局部问题交给对应领域 Skill；ArkTS、H5、Flutter、RN 的页面集或工程适配，以及明确要求分批 SPEC、高保真、完整验证与报告时使用本 Skill。统一五步交付，按框架选择工程分析和验证方式，具体修法来自独立领域 Skill。当前不编排 2in1/PC 适配。
---

# HarmonyOS 一多全流程

## 适用边界

本 Skill 是 ArkTS、H5、Flutter、RN 的可选工程级流程，不是所有一多问题的唯一入口。用户未要求全流程、且目标和预期明确的局部问题，直接使用命中的领域 Skill，不创建 `.onemulti`、批次或报告。

全流程统一按下文五步执行；H5、Flutter、RN 先读 [框架接入](references/framework-workflow.md)，分别使用 `harmonyos-h5-multi`、`harmonyos-flutter-multi`、`harmonyos-rn-multi` 的知识。领域文档中的诊断、实施和验收方法按当前步骤使用，不另起流程或提前施工。

混合工程先确认前端源码、原生宿主及关联；仅存在 `.ets` 或 `ohos/` 不代表整个工程属于原生 ArkTS。只提供一端时仅处理可确认范围，缺失对端明确交接，不以宿主扫描或构建冒充三方页面分析与验证。

本 Skill 只定义范围、扫描、批次、确认、施工顺序、验证证据和报告契约。不在这里推断断点、布局或 Camera API 修法。进入问题诊断、方案、施工和领域验证时，必须加载与当前问题匹配的独立领域 Skill。

当前支持手机、折叠屏和平板形态，不支持 2in1/PC。范围或冻结验证计划明确包含 2in1/PC 时，记录为当前不支持并停止对应项，不得映射成其他设备继续执行。

**待办约束：** 进入五步闭环时，用户可见 Todo 固定为五项，与下文五步一一对应。前置准备、构建、扫描等不单列；多批次复用第二至第五项，仅更新批次标识和状态。

## 前置准备

全部命令用 `$OM` 表示流程 Skill 根目录：

```bash
export OM=.onemulti  # 已安装到工程
export OM=.          # 直接在本 Skill 源目录工作
```

运行环境不能读取工程外文件时，执行：

```bash
python3 <workflow Skill源目录>/scripts/install-to-project.py <工程根>
```

安装器只复制流程资源到 `<工程根>/.onemulti/`，并保留已有账本、证据和报告。领域 Skill 不安装到 `.onemulti`。

## 接续任务

先读取已有 `$OM/decisions.json`。任务未完成时从当前进度继续；`task.status=completed` 时，由 Agent 判断本次请求是原任务的修正、补测或方案调整，还是新的独立任务：延续任务保留产物并刷新相关批次状态；新任务先清理旧任务产物，再从第一步开始。具体命令按 [任务账本](references/task-ledger.md#接续与新任务)。仅查询或解释不改状态，无法判断时先询问，不自行清理。

## 云测试功能介绍

云测试是华为开发者中心提供的一站式云端真机测试服务：上传应用包并选择测试范围后，由云端真机遍历执行并出具测试报告，帮助在开发阶段提前发现并定位问题。测试专项包括兼容性、稳定性、性能、功耗、UX 和隐私测试，分上架测试与自定义测试两种场景；测试前可设置登录账号等预置条件，并可按设备形态、系统版本、API Level 筛选真机。

本流程接入的云测试专指其中的 UX 测试：在手机、折叠屏和平板真机上对应用做黑盒 UX 检测，覆盖基础体验、系统特性适配、视觉风格、动效、大屏体验等问题类别，检测结果落盘为 `.onemulti/cloud-test/` 云测数据。

进入五步闭环前确定本次问题发现方式，并通过 `put-decision` 写入 `decisions`（`summary` 记录方式与理由）：

- 用户提示词中明确提及云测试/云测/CloudTest → `cloud_test`。
- 其余情况 → `code_analysis`，不主动询问用户是否采用云测试。

用户要求云测试但本次范围为局部适配（非全工程）时，先说明两点限制：云测试仅支持全量扫描，无法只覆盖局部页面；当前接入的云测仅覆盖 UX 检测，相机等适配场景不在其能力范围内。由用户确认是否改为全工程适配；不改范围则不采用云测试，用代码分析检测。

`cloud_test` 先按 [云测数据接入](references/cloud-test-intake.md) 检查 `.onemulti/cloud-test/` 数据、生成并展示 HTML 报告，云测问题作为 SPEC 的问题来源之一；`code_analysis` 即原流程的领域问题分析。页面发现、批次划分与账本结构不因问题发现方式改变。

## 五步闭环

### 1. 确认范围并生成批次计划

确认代码范围、目标设备/形态和排除项，按工程已有命令记录构建基线。原生 ArkTS 工程按 [页面发现](references/page-inventory.md) 运行 `project-scan.py`；H5、Flutter、RN 按 [框架接入](references/framework-workflow.md) 分析入口、页面或功能区、公共依赖及可用源码层，不强制运行原生扫描器或生成全工程路由图。

按可独立修改与验证的页面、功能或公共依赖划分批次；范围小时只建一批。按 [路由表契约](references/route-map.md) 记录本次批次验证所需的已核实访问路径。本步只确定范围与计划，风险扫描仅提供线索，不生成具体 Issue 或修法。

确认 `task.targetForms` 后，有 HarmonyOS 宿主源码时核对其模块安装能力：加载 UI 领域 Skill 读取 `references/module-device-types.md`，检查确认宿主范围内全部 HAP/HAR/HSP 的 `module.deviceTypes`，不能只查入口 HAP。缺失或不符在第二步生成 packaging Issue（`source=baseline`）随 SPEC 确认，不在 `decisions` 重复记录；无宿主源码时记录限制，不要求前端工程虚构 `module.json5`。

本步不为具体修法检索官方文档。

按 [任务账本](references/task-ledger.md) 使用 `bootstrap` 初始化 `$OM/decisions.json`；用户已要求高保真时，将对应批次的 `hifiRequired` 写为 `true`。多批任务尚未明确生成范围时，只询问先生成第一批 SPEC，还是先生成全部 SPEC；等待用户答复，按答复更新 `task.confirmationMode` 后再进入第二步。已明确选择时直接沿用；单批任务使用 `batch`，不询问模式。

**确认交互串行：** 批次模式选择与高保真/施工选择分阶段进行，每次只发一个问题，不在同一次调用中放入两个问题，也不在前一问题未答复时追加下一问题。异步提问工具返回不代表用户已答复；未答复前不推进依赖该选择的步骤，不以默认值、预选项或等待超时替代答复。选择生成范围只授权生成 SPEC，不代表确认方案或允许施工。

### 2. 逐批生成并确认 SPEC

问题来源按已确定的问题发现方式执行：`cloud_test` 按云测数据接入将云测问题转为 issues（`source=cloud_test`），页面绑定按 intake 契约由 Agent 自行定位；`code_analysis` 由领域知识分析生成。云测问题提供现象、规则与证据截图，根因、方案和验证方法仍由领域 Skill 补充，不降低 SPEC 完整性要求。

按确认模式为当前批或全部批次加载命中的领域 Skill，由领域知识确定现象、证据、根因、方案、计划文件和验证方法。写入 `decisions.json` 的各批 `issues` 就是 SPEC，不生成第二份 PRD/SPEC。第一步 deviceTypes 核对发现缺失或不符时，本步必须生成 packaging Issue（计划文件为对应 `module.json5`），与页面 Issue 一并确认。

每个 Issue 写入 `targetForms` 和最小 `verification`，明确验收形态、访问路径与预期效果，随 SPEC 确认后保留。字段规则按 [任务账本](references/task-ledger.md)。

全量适配发现的范围内问题统一纳入 SPEC，不另列“适配前问题”。局部任务发现范围外已有问题时，先在 `decisions.summary` 写清位置、现象及“本次不修改，是否纳入需用户确认”，供报告提示；未获确认前不建立施工 Issue 或扩大修改。

这是官方文档检索的主要阶段：当领域 Skill 判断 API、版本、系统行为或知识缺口需要核实时，按该领域 Skill 的规则执行 `devecocli docs search/read`；不得用搜索摘要替代领域诊断。

交付 SPEC 前先读 [高保真流程契约](references/hifi-delivery.md) 及账本：`batch.hifiRequired=true` 时直接生成 HTML，设备覆盖读取 `task.targetForms`，不得按批自行缩减。批次模式已确定、对应 SPEC 已生成并展示后，按用户已明确选择的范围处理：

- 尚未要求高保真、也未明确拒绝且不是极小改动时，只发一个问题，合并提供“先生成高保真预览，再确认施工”“确认 SPEC，直接施工”“调整 SPEC”三个选择；不再另发批次模式或“是否确认本批 SPEC”问题。选择直接施工即确认已展示的 SPEC，回写确认状态后进入第三步。
- 选择预览后写回对应批次要求，完成并展示 HTML 后，再用一个问题确认 SPEC 与预览是否可以施工；选择预览本身不代表允许施工。
- 已要求高保真时直接交付 SPEC 与 HTML，再一并确认，不重复询问是否预览。没有高保真要求的极小改动，或用户已明确拒绝预览的范围，只确认 SPEC；极小改动不能覆盖已有高保真要求。已经明确确认的范围，在方案与预览未变更时不重复确认。

`aggregate` 模式先交付全部 SPEC 和所有要求的批次 HTML，再统一确认；不得用 SPEC 已确认代替高保真交付。

未获得整批确认前不得进入施工。

### 3. 按已确认 Issue 施工

以当前批次确认的 Issue、允许文件和目标形态为边界，加载对应领域 Skill 完成修改，不替换工程现有框架。每个 Issue 施工后立即回写 `changeStatus`、实际文件和变更摘要。

只有实际编译暴露 API 不兼容或文档事实冲突时，才在本步补充检索并核实全文；不得借此扩大已确认范围。

当前批已有高保真时，SPEC 控制修改范围和方案，HTML 控制已确认的布局、比例、位置和组件状态。

施工结束后按 [工具说明](references/tooling.md) 记录构建和适用检查结果；检查失败不阻断进入第四步，由验证阶段判断修复或记录限制。

### 4. 验证、修复并回写证据

先按 [验证入口](references/verification.md#确认测试范围) 确认本批测试范围；用户已明确选择时不重复询问。

按 [验证入口](references/verification.md) 选择本批 `testBackend`：`pipeline`（默认）按 [测试接入](references/verification-pipeline.md) 说明工程与批次，用四字段 JSON 调用 `multi-form-test-pipeline`；首测与修复后复验均按此格式传递范围，再读取结果，不写测试目录或编排其内部流程；`builtin` 使用原有流程。结束、中断及恢复时读取已有结果，具体回写仅在本步读取对应说明。

只修复有证据表明由本批修改引起的问题，每批最多 5 轮；连续两轮无新增证据或根因进展时停止。可修复问题继续下一轮，不因首轮失败直接收尾。验证通过、无可继续自动修复项或达到停止条件后，记录遗留问题并进入报告；无法形成可靠证据时记为未验证，不得用编译成功代替运行或视觉结论。

验证失败且根因不明确时，可按领域 Skill 规则查询官方 FAQ 或最佳实践；报告阶段不再检索文档。

### 5. 生成批次报告与最终汇总

验证循环结束后，按 [报告规则](references/reporting.md) 生成 HTML；失败和未验证结果不阻断报告生成。脚本自带输入校验，无需重复执行校验命令：

```bash
python3 $OM/scripts/render-report.py $OM --batch-id <batchId>
```

批次报告展示后，只有用户明确同意继续才进入下一批；此时不得提前生成汇总报告。全部批次进入终态后，再单独执行：

```bash
python3 $OM/scripts/render-report.py $OM --summary
```

单批任务也在批次报告完成后生成汇总报告。汇总只聚合已有结果，不重跑测试。

## 资源路由

- H5、Flutter、RN 与混合工程：[framework-workflow.md](references/framework-workflow.md)。
- 云测数据接入：[cloud-test-intake.md](references/cloud-test-intake.md)。
- 页面与路由扫描：[page-inventory.md](references/page-inventory.md)、[route-map.md](references/route-map.md)。
- 账本与状态：[task-ledger.md](references/task-ledger.md)。
- 高保真编排：[hifi-delivery.md](references/hifi-delivery.md)。
- 验证与证据：[verification.md](references/verification.md)、[multimodal-common-issues.md](references/multimodal-common-issues.md)。
- 报告：[reporting.md](references/reporting.md)。
- 工具边界：[tooling.md](references/tooling.md)。

## 不可破坏的边界

- 不在 workflow 中复制领域根因、修法、API 矩阵或代码资产。
- 不要求领域 Skill 引用 workflow 的目录、脚本、账本或报告。
- Workflow 管理批次、用户确认、正式账本、证据索引与交付报告；外部能力的源文件和运行产物只读接入。
- Workflow 只读取 `.onemulti/cloud-test/` 云测数据目录；数据下载与目录写入由云测接入方负责，本流程不代管、不清理该目录。
- 子 Agent 不是本流程的必要依赖。
