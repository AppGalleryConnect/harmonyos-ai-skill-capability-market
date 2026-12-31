# HarmonyOS SDK 版本升级 Skill

## 目录

- [1 功能概览](#1-功能概览)
- [2 环境依赖](#2-环境依赖)
- [3 安装](#3-安装)
- [4 快速上手](#4-快速上手)
- [5 行为变更适配](#5-行为变更适配)
- [6 废弃 API 迁移](#6-废弃-api-迁移)
- [7 常见问题](#7-常见问题)

## 1 功能概览

支持查询 HarmonyOS API 版本差异、评估工程升级影响，或迁移废弃 API。

| 使用场景 | 适用范围 | 主要交付件 |
| --- | --- | --- |
| [行为变更适配](#5-行为变更适配) | HAP 应用、指定模块或目录的 HAR，以及相关 C/C++ 代码 | 适配方案、逐行结果、HTML 报告及实际修改的差异文件 |
| [废弃 API 迁移](#6-废弃-api-迁移) | HAP 应用，可限定已注册模块或目录，不支持独立 HAR 入口 | 迁移结果、复扫后的残留清单及 HTML 报告 |

建议分开处理行为变更和废弃 API。两条流程都可以扫描工程或导入已有扫描 CSV。**先审阅方案，再决定全部修改、部分修改或暂不修改。** 仅评估时会生成报告，源码和工程配置保持不变。

## 2 环境依赖

支持 macOS 和 Windows 10/11 x64。根据任务准备以下环境。

| 任务 | 环境要求 |
| --- | --- |
| 查询版本差异 | Node.js 20 或以上 |
| 扫描、评估或修改工程 | 除 Node.js 外，还需覆盖目标版本的 DevEco Studio 和 HarmonyOS SDK。API 26 需 DevEco Studio 26.0.0+，API 24 需 6.1.1+ |
| 设备验证（可选） | 真机或模拟器。HAR 还需要可运行的宿主工程。行为变更自动验证需要 Python 和 Hypium，使用随包锁定的依赖时最低为 Python 3.12 |

可在对话中提供工具链路径，也可设置环境变量。对话中指定的路径优先，路径无效时需重新指定。

| 安装情况 | 路径配置 |
| --- | --- |
| 使用 IDE 内置 SDK | 提供 IDE 安装路径（`DEVECO_HOME`）或 SDK 路径（`DEVECO_SDK_HOME`）之一即可。只提供 SDK 时，从 SDK 根目录的上一级定位 IDE |
| IDE 和 SDK 分开安装 | 分别提供两个路径。SDK 使用根目录或其 `default` 子目录。IDE 在 macOS 上使用 `.app` 或其 `Contents` 目录，在 Windows 上使用安装根目录 |

未配置路径时，macOS 只检查 `/Applications/DevEco-Studio.app`。该目录不存在或在 Windows 上未配置路径时，Skill 会询问安装位置。扫描和构建前会[核对工具链](references/common/verification.md#环境与依赖)。若不支持目标版本，可换用其他安装重新检查。在此处停止或复检仍未通过时，不生成适配报告。

## 3 安装

将完整 Skill 目录复制到开发工具的 skills 目录。扫描器和查询工具随 Skill 分发，无需单独安装。以下以 OpenCode 为例。

全局安装，在下载目录的父目录执行：

```sh
mkdir -p ~/.config/opencode/skills
cp -r harmonyos-api-upgrade-adapter ~/.config/opencode/skills/
```

项目级安装，在 HarmonyOS 工程根目录执行：

```sh
mkdir -p .opencode/skills
cp -r "<下载目录>/harmonyos-api-upgrade-adapter" .opencode/skills/
```

| 开发工具 | 全局目录 | 项目级目录 |
| --- | --- | --- |
| DevEco Code | ~/.config/deveco/skills/ | <工程>/.deveco/skills/ |
| OpenCode | ~/.config/opencode/skills/ | <工程>/.opencode/skills/ |
| Codex | ~/.agents/skills/ | <工程>/.agents/skills/ |
| Claude Code | ~/.claude/skills/ | <工程>/.claude/skills/ |

## 4 快速上手

安装后，在开发工具中新开对话，任选一条示例发送。首次使用可先查询版本差异，确认工具能调用 Skill 并返回 CSV。

**查询版本差异**

```text
使用 harmonyos-api-upgrade-adapter，查询从 API 13 升级到 API 20 有哪些行为变更。
```

**仅扫描 API 行为变更调用点**

```text
使用 harmonyos-api-upgrade-adapter，仅扫描当前工程升级到 API 26 的行为变更。
交付原始扫描 CSV、实际扫描范围和覆盖摘要后结束。不评估、不修复、不验收。
```

**只评估升级风险，不修改**

```text
使用 harmonyos-api-upgrade-adapter，评估当前工程升级到 API 26 的影响。
只输出评估结果和建议，不修改源码或工程配置。
```

**升级目标版本并适配行为变更**

```text
使用 harmonyos-api-upgrade-adapter，将当前工程的 targetSdkVersion 升级到 API 26。
先展示行为变更适配方案，确认后再修改。修改后只编译构建，不运行设备测试。
```

**指定模块适配 API 行为变更**

将 `<模块名>` 替换为项目根目录 `build-profile.json5` 中 `modules[].name` 的实际值，例如 `aggregated_login`。

```text
使用 harmonyos-api-upgrade-adapter，仅扫描当前工程中已注册的 <模块名>，评估升级到 API 26 涉及的 API 行为变更。
先展示评估结论和方案，经我确认后再修改。修改后只编译构建，不运行设备测试。
```

**迁移废弃 API**

```text
使用 harmonyos-api-upgrade-adapter，扫描当前工程的废弃 API，说明替代接口和低版本兼容方案。
确认后再迁移，完成后构建并复扫，不运行设备测试。
```

## 5 行为变更适配

### 5.1 功能特性

<table>
  <thead>
    <tr><th scope="col" width="20%">功能</th><th scope="col">说明</th></tr>
  </thead>
  <tbody>
    <tr><td><a href="references/common/changelog-query.md">版本差异查询</a></td><td>优先查询华为知识库，支持单个版本或版本区间。区间不含起点、包含终点。例如从 API 13 升级到 API 20，查询范围为 API 14 至 20。</td></tr>
    <tr><td>原生工程扫描</td><td>结合变更引入版本、设备系统版本和官方触发条件评估影响。官方明确按目标版本区分行为时，核对应用或 <a href="references/upgrade/har-upgrade.md">HAR 宿主</a>的 <code>targetSdkVersion</code>。</td></tr>
    <tr><td>扫描覆盖</td><td>合并 DevEco Studio 的推荐和可选规则，再按工程适用性筛选。对升级区间内缺少规则的 <code>bindSheet</code> 标题布局、窗口全屏启动和 ArkWeb 内核 132 升至 144 三项变更进行<a href="references/upgrade/rule-gap-review.md">自动补评</a>，补评不修改工程。</td></tr>
    <tr><td rowspan="3">三方框架</td><td><strong><a href="references/upgrade/rnoh-upgrade.md">React Native（RNOH）</a></strong><br>核对框架层影响，列出受影响的 RN 业务 JS 位置，报告单列分析结果。</td></tr>
    <tr><td><strong><a href="references/upgrade/upgrade-workflow.md#flutter-鸿蒙-api-升级结论">Flutter</a></strong><br>已确认的变更不影响 Flutter 框架本身，可直接升级鸿蒙宿主的 API 版本。自有原生代码、插件原生实现和混合原生页面仍需评估。</td></tr>
    <tr><td><strong><a href="references/upgrade/kmp-scan.md">CPF KMP/CMP 2.2</a></strong><br>从鸿蒙宿主追踪 Kotlin 调用，按 API 17 起的兼容范围评估。获批修改后使用工程的 Gradle Wrapper 和匹配的 JDK <a href="references/upgrade/kmp-adaptation.md">构建 Kotlin/Native 库</a>，按 ABI 核对产物是否进入目标 HAP。</td></tr>
    <tr><td><a href="references/common/third-party-libs.md">三方库依赖评估</a></td><td>按包名、实际安装版本和升级区间逐一评估直接及间接依赖。在线取表失败时使用内置评估表，未命中时核对库声明的目标 API。结合实际用法决定是否将受影响的库纳入方案。</td></tr>
    <tr><td>适配实施</td><td>在批准范围内更新目标版本，逐文件做最小修改，默认保留 <code>compatibleSdkVersion</code>，尽量保持升级前的功能、交互和视觉体验。</td></tr>
    <tr><td>构建与验证</td><td>修改后完整构建，不复扫。可选择仅验证修改后的产物，或在同一设备上对比修改前后的版本。</td></tr>
  </tbody>
</table>

### 5.2 交互流程

只查询版本差异时直接交付清单。工程适配按[行为变更完整流程](references/upgrade/upgrade-workflow.md)分 9 步进行。

1. 确定工程、模块或目录。扫描 HAR 时指定升级前的版本。
2. 核对环境、目标版本和验证方式。只指定 API 级别且与当前 SDK 一致时，默认采用 SDK 的完整版本。明确指定的完整版本优先。
3. 扫描或导入记录，整理任务。取得三方库清单时评估依赖。
4. 按变更条目评估。变更清单已明确无需适配的命中行直接登记，结果表保留全部命中。
5. 展示 `spec.md`，确认修改范围。需要设备验证时，另行确认测试范围。
6. 实施获批修复。选择前后对比时，先归档原包并确定测试预期。
7. 复核代码和配置，完整构建修改后的工程。
8. 按选择执行设备验证并生成报告。
9. 核对覆盖情况，交付结果、未完成项和修改差异。

第 2 步的环境检查通过后，Skill 会先确认是否构建原工程，仅做评估时也会询问。计划实施修改时，还会单独确认完整构建后是否需要设备验证，以及采用哪种方式。你可以在发起任务时直接说明选择，Skill 会沿用已明确的选择。

**是否构建原工程？**

| 对话选项 | 实际执行 |
| --- | --- |
| 直接扫描并评估（默认） | 跳过原工程的完整构建，直接扫描并评估升级影响 |
| 同时验证原工程能否编译 | 使用当前 IDE 和 SDK，以原源码和原目标版本构建，检查工具链升级对编译的影响 |

**修改后如何验证？**

| 对话选项 | 实际执行 |
| --- | --- |
| 跳过自动验证 | 只做完整构建，后续可手动验证 |
| 执行自动验证 | 使用已配置的 Python 和 Hypium，在设备上验证修改后的功能和界面 |
| 执行自动对比验证 | 在同一设备上用相同的测试用例对比修改前后的功能和界面 |

选择前后对比验证时，需要在修改前构建并归档原包。设备测试只验证**已授权且实际修改的调用点**。界面视觉判断需要支持多模态的模型。

> **设备操作授权**适用于两条流程。选择设备验证后，Skill 默认会同意被测应用协议、按需登录并授予应用请求的权限。可提前限制这些操作。支付、清除数据仍需单独授权。遇到验证码或身份核验时，只暂停依赖人工操作的分支。

仅自动对比验证会在第 5 步确定方案和测试范围后检查[共享测试环境](references/common/runtime-contracts.md#运行环境)。已有环境离线复用，缺失时单独征求下载安装许可。拒绝安装只跳过本次对比，已批准的修改、构建和报告交付继续。

### 5.3 交付件与报告

**版本查询**默认交付四列 CSV，列出变更引入版本、生效条件、可点击的官方标题和变更类型。未指定路径时，优先使用会话交付目录，其次使用当前工作目录。

**工程适配**的结果默认保存在会话启动目录下。先打开 `upgrade/api-adapt-report.html`，在「变更扫描」查看影响与建议，在「验证结果」查看编译错误、处理建议和设备测试情况。

两棵交付件目录树都用 `<task-timestamp>` 表示任务时间戳，`<project-name>` 表示工程目录名称，`<batch-id>` 表示扫描批次 ID。

```text
.api-change-output/<task-timestamp>/
└── upgrade/
    ├── api-adapt-report.html                    # 评估适配报告
    ├── test-report.html                         # 设备测试报告（按需）
    └── <project-name>/
        ├── spec.md                              # 适配方案
        ├── scan-results-<batch-id>.csv          # 原始扫描结果
        ├── adapted-results-<batch-id>.csv       # 逐行评估结果
        ├── third-party-results-<batch-id>.csv   # 三方库评估结果（按需）
        ├── upgrade-changes.diff                 # 本次源码或配置的修改差异（有修改时生成）
        ├── progress.json                        # 处理进度
        ├── groups/                              # 分组评估和处理明细
        └── evidence/                            # 构建与验证证据
```

- **适配方案**在确认后只展示生效内容，其余事项可继续确认。仅评估时交付评估范围和结论。有实际修改时，可通过[差异文件](references/upgrade/upgrade-diff.md)核对本次改动。
- **逐行结果**中的评估结论说明是否需要适配，处理结论说明实际做了什么，包括「无需适配」「已适配」「待决策」「未实施」「仅提示」。
- **评估适配报告**汇总各工程的变更影响、评估结论、实际修改和待办。在「本次适配」查看源码与配置差异，在「用户测试建议」查看回归场景和预期结果。仅评估时也会生成报告，并标明未执行的构建或设备验证。
- **设备测试报告**按调用点汇总各轮测试结论、截图和未验证原因。逐行结果表末尾会追加测试截图路径。
- **三方库结果表**按实际安装版本列出评估结果。导入已有扫描 CSV 或关闭依赖采集时不生成。

## 6 废弃 API 迁移

### 6.1 功能特性

| 功能 | 说明 |
| --- | --- |
| 废弃调用扫描 | 根据目标 SDK 的废弃声明扫描 HAP 应用，可限定已注册模块或目录，按调用点输出原始结果 |
| 迁移方案 | 核对替代接口、可用版本和工程最低兼容版本，说明业务影响，必要时为低版本保留回退逻辑 |
| 迁移实施 | 逐文件展示方案，确认后按批准范围迁移，处理必要的跨文件修改 |
| 构建与验证 | 修改后完整构建并复扫，分类说明剩余调用。仅在明确要求时对当前产物做单次设备验证，不做前后对比。[设备操作授权](#52-交互流程)与行为变更适配相同 |

### 6.2 交互流程

[废弃 API 完整流程](references/deprecated/deprecated-api-adaptation.md)分 11 步进行。

1. 确定应用和迁移范围。
2. 核对 SDK、迁移目标和最低兼容版本，执行原工程构建。
3. 扫描或导入废弃调用记录。
4. 解析调用，按准确的接口符号归组。
5. 逐文件展示替代接口和兼容方案，确认全部修改、部分修改或暂不修改。
6. 实施批准的迁移和必要的跨文件修改。
7. 复核迁移语义和工程配置。
8. 完整构建并确认本次产物。
9. 重新扫描，分类说明剩余废弃调用。
10. 按要求验证当前产物中实际迁移的功能。
11. 核对迁移覆盖情况，交付报告和后续建议。

### 6.3 交付件与报告

迁移结果默认保存在会话启动目录下。先打开 `deprecated/api-adapt-report.html` 查看剩余废弃调用及处理建议。

```text
.api-change-output/<task-timestamp>/
└── deprecated/
    ├── api-adapt-report.html                    # 迁移报告
    └── <project-name>/
        ├── apiChange_<task-timestamp>.csv       # 原始扫描结果
        ├── adapted-results-<batch-id>.csv       # 逐行迁移结论
        ├── progress.json                        # 处理进度
        ├── groups/                              # 分组评估和处理明细
        └── evidence/                            # 构建与验证证据
```

在 `adapted-results-<batch-id>.csv` 中可逐行核对业务影响、变更文件和验证证据。

在 HTML 报告中查看迁移总览、用户确认记录和实际改动。可按处理状态筛选废弃调用，展开查看替代声明、兼容依据和后续事项。「验证结果」分别展示构建回执、最新同范围复扫的残留和单次真机验证。零残留不能证明功能已通过验证。

## 7 常见问题

**哪些环节会使用大模型？**

通过对话发起任务时，开发工具中的大模型会理解需求、调用工具并汇总结果。

| 环节 | 大模型与工具的分工 |
| --- | --- |
| 版本查询与扫描 | 查询工具获取版本资料，扫描器执行扫描并输出结果。 |
| 评估与适配 | 大模型结合源码和变更规则判断影响、拟定方案，并实施获批的修改。 |
| 构建与报告 | Hvigor 执行构建，报告脚本生成报告。大模型按需分析报错、说明结论。 |
| 设备验证（可选） | 设备工具执行用例并采集证据。大模型按需设计用例、审阅截图和排查失败。 |

**跳过原工程构建后，后面还会执行编译吗？**

如果涉及[原生模块扫描](references/common/native-adaptation.md#扫描与输入边界)，仍可能安装依赖或编译模块。可在请求中注明“禁止安装依赖和执行任何构建”，但可能影响原生代码的扫描覆盖范围。

**是否支持离线查询？**

默认使用华为知识库，离线时使用共享缓存和内置资料。

| 平台 | 变更资料缓存 |
| --- | --- |
| macOS | `~/.harmonyos-api-upgrade-adapter/changelogs/` |
| Windows PowerShell | `%USERPROFILE%\.harmonyos-api-upgrade-adapter\changelogs` |

**任务中断后如何继续？**

请说明要继续的原任务。Skill 会核对已有进度、用户决定和执行记录。两条流程都在[各工程目录](references/common/task-output.md#目录结构与路径字段)中保留 `progress.json`、`groups/` 和 `evidence/`。已成功但尚未登记的步骤只补登记，操作结果不明确时先核实再继续。详见[排错与继续](references/common/troubleshooting.md)。
