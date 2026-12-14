---
name: harmonyos-ui-multi
license: Apache-2.0
metadata:
  version: v1.0.0
  created: "2026-10-30"
  updated: "2026-11-03"
description: 提供 HarmonyOS ArkUI 一多适配知识，用于分析或直接诊断、修复明确的局部布局问题，包括断点与响应式布局、导航挪移、留白或遮挡、安全区与软键盘、折展与悬停、横竖屏等。当前覆盖手机、折叠屏和平板，不覆盖 2in1/PC。工程扫描、批次 SPEC、完整验证和报告不由本 Skill 编排。
---

# HarmonyOS 一多 UI 知识与问题处理

## 适用范围

本 Skill 用于原生 ArkUI 页面、组件、导航、窗口和屏幕形态的局部诊断与修复，覆盖布局适配、安全区与键盘避让、折叠形态与折痕、方向与旋转、用户偏好适配、窗口形态六个领域。相机链路不在范围内——扫码 customScan、拍照、录像预览等使用相机的页面（含其横竖屏互搏、强制横屏、预览拉伸问题）交给 `harmonyos-camera-multi`；三方框架和 H5 DOM/CSS 也不在范围内。

当前设备范围是手机、折叠屏和平板。明确要求 2in1/PC 的任务应说明当前不支持，不得套用平板或超宽窗口方案冒充完成。

## 问题处理步骤

### 1. 明确意图与代码范围

用户要求分析时只输出诊断和建议；用户要求修复时，在明确文件范围内直接修改。只读取当前问题的目标页面、组件和直接依赖，确认目标形态、触发现象及已有断点、窗口和状态管理。目标不清楚且无法从源码定位时才补充询问，不扩展为全工程扫描。

### 2. 从场景索引进入具体资料

读取 [references/scenarios.md](references/scenarios.md)，结合用户现象和目标源码定位条目，再沿该行链接读取具体场景文档的对应章节。索引只负责定位，根因与方案在场景文档中；不要跳过场景索引直接从 domain 或历史根因资料选修法。

### 3. 核实根因并选择修改路径

逐行核对场景中的现象、结构前提、根因与方案，以源码或已提供信息确认适用条件，不能仅凭症状套用整行修法。需要原则和 API 说明时读对应 domain 段落；需要正反例或复用代码时，再打开该行引用的案例或资产。只有现有场景和分析无法满足用户目标，且用户需要进一步历史解释时，才补充读取根因资料。

### 4. 最小修改与简单编译

分析任务给出已核实的根因和方案，不修改代码。修复任务只修改首个错误约束及其必要依赖，遵守下文的实施约束，再执行工程自带的简单编译。构建失败时依据诊断修正本次改动；涉及 API 不确定性时按下文核实官方文档。

资料与处理顺序：

```text
明确意图与目标源码
→ references/scenarios.md → 对应场景章节
→ 必要 domain 段落 → 必要案例/资产（资料不足时再补充历史根因）
→ 核实首个错误 → 分析建议或最小修改 → 修复后执行编译
```

## 按需阅读路径

先通过场景索引命中条目；下表说明六个领域对应的场景文档和原则资料，不是第二份症状入口。只读取所需章节。

| 索引领域 | 根因—方案所在的场景文档 | 原则与 API 说明 |
|---|---|---|
| 布局适配 | [size-layout.md](references/scenarios/size-layout.md) | [domains/size-layout.md](domains/size-layout.md) |
| 安全区与键盘避让 | [avoid-area.md](references/scenarios/avoid-area.md) | [domains/avoid-area.md](domains/avoid-area.md) |
| 折叠形态与折痕 | [fold-form.md](references/scenarios/fold-form.md) | [domains/fold-form.md](domains/fold-form.md) |
| 方向与旋转 | [orientation.md](references/scenarios/orientation.md) | [domains/orientation.md](domains/orientation.md) |
| 用户偏好适配 | [global-adaptation.md](references/scenarios/global-adaptation.md) | [domains/global-adaptation.md](domains/global-adaptation.md) |
| 窗口形态 | [window-form.md](references/scenarios/window-form.md) | [domains/window-form.md](domains/window-form.md) |

场景文档引用的资源按以下条件补读：

- 现有场景和分析无法满足用户目标、且用户需要进一步历史解释：再查 [root-causes.md](references/root-causes.md) 的命中行，保留原 ID，不从头通读；它不是默认入口。
- 需要正反例或可执行写法：打开场景实施资料栏指定的 `references/cases/` 文件和对应章节，不复制整个案例。
- 需要复用代码：查 [assets-catalog.md](references/assets-catalog.md)，只读取解决已核实根因的最小资产，先确认工程已有实现。
- 根因涉及增列、分栏、挪移或局部限宽：读 [layout-strategies.md](references/layout-strategies.md)，按内容语义选择结构。
- 需要核对目标设备尺寸：只查 [device-matrix.md](references/device-matrix.md) 的相关行，不用设备型号代替窗口断点。
- 需要确定方向策略：读 [window-rotation-policy.md](references/window-rotation-policy.md)，核对允许方向、系统旋转锁和窗口场景。
- 用户需要多设备视觉方案：读 [hifi-html.md](references/hifi-html.md)。高保真只表达方案，输出位置、命名和确认方式由调用方决定。

## 官方文档核实

先依据工程源码和 Skill 资料定位问题。只有 API 名称、签名、API Level 或系统行为不确定，现有知识未覆盖，或编译结果与知识冲突时，才使用 `devecocli docs search` 查找候选文档，并用 `devecocli docs read <documentId>` 读取命中文档全文。现象类问题优先全库检索，明确的 API 问题可限定 `--catalog harmonyos-references`。

搜索摘要只用于选择文档，不作为结论。官方文档核实事实，Skill 约束方案选择；API 可用性以工程 SDK 类型定义和实际编译为准，运行行为以设备证据为准。

## 实施约束

- 保留窄屏页面的信息顺序、交互、路由和业务状态。
- 按窗口或容器实际可用宽高决策，不用设备型号、物理分辨率或固定像素代替断点。
- 优先复用工程已有基础设施；不存在时才引入最小封装，禁止每页建一套窗口监听。
- 不把“居中限宽”当作所有宽屏页的默认方案；按内容语义在重复、挪移、分栏和必要缩进中选择。
- 不主动将 `NavigationMode.Stack` 改为 `Auto/Split`；只有用户明确要求，或工程已有分栏语义时才使用。
- 目标代码涉及 `Navigation` 时，按 `domains/size-layout.md` 的分栏要点核查显式模式与默认模式，保留单栏或分栏的业务语义。
- 修改或重排组件时保留既有 `.id()` 值，避免破坏 UI 自动化用例。

## 编译验证

修复任务收尾时，目标形态含折叠屏展开态、平板等非 phone 形态，或涉及 HAP/HAR/HSP 的目标设备声明时，先读 [module-device-types.md](references/module-device-types.md)，核对全部 HAP/HAR/HSP 的 `module.json5` 中 `module.deviceTypes`，不能只查入口 HAP。

修改后执行工程自带构建，优先使用：

```bash
devecocli build
```

只执行简单编译，不启动设备、不执行多模态测试，也不维护验证证据。构建通过只表示代码可编译，运行和视觉结果仍为未验证；未能执行构建时说明原因，不声称通过。
