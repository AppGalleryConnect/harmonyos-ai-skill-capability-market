---
name: multi-form-test-pipeline
description: 一多修改项直接验证实验。读取工程 decisions.json 与 route-map.json，按受影响设备类型建立 cases，由当前 Agent 按页面组织导航、操作与证据采集，组包 ux-judge 判定作业并派发平台 subagent（多模）判定 Adapt 修改项，按需集中补充稳定定位 ID，不生成 Hypium 用例脚本。适用于一多适配代码完成后的验证，按历史 run 和 Case ID 复用定义的回归检查，以及新增设备的断点补测。
metadata:
  timing_plan: separate-health-v1
  health_mode: post-adapt-evidence-cases
  ux_judgment: external
  ux_judgment_default_ref: main
  hypium_execution: external
  hypium_default_ref: main
  version: 2.2.154
  scope: Issue 直接验证实验 / 环境准备 / Cases 与访问计划 / 直接操作采证及 UX 判定 / 报告
---

# 一多修改项直接验证（实验）

当前分支采用 issue-driven 流程。同一个 Agent 完成流程编排，除 UX 判定答题外不派发子 Agent——唯一例外是判定环节：当前 Agent 经 ux-judge 组包判定作业后，派发平台 subagent（多模）按作业清单看图答题（v2.2.148，判定模型 = 平台当前模型，无 config/外接 API）。与正式分支的脚本生成流程区分：本模式不生成测试规格文档、不生成或调试 Hypium 用例脚本；必要时集中补充控件定位 ID，不逐例强制重启应用；以页面访问组为单位重启并确认起始锚点。旧脚本保留供兼容与报告复用，不代表仍需执行旧流水线。

## 输入与依赖

- 被测工程源码（允许仅为稳定定位补 ID）、`.onemulti/decisions.json` 的 issues、`.onemulti/output/route-map.json` 的完整 launch 路由。
- 绑定输入 `test-input.json`（契约 `onemulti.test-input/v1`，测试侧定义）：`<run>/workflow-input/test-input.json` 由开发流程在绑定时刻写入，含 `issueIds`（权威测试范围）与 `decisions`/`routeMap` 两个相对工程根的文件地址。**在场且合法即生效**：范围锁死为 issueIds，issues 与路由改按文件内地址读取，不读根级；缺失或不正确（schema 错、issueIds 空或重复、地址解析失败、ID 在 decisions 中找不到）一律走根级现状路，行为不变。
- 可选测试范围 `issueIds`：调用方可指定一个或多个 decisions.json 中的真实 issue ID，例如 `{"issueIds":["B02-001","B03-002"]}`，也可用自然语言明确指定。未提供或空列表表示全部；提供后仅验证所选 issues，不扩展到其他 issues。先精确核对 ID、去重，未知 ID 报错并列出，不静默忽略或回退全量。test-input.json 生效时本参数只能对绑定范围收窄，超出报错。
- 任务指定且独占的设备。默认只验证 Adapt，不追加 Health；用户明确表示“需要 Health”“做健康检查”或“Adapt＋Health”时才追加，用户未指定视为不追加，平台指定仅 ADAPT 也按关闭处理。关闭时不填写 healthEvidence、不调用 Health 判定、不追加 UX-H 检测项，也不把未执行的 Health 计为跳过或失败。Health 不单独采证；开启时由脚本按去重后的证据集生成独立 Health case，不增加导航、滚动、键盘或弹窗操作；没有满足契约的证据就不加入对应 Health 项。本分支不支持仅 Health 请求，收到时在执行前明确报告范围不支持，不能改为跑 Adapt。
- 当前任务安装的 `ux-judge` 与 `python-hypium`。加载各自 SKILL.md，记录选定版本实际 commit；不依赖全局安装，不在运行中更新，不猜旧版接口。
- 设备探测复用本 Skill 的 `assets/hypium/device_gate.py`，设备资料沿用 `references/device-registry.json` 与 `references/device-matrix.md`；`python-hypium` 提供直接操作能力，`ux-judge` 负责 Adapt 判定。不依赖 test-runner。

## 运行模式

- **Issue 验证**：输入工程与 decisions、route-map，可指定 issueIds，执行下述完整流程。
- **Case 回归**：输入 `mode=regression`、历史 `sourceRun` 和非空 `caseIds`，先读 [Case 回归协议](references/regression.md)，由 `regression_run.py` 校验并创建新 run；沿用原 Case 的 device_sn，不自动换设备。跳过重新设计、断点展开和 Issue 范围生成，直接复用脚本重新生成的执行计划，进入现有按组采证、判定与复核、Health 及报告阶段。仅允许读取调用方指定的来源 run，不自动搜索其他任务。不得复制历史结果或回执来冒充本次执行，也不再先运行 new_run.py 创建第二个 run。

- **新增设备补测**：输入 `mode=new_device`、完整设计来源 `sourceRun`、本次授权的 `deviceSns`，可选累计覆盖的 `historyRuns`。先读 [新增设备补测协议](references/new-device.md)，调用 `new_device_run.py` 完成设备探测、历史完成覆盖校验、差集、分配和实例生成。跳过重新设计，复用新计划进入执行；不手写历史已覆盖断点，不扫描未指定历史。`no_new_targets` 时不运行采证或模型，不为了补测生成额外目标。

## 测试职责边界（零源码修复，v2.2.153）

本 skill 只做测试，不修复被测工程。**run 创建到报告终结期间，不修改被测工程业务源码**——包括以调用方、Workflow 第四步修复循环或任何其他身份执行的修改；执行 Agent 同时担任开发角色时，两职责以 run 边界切分，run 未终结不得切换执行修复。发现 confirmed fail 后的唯一动作：按现有流程完成本次 run（失败项轻量复核、Health、审计、报告产出），将失败结果交还调用方，由调用方修复后以新 run 复验（regression 模式或 issueIds 收窄调用）。修复的正确路径是跨 run 的，不是 run 内的：run 内修复会使同一 run 混装多个代码版本的证据，Health 与报告口径随之失真，只能整轮补采返工（run-20261028-215315 实证：UI-003-LG confirmed fail 后 run 内改 ImageFit.Cover→Contain 续跑，旧证据污染 Health 判出 4 项 fail，被迫第 3 轮补采 7 例重采重判 + Health 删除重建 + 批次结论回退；正确路径工作量约为实际返工的 1/4）。

唯一允许的源码变更是控件定位 `.id()` 补齐（见「定位准备」，保存源码差异与安装回执）。

## 流程

完整执行规则见 [Issue 直接验证协议](references/issue-driven-workflow.md)，开始前读取。只按当前入口及该协议执行；不自动加载旧 stage1/2/3 文档、脚本模板和批量锚点验收规则。

### 1. 环境准备

必须先运行 `python <skill>/assets/hypium/new_run.py --project-root <被测工程绝对路径>`，用其 stdout 返回的绝对路径作为本次唯一 run 根。产物固定写入 **被测工程根 `.onemulti/output/run-<时间戳>/`**。后续所有 `--run-dir`、cases、设备资料、索引、计划及报告都使用该路径；不得手工创建工程根 `output/run-*`，不得写入 Skill 安装目录或其他任务目录。建 run 无配置依赖（v2.2.148：判定模型 = 平台当前模型，subagent 模式，无 config、无 API key——密钥不得输出或保存到报告）。

根据当前上下文和实际环境按需补齐准备，不固定从头执行：已理解的源码不重复阅读；当前源码已有成功构建且之后未变更时复用产物；对应版本已部署到指定设备时不重复安装；应用已处于可用状态时不为完成准备而重新启动。已有信息不足、失效或源码变化时才补查、构建或部署，不凭文件存在就认定版本一致。仅必要确认依赖、授权设备和目标应用的实际状态；源码按需读取构建及启动信息，issue、页面路由和验证逻辑留到用例生成阶段。需要构建时使用任务要求的工具，不启动守护进程；模拟器不索取真机签名。

沿用 `00-environment-prep.json`，简要记录本次执行的操作及结果、复用内容与依据、当前页面证据；不把复用写成本次重新执行，不为复用编造命令或返回码，只有实际条件满足才写 passed。环境准备统计只计算本次实际耗时，不计入此前开发、构建或部署时间。观察实际登录和引导状态，不擅自清数据、退出登录或消费被测引导。环境失败终止，不作为 UX 缺陷。

### 2. 建立 Cases 与页面访问计划

先运行 `python <skill>/assets/hypium/device_capabilities.py --sn <授权SN...> --output <run>/coverage-devices.json`，直接使用脚本输出的设备 states，不由 Agent 手写、删减或推导设备断点能力；未知型号先补设备表。控制时将输出的 deviceRegistryPath 传给 python-hypium 的 device_registry_path，避免新 SN 缺少三折 full 配置。设备表能力与本次切换结果分别记录，切换失败不能改写支持的断点。手动按设备形态分配可追加 --forms phone foldable tablet，读取输出 allocation；该模式不能替代 issue 的明确设备/方向硬约束，完整规则见断点覆盖协议。

先用 `verification_plan.py --decisions <工程>/.onemulti/decisions.json --output <run>/coverage-requirements.json` 按 verification[].form 确定性展开，指定范围时传 --issue-ids。脚本自动探测 `<run>/workflow-input/test-input.json`：在场且合法时以绑定 issueIds 为范围上限、按其地址读取 decisions（同时传的 --decisions 被忽略并在 stderr 提示）；缺失或不正确时按本命令的根级输入展开。未指定 breakpoint/breakpoints 必须展开 form 对应全部断点；指定了则只测指定断点。禁止因当前设备状态或 AI 判断只生成其中一个断点；缺能力的目标也保留为 unavailable。检查点、路由和显式方向/折叠约束必须保留，不由 targetForms 覆盖有效 verification.form。条目内 status/reason 是开发侧结果跟踪字段，展开时忽略。旧字段 verificationPlan 已退役（v2.2.152）：在场即报错，由开发侧以 verification 重发。verification 缺失、null 或空数组时按 issue.targetForms 回退，检查内容取问题描述、修复目标及预期，显式断点/状态约束仍保留；非空但格式错误不得回退；两者都无有效测试范围或无检查依据时报错。

先确定本次 issueIds 范围，再仅对范围内 issues 按 [Adapt 断点覆盖](references/issue-breakpoint-coverage.md) 使用上述脚本生成的验证目标，源码用于理解操作和检查内容，不缩减断点范围；运行 issue_coverage.py 生成 coverage-plan.json，再由 Agent 完成所有 Adapt `cases/<caseId>/case.json`。Agent 写入的检测范围以 issue 声明的修改内容为上限：检查点、expected、prompt 只覆盖 issue 声明的修改对象（含 verification.check 的验证意图）及其可观测判据，不得为 issue 未声明修改的元素、区域或行为新增检测项或兜底判据；范围外的页面异常由 Health 通道整页巡查覆盖，不在 ADAPT 用例判定。细则见 [checkpoint 判定规则总则](references/checkpoint-rules.md) 检测范围上限节。普通布局问题按同 issue 的等价断点去重，优先集中到同一台授权设备，不按 targetForms 机械扇出。明确设备/方向/形态及前后过程要求完整保留，不因断点相同而替代。一个普通 case 是 issue＋断点＋必要状态约束的独立执行/判定单元，绑定实际设备；sm/md/lg 分别生成 case，各有自己的目录、证据、result.json 和生命周期。每例通常只含一个 verifyStates，关联 coverageTargetIds；仅不可分割的前后对比序列可在同一 case 留多个状态。保留 sourceTargetForms，form 表示实际执行设备类型。同一 issue 确需多个实际设备时生成独立 caseId，保留同一 issueId。不增加一份独立逻辑用例设计，`02-test-cases.json` 仅作为这些 case 的兼容索引。无匹配授权设备的目标保留显式 unavailable 记录，不伪造 SN、不静默丢弃。

Agent 根据源码和 route-map（test-input.json 生效时用其 routeMap 地址指向的文件，否则用工程根 `.onemulti/output/route-map.json`）确认目标页面源码路径、必要内容状态、起始锚点及登录/数据条件，写入 case；不要按源码组件名拆组，也不要把不同页面拼成一个 pageIdentity。多页面检查必须在 case 中明确有序步骤，禁止作为普通单页共享组。执行实例契约和命令见 [Cases 与脚本分组](references/issue-case-grouping.md)，生成前必须读取。

所有 case 完整后，调用 `assets/hypium/issue_execution_plan.py --run-dir <run> --devices <本任务授权设备状态清单>`，由同一脚本校验、分组，同时生成 02-test-cases.json 和 execution-plan.json。Agent 不手写或手动维护索引。Agent 不手写分组、不修改计划中的 case 条件；校验失败先修正 case 再生成。需要导航前设置形态、不同前置状态或不能共享访问的 case 独立成组；状态顺序保留。脚本只生成索引与计划，不导航、不登录、不恢复设备、不替代实际采证。

AI 只生成与 issue 关联的 Adapt cases；采证后由脚本生成独立 Health cases，不关联原 issue。

### 定位准备（Cases 生成后，计入执行阶段）

汇总本次 route-map 导航入口、目标页确认锚点及 case 内操作控件，优先复用现有唯一稳定 ID、文本或语义。仅对无法稳定定位的必要控件集中补语义 ID，不批量给所有控件加 ID，不修改业务行为或修复被测缺陷。源码确有修改才额外构建、覆盖安装一次，在实际布局树确认新 ID 唯一、可见并可操作。保存定位清单、源码差异及安装回执；详见协议“定位准备与回归沉淀”。执行中新发现的同类缺失合并处理，禁止逐例无依据重建。无法暴露 ID 时保留基于当前画面的坐标兜底及回归风险。

### 3. Adapt 直接操作、采证与判定

每个页面访问组开始时先恢复起始锚点，再按路由进入目标页并通过实时布局/截图确认身份。home/login 通过停止并重新启动应用恢复；onboarding 通过卸载本应用、重新安装本次构建包并启动恢复，不能用普通重启代替。卸载清除登录及应用数据，按协议先完成当前状态可执行的非重装批次。每次恢复都实际验证锚点与登录条件，不能只凭操作成功认定到达。组内连续执行，不逐 case 重启；换组再次从锚点出发，不设计组间 Back 恢复路径。根据路由和 issue 要求直接操作，不编写每例执行脚本；源码仅允许受控的定位 ID 增强，不修复被测 UX 缺陷。

Health 默认关闭，用户明确要求时才开启。开启时采证前读取任务内 UX Judge 的 evidenceRequirements，按真实场景在原始 Adapt case 的 healthEvidence 中标注角色；不按文件名猜、不为 Health 增加设备操作。生成执行计划后定义冻结，实际 capture_id 必须符合计划。全部 Adapt（包括失败轻量复核及明确 skip/blocked）闭环后，按 [末尾 Health 批处理](references/supplementary-health.md) 一次生成、去重独立 Health cases（v2.2.148：生成止于 prepared，Health 判定同走 subagent 编排，由当前 Agent 按待判定清单逐例进行）；禁止逐组生成或判定 Health。未开启（默认）或明确关闭时记录 disabled 阶段。Health 不关联原 issue，也不影响 Adapt 结果或召回。Health 项挂载受断点豁免约束（v2.2.144）：UX-H-01 仅在 sm 档（vp<600）挂载检测，采证档位为 md/lg/xl 的用例不挂载该项并在 excluded 记「断点豁免」留痕（不判定、报告自然无此项）；档位无法判定或采证混合含 sm 时保守保留。

按计划 executionUnits 执行内部共享采证：只有完整操作、状态与采集计划完全一致的 Cases 才共享一次采证。完成 primaryCaseId 采证后调用 `shared_execution.py --run-dir <run> --unit <单元ID>` 分发证据，再逐原始 Case 独立判定。不能合并对外 Case、Issue 或结果。不同断点不会合并成同一单元；缺结构化计划则保守独立执行。

ADAPT 使用自定义 detectionItems，判据来自 issue 的验证要求；读取 ux-judge 的当前证据契约，再安排 capture_id 和实际采集点。同一时刻公共证据可复用，不能把同图冒充两个操作时刻。

导航优先使用 route-map。路径缺失、过期或首次落点不符时，先停止界面试探，实际读取目标页面、入口事件、路由调用及相关前置条件的源码，在组级记录中留下文件与符号/行号、失败假设、下一步操作及预期落点，然后才用当前布局/截图验证。仅搜索文件名或反复 dump 布局不算源码核查；源码缺失或检索未找到时明确记录缺口，再有限黑盒探索。每个页面组累计最多 5 分钟或 15 次界面操作，源码核查时间计入预算，恢复最多两次。找到后确认目标身份，将实际路径与证据保存到本 run 的 discovered-routes.json，供兼容组复用，不修改原始 route-map。仍不可达则为关联 cases 记录无法验证并继续其他独立组，不猜测成功。完整边界见执行协议“路由优先，有限探索兜底”。


调用 ux-judge 前核对 case 必要的数据条件。已确认数据不足而无法验证时，不重复搜索/刷新/重启、不调用模型，保存所需条件、实际数量及截图/布局证据，按协议记录执行侧 skip，继续其他独立检查；不能把内容隐藏、加载中或导航错误当作数据不足。原因不确定时保留证据进入判定，不擅自跳过。详细规则见协议“测试数据不足时跳过判定”。

当前页面组中具备验证条件的 cases 完成采证并逐例通过 ux-judge 的零模型输入校验后，逐例进入 subagent 判定（判定模型 = 平台当前模型；本 run 首个判定作业前须先通过多模探针，见下节）。每例按固定编排：

1. `python <一多skill>/assets/hypium/ux_result_import.py --case-dir <case目录> --mark-judging`——由同一入口校验采证回执、确认无本轮已判结果并标记判定中；
2. `python <ux-judge>/assets/hypium/llm_judge.py --case-dir <同一case目录> --emit-jobs`——零模型组包判定作业 `judgment-jobs.json`（prompt、图片引用、压缩布局树、回答契约；确定性 skip/断点续判/证据受阻均在此步机械处理）；
3. 当前 Agent 派发平台 subagent（多模）：按清单读取 system_prompt 与逐项 prompt，查看 `images` 引用的截图（相对 case 目录解析），结合 `layout_tree_text`，按 `answer_contract` 逐项作答并写回 `<case目录>/subagent-answers.json`。subagent 只做读图答题，不读清单外文件、不臆造证据；
4. `python <ux-judge>/assets/hypium/llm_judge.py --case-dir <同一case目录> --ingest-answers`——零模型校验（作业覆盖、身份、verdict、审计链）并落盘 `judgments/` 与 `result.json`（method="subagent"，tokens=0）；
5. `python <一多skill>/assets/hypium/ux_result_import.py --case-dir <同一case目录> --result <case目录>/result.json`——接入公开产物并同步生命周期终态。

emit 报告零作业项（全部确定性预判或断点续判）或证据环境受阻（env_block）时，`result.json` 已在 emit 步直接落盘，跳过第 3、4 步直接接入。只选当前组已采证的待判定 case，不把其他页面组拖到最后一起判；数据不足或导航失败的 case 记录执行侧终态，不送判定。subagent 判定逐 case 串行进行，不并行派发；ingest 打印的 needs_rejudge 项按 ux-judge 公开参数 `--items <id> --rejudge` 重发作业并重走第 3、4 步。判定后当前 Agent 完成失败项轻量复核，再领取下一组。不能把没执行当作通过。所选 ux-judge 必须支持 `--emit-jobs`/`--ingest-answers` 接口（2.2.4+）；不支持时明确报告版本不匹配，不自行组装 prompt、不猜测内部脚本。

### 多模探针（每 run 一次，首个判定作业前）

判定依赖 subagent 的图像理解。本 run 首个 case 判定前，当前 Agent 派发平台 subagent 读取 `<一多skill>/assets/verification/model-probe.png` 并描述可见内容、结构与颜色；按 `assets/verification/probe-ground-truth.json` 的要素表核对描述——required 元素全部命中 = 多模确认。探针指令必须要求 subagent **直接凭视觉描述、禁止使用任何工具读图或做像素/OCR 分析**；描述出现 RGB 数值、像素坐标等程序化分析痕迹，或 subagent 自述图像未在其感知中渲染，一律视为探针失败（带工具的文本模型可用像素分析骗过关键词，但真实判定看不了截图）。探针结果落 `<run>/model-probe.json`（schema `onemulti.model-probe/v1`：attempts 数组记录每次尝试的时间、结论、描述摘要；通过的 attempt 记录确认时间）。失败处置（用户裁决 2026-10-27；通知形式裁决 2026-10-28）：探针未通过时，当前 Agent 以**自然语言消息**提醒用户——写明第 N/5 次未通过、失败依据（required 要素缺失清单或 subagent 自述无法看图的摘要）、一句指引「请在平台将模型切换为多模模型」与后续「切换完成后回复继续，我将重新探针」，随后**结束回合等待回复**；**不得使用 question 卡片、选项卡或任何交互卡片征询**——探针失败不是决策点，唯一正确动作是切换模型，卡片会暗示存在可选项。用户回复后重新探针，循环直到多模确认放行；最多 5 次切换，第 5 次切换后仍非多模 → 直接退出停止任务，在 model-probe.json 记 `model_probe_failed_after_5_switches`，不得标记未验证继续、不得改用文本判定。run 中途平台模型被切换（新 case 判定出现明显异状）时重跑探针确认后再继续；重探未通过走同一自然语言提醒。

### UX fail 后轻量复核

每个正常返回的 fail，必须由当前 Agent 按 [失败复核规范](references/failure-review.md) 轻量复核，Adapt 与 Health 共用，不另起审核 Agent。规范涵盖滚动裁切、误报修正为 pass、数据不足及原始结果保留；完成结果写回和生命周期同步后再继续。

### 页面组完成门禁

执行前调用 `issue_execution_plan.py --run-dir <run> --next-group` 领取当前组；每组结束再次调用。只执行返回的 group，不自行遍历计划中的后续组，不编写跨组批量采证脚本。已有证据但缺判定时优先调用 ux-judge/接入器补齐结果，不重启重采冒充进展。需要进入指定组时，先调用 `--check-group <组ID>`；前序组未闭环会退出码 2 拒绝，不能忽略错误继续设备操作。此门禁校验命令返回的安排；它不能拦截绕过入口直接发起的设备操作。

每组必须闭环后再进入下一组：完成该组 Adapt 采证 → 组内批量并发判定并逐 case 接入，或记录明确 skip/受阻 → 核对组内每例终态及证据。不得连续采集多个独立组后把全部判定拖到最后。采证进度只写 execution-receipt.json，result.json 只保存最终判定或明确执行失败/跳过；不能用仅含 execution_status=executed 的进度冒充最终结果。判定失败按已有预算记录受阻，不无限重试；保留未判定项，不能声称该组全部验证成功。详见协议“组内闭环与中间状态”。

### 4. Health 检查（独立阶段）

全部 Adapt 完成后立即调用 Health 批处理——Health 开启时：`python <一多skill>/assets/hypium/health_batch.py --run-dir <run> --prompts <ux-judge>/assets/hypium/ux_judge_prompts.json`；默认关闭（或用户明确关闭）时：`python <一多skill>/assets/hypium/health_batch.py --run-dir <run> --disabled`，仅记录阶段与完成边界，不生成 Health cases、不计跳过或失败。开启路径：脚本先提交 Adapt 阶段完成边界，再生成、去重独立 Health cases，止于 prepared 并给出待判定清单（pending_judgment）。当前 Agent 对清单逐例走与 Adapt 相同的 subagent 判定编排（--mark-judging → --emit-jobs → subagent 答题 → --ingest-answers → --result 接入）；Health 失败由当前 Agent 轻量复核。全部判定与复核完成后 `health_batch.py --run-dir <run> --complete` 收口校验；脚本校验通过并收到平台确认才结束本阶段，不把复核与补判算到报告阶段。

### 5. 核对与报告

Health 阶段完成或明确跳过后，运行 `execution_audit.py --run-dir <run> --require-complete --require-health`，再生成报告。

按执行计划核对每个 case 的独立终态、issue 关联和真实证据。复用：

```sh
python <skill>/assets/hypium/llm_judge.py --run-dir <run> --refresh-only
python <skill>/assets/hypium/report_builder.py --run-dir <run>
```

生成 `03-ux-health-report.json`、`04-ux-report.html` 和 `execution-result-summary.md`，明确无法验证或未判定的项目。不运行要求 hypium_script.py 或 CASE_DONE 的旧审计器。

有平台阶段统计协议时，采用 environment_preparation、case_generation、case_execution、health_checks、report_generation，分别在实际产物完成后提交；case_generation 在本模式仅表示轻量 cases 与计划。case_execution 仅包含 Adapt；全部 Adapt 闭环后立即调用 health_batch.py，由其自动提交 case_execution 完成事件——Health 开启时随后开始 Health（生成、判定、失败复核及补判全部属于 health_checks，调用 --complete 校验通过后脚本自动提交 health_checks 完成事件）；默认关闭或用户明确关闭时调用 --disabled 自动记录跳过。收到平台成功确认后才能开始报告。不要提前或额外手动提交这两个边界。其他阶段使用任务提供的上报命令，不手改统计文件或数据库。平台外层真实问题对比与评分不属于 Skill 的 UX 判定。

## 保留的产物契约

```text
<被测工程>/.onemulti/output/run-<时间戳>/
  00-environment-prep.json
  02-test-cases.json
  execution-plan.json
  model-probe.json
  devices/
  cases/<case_id>/
    case.json
    captures.json
    screenshots/
    layout_trees/
    judgment-jobs.json
    subagent-answers.json
    judgments/
    result.json
    ux-judge-result.json
  run-state.json
  03-ux-health-report.json
  04-ux-report.html
  execution-result-summary.md
```

文件字段及结果接入遵循 [Issue 直接验证协议](references/issue-driven-workflow.md)。没有 Hypium 脚本并不表示用例未执行，真实操作日志、截图/布局树和判定输出才是本模式的执行证据。

ADAPT 的 `result.json` 含契约四态 `contract:{status,reason}`（passed/failed/not_verified/not_applicable，`assets/hypium/contract_status.py` 机械推导，不改写 verdict）与按 `stateMap` 分形态的 `state_results`（形态来自转换期声明，不进判定 prompt）；整轮状态 `run-state.json` 由 new_run 置 running → 逐例判定心跳推进 updated_at → report_builder 收尾置 completed，interrupted 由 Workflow 按超时推断——开发流水线按 `issueId+form+checkId` 关联（v2.2.112）。

*本文档版本 2.2.154。历史演进见 CHANGELOG.md。*


### 生命周期自动维护

不要额外向 Agent 索取状态汇报。生成计划初始化 `execution-receipt.json.lifecycle`；现有执行回执采证完成后为待判定。判定生命周期由同一入口管理：`ux_result_import.py --case-dir <case目录> --mark-judging` 在组包前写判定中并校验采证回执；判定本体由当前 Agent 按三步编排执行（ux-judge `--emit-jobs` → 平台 subagent 答题 → `--ingest-answers`，具体参数遵循所选 ux-judge 的公开接口）；完成后 `ux_result_import.py --case-dir <case目录> --result <case目录>/result.json` 由同一入口接入结果、同步终态及标记异常。未通过在轻量复核期间保持判定中，复核写回后现有领取下一组命令按最终结论同步为通过、未通过或受阻/跳过。缺数据等为阻塞，不适用为跳过；只有可靠的执行入口才自动写执行中，不要求 AI 为此增加调用。
