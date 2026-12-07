# multi-form-test-pipeline

一多测试 Skill：从 `decisions.json` 的 Issues 和 `route-map.json` 出发，设计用例、按页面组操作设备并采证，调用独立 `ux-judge` 完成判定，最后生成报告。默认只做 Adapt 验证；用户明确要求时复用已有证据补充 Health 检查。

## 目录

- [使用场景](#使用场景)
- [快速使用](#快速使用)
- [技术架构](#技术架构)
- [用例设计：断点覆盖](#用例设计断点覆盖)
- [用例执行：设备绑定、分组与排序](#用例执行设备绑定分组与排序)
- [用例报告：结果与证据](#用例报告结果与证据)
- [完整流程示例](#完整流程示例)
- [开发与验证](#开发与验证)

## 使用场景

| 场景 | 使用方式与测试范围 | 支持情况 |
|---|---|---|
| **代码修改后验证** | 修改代码并更新 `decisions.json`，指定一个或多个 `issueId`，验证相关修改 | 已支持 |
| **问题回归** | 指定历史 run 和 Case ID，复用测试定义与原设备 SN，重新采证判定，结果写入新 run | 已支持，见 [Case 回归](references/regression.md) |
| **新增设备补测** | 探测指定授权设备，对照完整设计和明确提供的历史覆盖，脚本仅准备尚未完成验证的目标 | 已支持，见 [新增设备补测](references/new-device.md) |

新增设备补测以 **Issue + 断点** 为基本覆盖单位：已有判定结果的断点不因新增设备而重复测试，阻塞或跳过的目标仍需补测；Issue 明确指定的设备、方向或形态约束必须保留。例如已测 sm、md，新设备支持 sm、md、lg，则只补测 lg。

Issue 验证采用下述完整流程；Case 回归和新增设备补测复用原定义，跳过用例设计，由脚本重新生成执行安排。Issue 验证未指定 `issueId` 时，测试范围为 `decisions.json` 中的全部 Issues。

## 快速使用

### 1. 准备环境与安装 Skill

环境要求：Python ≥3.10、Hypium ≥6.0.7、HDC、DevEco CLI、连接的鸿蒙设备，以及支持图片输入的 OpenAI 兼容模型端点。

```bash
git clone https://gitcode.com/harmonytest/multi-form-test-pipeline.git
```

将仓库根目录安装为 Agent 环境中的 `multi-form-test-pipeline` Skill，并安装以下依赖：

| 依赖 Skill | 职责 | 版本与安装 |
|---|---|---|
| [python-hypium](https://gitcode.com/harmonytest/python-hypium) | 设备控制、页面操作、截图与布局采集 | 按 `runtime-dependencies.json` 解析版本，默认 `main` 最新提交，并校验 API v2 |
| [ux-judge](https://gitcode.com/harmonytest/ux-judge) | 证据契约、预处理与模型判定 | 使用任务选择的版本，默认 `main` 最新提交 |

平台会将依赖装入同一次任务的 Skill 目录，并记录解析出的 commit。手动使用时按清单安装至本 Skill 的同级目录；`python-hypium` 也支持通过 `PYTHON_HYPIUM_SKILL_DIR` 显式指定路径。

### 2. 配置模型

从 `config.example.yaml` 复制为本地 `config.yaml`，填写 `execute_model`。密钥不提交到仓库。

### 3. 发起测试

触发“一多测试流水线”，提供工程、`decisions.json`、`route-map.json` 和目标设备，按 [SKILL.md](SKILL.md) 执行。Agent 按独立 ux-judge 的输入契约准备证据并执行判定，详见 [UX Judge 协作协议](references/ux-judge-integration.md)。

## 技术架构

![一多测试 Skill 架构：用例设计、用例执行、用例报告](docs/architecture.svg)

Agent 负责设计、导航操作和失败项复核，不派发子 Agent，不生成 Hypium 用例脚本；脚本负责计划生成、分组排序、Health 证据去重和结果接入。公共设备操作由 `python-hypium` 提供，不依赖 `test-runner`。

## 用例设计：断点覆盖

**核心思想：以 Issue 定义测试目标，以断点消除设备形态间的重复覆盖。**

- **按问题设计**：从 Issue 的检查点、预期和路由生成用例，保留 `issueId` 关联。
- **按断点展开**：设备形态映射到所需断点；同一 Issue 的相同断点只保留一次。明确指定的设备、方向或折叠状态约束不能省略。
- **设计与设备解耦**：先确定完整覆盖目标，再绑定在线设备；无设备可执行的目标保留，不缩减测试范围。

## 用例执行：设备绑定、分组与排序

**核心思想：将独立用例组织成可共享采证的页面组，减少设备切换与重复导航。**

- **用例绑定设备**：按设备实测断点能力分配，优先让一台设备覆盖更多断点。设备尺寸、形态与断点说明见 [设备表](references/device-matrix.md)。
- **设备内执行组排序**：同一设备、同一页面且状态兼容的用例组成执行组；根据当前锚点排序，清除登录态或数据的操作后置。
- **按组采证、判定与复核**：每组独立恢复锚点并导航，组内共享采证；各 Case 独立判定与复核，保留各自结果。

无法覆盖的断点标记为 `unavailable`，不以其他断点替代。明确指定的设备、方向和折叠状态约束贯穿绑定与执行。

### 起始锚点

锚点是应用启动后可恢复、可验证的起始页面状态，使执行组不依赖上一组的结束位置或 Back 返回。

| 类型 | 起始页面 | 恢复方式 |
|---|---|---|
| `home` | 首页 | 重启应用，核验首页及必要登录状态 |
| `login` | 登录页 | 在未登录状态下重启，核验登录页 |
| `onboarding` | 首次引导或隐私页 | 按授权卸载重装，核验引导页 |

登录页若需从首页点击进入，起始锚点仍为 `home`；重启不等于退出登录。

### 设备内执行组排序

输入：该设备的页面组、各组起始锚点及设备当前状态。输出：页面组执行顺序。

| 优先级 | 规则 |
|---|---|
| 1 | 优先执行设备当前锚点与状态能满足的组 |
| 2 | 相同锚点、状态兼容的组连续执行，同等条件按 caseId 稳定排序 |
| 3 | 会清除已有登录态或数据的锚点切换后置 |

组内用例不拆散，同一设备上的组按排序结果执行。

完整执行约束见 [起始锚点与设备内排序](references/issue-driven-workflow.md#起始锚点与设备内排序)。

## 用例报告：结果与证据

报告保留每个 Adapt / Health Case 的结果、证据和复核结论；Adapt 结果关联原 Issue。

全部 Adapt 闭环后，`health_batch.py` 复用已有证据，去重生成 Health Cases 并批量判定，仅检查证据满足契约的项目。Health 不关联原 Issue，不改变 Adapt 结果；`health-phase.json` 记录独立耗时与 Token。

平台 Evaluation Agent 的最终真实问题对比属于平台评测环节，不属于本 Skill 流程。

## 完整流程示例

### 断点覆盖与共享采证示例

2 个 Issue 指向同一页面，均要求 phone + foldable + tablet。以下假设未指定额外设备、方向或折叠状态约束，且页面支持原地切换断点。

| 阶段 | 层级 | Issue 1 | Issue 2 | 进入页面 | 安装设备 |
|---|---|---|---|---|---|
| 输入 | | phone, foldable, tablet | phone, foldable, tablet | - | - |
| 用例设计 | 断点展开 | phone(sm) | phone(sm) | | |
| | | foldable(sm, md, lg) | foldable(sm, md, lg) | 12 次 | 3 台 |
| | | tablet(md, lg) | tablet(md, lg) | | |
| | 断点合并 | sm, md, lg | sm, md, lg | 6 次 | - |
| 用例执行（场景1） | 设备探测 | Mate X5（sm, md）+ MatePad Pro（md, lg） | | | 2 台在线 |
| | 用例绑定 | sm, md → Mate X5；lg → MatePad | 同左 | | |
| | 访问组 | Mate X5 进 1 次 + MatePad 进 1 次 | 同组共享 | **2 次** | **2 台** |
| 用例执行（场景2） | 设备探测 | Pura90（sm）+ XT2（sm, md, lg） | | | 2 台在线 |
| | 用例绑定 | sm, md, lg → XT2 | 同左 | | |
| | 访问组 | XT2 进 1 次（原地切换断点） | 同组共享 | **1 次** | **1 台** |

最终保留 **2 个 Issue × 3 个断点 = 6 个独立 Adapt Cases**；实际页面访问可由 12 次降至 2 次或 1 次。

### 排序示例

沿用前面的断点覆盖示例：两个 Issue 的六个断点 Cases 绑定 XT2，组成页面 A 组。为展示排序，再增加页面 B、登录页、引导页三个组。

| 输入页面组 | 起始锚点 | 前置状态 |
|---|---|---|
| 页面 A 组 | home | 已登录 |
| 页面 B 组 | home | 已登录 |
| 登录页组 | login | 未登录 |
| 引导页组 | onboarding | 全新安装、未消费引导 |

| 对比项 | 场景一：home，已登录 | 场景二：login，未登录 |
|---|---|---|
| 第 1 组 | 页面 A 组 | 登录页组 |
| 第 2 组 | 页面 B 组 | 登录后执行页面 A 组 |
| 第 3 组 | 退出登录后执行登录页组 | 页面 B 组 |
| 第 4 组 | 重装后执行引导页组 | 重装后执行引导页组 |

示例前提：A、B 按 caseId 排为 A 在前；登录页组不完成登录；应用支持登录后启动落在 home、退出登录后启动落在 login。状态切换须有任务授权；无法建立前置条件时记录原因并调整计划。

## 开发与验证

```bash
python -m unittest discover -s tests -v
python assets/version_consistency_lint.py
```

版本：2.2.138。执行契约见 [SKILL.md](SKILL.md)，历史变更见 [CHANGELOG.md](CHANGELOG.md)。
