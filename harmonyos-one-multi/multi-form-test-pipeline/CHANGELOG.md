# 变更记录

## v2.2.154（2026-10-29）——Health 默认关闭：流水线默认只跑 Adapt，用户明确要求时才开启（方案 A 彻底关）

> 用户裁决（2026-10-29）：执行测试流水线时默认只跑 Adapt、不跑 UX-Health，除非用户强烈要求。同日早前「UX-Health 全量删除」方案在 main-forDev 执行中途放弃并整体回退（git reset --hard，未产生任何提交）；机制全保留，仅翻转指令层默认值。方案 A 语义（彻底关）：关闭时不标注 healthEvidence，事后补开需整轮重采证，不做懒关闭。

**变更**（纯指令层，零代码、零测试改动）：
- **SKILL.md**（4 处条款 + 版本 2.2.153 → 2.2.154，frontmatter + footer）：
  - 输入依赖总则：默认只验证 Adapt、不追加 Health；用户明确表示「需要 Health」「做健康检查」「Adapt＋Health」时才追加，未指定视为不追加；
  - Health 前置段：「默认开启」→「默认关闭，用户明确要求时才开启；开启时采证前读取 evidenceRequirements 标注 healthEvidence」；disabled 记录条件扩为「未开启（默认）或明确关闭」；
  - 批处理调用拆两条命令：开启时 health_batch.py --run-dir <run> --prompts ...；默认（或明确关闭）时 health_batch.py --run-dir <run> --disabled（仅记录阶段与完成边界，不生成 Health cases、不计跳过或失败）；
  - 阶段统计：case_execution 边界仍由 health_batch 提交；health_checks 完成事件仅开启路径出现，关闭路径由 --disabled 记录跳过
- **README.md**：概览句默认值翻转（默认只做 Adapt 验证）
- **references/supplementary-health.md**：默认值翻转、标注步骤条件化（开启时）、--disabled 触发条件扩为「未开启（默认）或用户明确关闭」
- **references/regression.md**：回归表第 5 行——Health 随主流程开关（默认关闭）
- **references/issue-driven-workflow.md**：默认值翻转（默认不追加；明确要求时按附加 Health 协议；开启时闭环后批处理，未开启时 --disabled 记录）

**设计边界**：health_batch/health_cases/supplementary_health、批处理两段式编排（v2.2.148）、平台五阶段协议与 --disabled 跳过记录全部保留；execution_audit --require-health 在关闭路径下因 health-phase status=completed 照常通过；frontmatter timing_plan/health_mode 键描述机制能力，保留。开启路径行为与 v2.2.153 完全一致（纯默认值翻转，无逻辑变更）。

**验证**：全量 python -X utf8 -m unittest discover -s tests：Ran 234 tests, OK (skipped=2)，零改动基线不变；version_consistency_lint 三处对账 v2.2.154；默认关指令链自检（无 healthEvidence、--disabled 收口、--require-health 通过）与开启链（v2.2.153 原流程）措辞核对。

## v2.2.153（2026-10-28）——测试职责边界：run 生命周期内零源码修复（run-20261028-215315 实证回灌）

> 实证（run-20261028-215315，CaseAdaptiveLayoutStretch/base，one-multi-20261028-001 / B01）：ADAPT 判定 UI-003-LG fail（banner 固定高容器 Cover 裁切），复核确认真实问题后，执行 Agent 以 Workflow 第四步身份在测试会话内将 ImageFit.Cover 改为 Contain、构建安装并继续本 run 复验。穿透路径：既有「不修复被测 UX 缺陷」类条款均为场景化弱条款（SKILL.md 定位准备节/采证执行节、failure-review 复核场景各一句），不覆盖「判定 confirmed fail 之后」的时序且无身份裁决，Agent 以「fix within the 4th-step fix loop」自我授权。后果：单 run 混装两个代码版本的证据（第 1 轮 Cover / 第 2 轮 Contain），Health 基于旧版本证据判出 4 项 fail，被迫第 3 轮补采（7 例重采 + 7 例重判 + Health 删除重建 + 批次结论回退）才对齐。正确路径：本 run 以 UI-003-LG fail 终结出报告，修复后由调用方以 issueIds=["B01-UI-003"] 发起新 run 复验，仅产出修改部分结果，工作量约为实际返工的 1/4。用户裁决（2026-10-28）：只做测试流程，禁止测试流程中发现问题自己修复，以本例为典型案例写入条款。

**变更**：
- **SKILL.md**：新增「测试职责边界（零源码修复）」节（运行模式与流程之间）——主句：run 创建到报告终结期间不修改被测工程业务源码，含以调用方/Workflow 第四步身份执行的修改（身份裁决：两职责以 run 边界切分）；confirmed fail 的唯一动作 = 完成 run + 交还调用方 + 新 run 复验；`.id()` 补齐为唯一例外；附本 run 实证简版。版本 2.2.152 → 2.2.153（frontmatter + footer）
- **references/failure-review.md**：「确认条件正确、问题真实」条款补零修复出口——confirmed_fail 的处置到复核记录落盘为止，不得修复缺陷或改源码，引用 SKILL.md 边界节
- **references/issue-driven-workflow.md**：按需环境准备节末尾补执行期禁令一句（引用 SKILL.md 边界节）

**设计边界**：指令层约束（用户裁决的最小方案），无代码改动。机械闸（run 源码指纹校验：new_run 绑定业务源码指纹，next-group/mark-judging/health_batch/execution_audit/report_builder 五入口校验，不一致硬报错）**不随本版实施，记观察项**——若条款在场仍发生同类穿透，即为上闸实证依据（沿本仓「挂账观察、等实例再动」惯例）。workflow 侧（harmonyos-workflow-multi）不动：调用边界的双侧互锁留待后续裁决；单侧以身份裁决句对冲第四步修复语义。

**验证**：全量 `python -m unittest discover -s tests`（如有版本钉断言随版本同步）；version_consistency_lint 对账 v2.2.153；主句唯一在场核对（「测试职责边界」节标题在 SKILL.md 唯一、failure-review 增句唯一）。

## v2.2.152（2026-10-28）——适配开发侧 decisions 字段合并：verificationPlan+verificationResults → verification（方案 B，旧字段退役）

> 开发流程最新 decisions 实证（`decisions (1).json`，2026-10-28）：`issues[].verificationPlan`（检查定义数组）与 `issues[].verificationResults[]`（结果跟踪数组）合并为单数组 `issues[].verification`——每条目在原定义字段（form/check/checkId/routeId/orientation/foldState）基础上并入 `status`/`reason` 状态对（首测初始态 not_verified/「尚未执行」），按 checkId 对齐；`pipelineTest` 运行记录字段同时消失（workflow 侧产物，测试仓零引用）。用户裁决（2026-10-28，方案 B）：后续开发产物不再携带 verificationPlan，测试侧**只认新字段、不做兼容读取**；旧字段在场即报错并给出迁移指引（条目结构兼容，数组整体改名即迁）。

**变更**：
- **assets/hypium/verification_plan.py**：expand() 读取字段 `verificationPlan` → `verification`；新增陈旧字段硬检查——issue 含 `verificationPlan` 即 raise（含迁移指引文案），即使 `verification` 同场也不择优（在场即陈旧格式信号）；`status`/`reason` 不进入 targets（沿用既有白名单复制，天然免疫，新增测试断言钉死）；溯源串 `issues[i].verification[j]`；输出键 `verificationPlans`→`verifications`（原始条目快照，供 AI 编写执行操作与提示词）、`verificationPlanSource`→`verificationSource`（值 'verification'/'targetForms'）；循环内 4 条校验错误文案同步；docstring 记录字段迁移事实与方案 B 裁决
- **SKILL.md**：L51 展开规则全面同步（verification[].form 展开、status/reason 忽略句、旧字段退役条款、targetForms 回退句）；L53「verification.check 的验证意图」；版本 2.2.152
- **references/issue-breakpoint-coverage.md**：字段引用全面更新（L7/L15/L19/L22-25/L38-40 示例）+ 新增退役与状态对规则条目（L16）；**checkpoint-rules.md**：verification.check 第二来源机制等 11 行更新（保留 L227——该处指 stage1 test-spec 自有字段，非 decisions 字段）；**issue-driven-workflow.md / issue-case-grouping.md**：verification[].form 引用同步；**device_capabilities.py** docstring 同步
- **tests**：test_verification_plan（fixture 全量迁移 + 新增 `test_status_and_reason_do_not_leak_into_targets`、`test_stale_verification_plan_field_is_rejected` 两用例）、test_test_input_gate / test_issue_coverage / test_new_device_run（fixture 字段同步）

**设计边界**：旧流工具（spec_device_confirm / checkpoint_source_lint 读 stage1 test-spec 自有的 verificationPlan）与旧 stage1/2 文档、test-spec-template 不动——读的是不同产物；test_input.py 零字段依赖（只认 issueIds + decisions/routeMap 地址）无需改；回归模式跳过展开沿用历史 case 结构，不受影响；**条目级过滤不做**——复验轮 status=passed 条目仍全量展开（范围控制在 issueIds 级，与平台「对话式告知范围」模型一致，避免测试侧自造第二套范围语义）。

**验证**：全量单测 234 OK（基线 232 + 新增 2，skip 2 不变）；版本 lint 三处一致；新产物实测——`decisions (1).json` 12 issues/31 条目按 form 展开（含 checkId 溯源与 status/reason 隔离断言）；旧产物行为验证——shopTest decisions（verificationPlan 格式）→ 陈旧字段报错，方案 B 预期行为。

## v2.2.151（2026-10-28）——多模探针失败通知改自然语言：禁交互卡片，结束回合等用户切换后回复

> 用户平台实测反馈（2026-10-28）：探针失败时 Agent 弹 question 卡片征询，形式不当。根因是 v2.2.148 探针规范只写「等待平台模型切换后重探」未规定通知形式，Agent 自行选择了交互卡片。本版补齐通知形式规范（用户裁决 2026-10-28）：探针失败不是决策点——唯一正确动作是切换模型，自然语言陈述 + 等待回复是诚实交互；卡片暗示存在可选项。

**变更**：
- **SKILL.md**：探针失败处置句改写——未通过时以**自然语言消息**提醒（第 N/5 次、失败依据、切换指引「请在平台将模型切换为多模模型」、后续「切换完成后回复继续」），随后**结束回合等待回复**；**明确禁止 question 卡片、选项卡或任何交互卡片征询**；用户回复后才重探，不自主循环重探（模型不会自行切换，盲重探浪费次数预算）。不变项：5 次预算与 `model_probe_failed_after_5_switches` 终态、防伪条款（程序化分析痕迹/自述无法看图判失败）、`model-probe.json` 落盘、探针先于本 run 全部判定派发、run 中途模型切换重探（重探未通过走同一自然语言提醒）
- 代码零改动（探针为 Agent 编排行为，无脚本参与；全量测试基线复核）

## v2.2.149（2026-10-28）——结构化测试输入（test-input.json）：run 级范围锁定、终检与 02 溯源（探测式，缺失/不正确零行为变化）

> 设计存 `D:\hypium\结构化测试输入方案.md`（测试侧单侧版；契约 consumer-driven，由测试侧定义并拥有，开发侧按契约在绑定时刻填值，两侧唯一接口是文件本身）。shopTest run-20261028-101254 实证：run 绑定 B01，测试读根级账本默认全量，生成 B02 的 5 个用例（约 25% 工作量孤儿化）。本版把测试范围从「调用 Agent 自觉传参」变为「文件在场即生效」的机械闸。

**变更**：
- **assets/hypium/test_input.py（新增）**：契约 `onemulti.test-input/v1` 的探测与校验——`schema_version` 认识、`issueIds` 非空不重复、`decisions`/`routeMap` 地址按工程根解析到真实文件、`issueIds` 都能在 decisions 文件中找到；任一不满足即「不正确」，返回原因供调用方走现状路
- **assets/hypium/verification_plan.py**：`--decisions` 改可选；main() 先探测 `<run>/workflow-input/test-input.json`（run 目录由 `--output` 推导）——在场且合法时范围锁死为绑定 issueIds、decisions 按其地址读取（同时传的 `--decisions` 被忽略并在 stderr 提示），`--issue-ids` 只能收窄、超出报错；缺失或不正确走根级现状路（stderr 给原因），两者皆无时明确报错；expand() 本体零改动
- **assets/hypium/issue_execution_plan.py**：终检（双保险）——manifest 合法时所有 `cases/*/case.json` 的 issueId ⊆ 绑定范围，越界硬报错并列出越界用例；`02-test-cases.json` 增 `testInput` 溯源（`{"source":"manifest","issueIds":[...]}` 或 `{"source":"decisions"}`）；build_plan 等其余逻辑零改动
- **SKILL.md / references/issue-driven-workflow.md**：输入契约（唯一权威定义在 SKILL.md）、命令模板探测说明、路由来源与范围收窄规则同步
- **tests/test_test_input_gate.py（新增，9 条）**：锁范围与 `--decisions` 忽略、收窄、超出报错、七类不正确各走现状路、缺失现状行为、无 `--decisions` 报错、终检拦截（含锁清理）、溯源两态

**兼容性**：探测式开关——文件不在场时所有路径行为与 v2.2.148 完全一致；standalone 工程无 manifest 不受影响；存量 run 无回改。发布顺序 pipeline → workflow（开发侧 begin 填值另行安排，零耦合）。

## v2.2.148（2026-10-28）——subagent 判定改造配套：config 闸退役、判定三步编排（mark-judging → emit → subagent 答题 → ingest → 接入）、多模探针（配套 ux-judge 2.2.4）

> 用户裁决 2026-10-27 六点（方案存 `D:\hypium\切换subagent方案.md`，判定引擎改造在 ux-judge 2.2.4 落地）：判定模型 = **平台当前模型**——三 skill 合入平台集成（D:\harmonyos-one-multi）后**平台没有 config 输入口**，config 直调体系（v2.2.145 闸 + v2.2.147 单一事实源）随之整体退役；判定编排改为当前 Agent 组包（ux-judge `--emit-jobs`）→ 派发平台 subagent（多模）看图答题 → `--ingest-answers` 校验落盘 → 接入器收生命周期，subagent 逐 case 串行；UX-Health 同走 subagent；探针失败等切换、最多 5 次、第 5 次仍非多模直接退出记 `model_probe_failed_after_5_switches`；探针图放本仓 `assets/verification/`。

**变更**：
- **assets/hypium/new_run.py**：配置自检闸整体退役——删 `--skip-check`、`skill_root`、建 run 后 `llm_judge --check-config` subprocess 调用与 rc=3 分支（v2.2.43 收编、v2.2.145 无条件化、v2.2.147 单一事实源三层沿革终止）；`import subprocess` 随之移除；new_run 回归纯目录初始化（零配置依赖）
- **assets/hypium/llm_judge.py（wrapper，296 → 194 行）**：config 三级解析链（load_model_config/resolve_config_path/_config_is_placeholder/validate_config_file/JUDGE_CONFIG_DEFAULT/SKILL_ROOT）与 `--check-config`/`--config` 模式删除；唯一保留模式 `--run-dir <run> --refresh-only`（零模型聚合刷新 03 报告）；collect_run_report 逐字保留
- **assets/hypium/ux_result_import.py**：`run_judge`/`run_group_judge` 删除（subprocess 派发、组内批量、`--cases`/`--judge-command` CLI 随之退役）；新增 `mark_judging(case_dir)`——emit 前标记判定中并校验（captures.json 在场、执行回执 executed/completed、无本轮已判 result、状态 ∈ {pending_judgment, judging, error} 允许重试）；CLI 收敛为 `--case-dir X (--result <文件> | --mark-judging)`；`import_result` 零改动（组闭环门禁不转移——仍在 `--next-group` 取组时校验）
- **assets/hypium/health_batch.py**：两段式重构——`run(root, prompts, complete, disabled)`；契约指纹 prompts-only（config 字节不再入指纹）；生成止于 `prepared` 并写 `pending_judgment` 待判定清单（result 缺席或未 completed）；phase 级 `judging` 状态与 `judgment_duration_ms` 墙钟计量退役（判定移出脚本）；`--config`/`--judge-command`/`--prepare-only` CLI 删除；`finish`（收口校验）/`disabled`/阶段边界提交语义不变
- **assets/hypium/health_cases.py**：`prepare` 删 `config` 参数——用例身份只含契约（prompts 指纹）+ 证据绑定；`model_config` 键位保留 None（兼容 config=None 时代已落盘 HEALTH-* 指纹比对）
- **assets/verification/（新增）**：`model-probe.png`（512×512：白背景 + 红圆/蓝方/绿三角上排 + 黑横线 + 黑字「PROBE 7319」）+ `probe-ground-truth.json`（schema `onemulti.model-probe/v1`：要素表 required 红圆/蓝方/绿三角/文字 7319、可选白背景；关键词命中规则；5 次切换硬停裁决；**防程序化伪装条款**——探针指令禁工具读图/像素/OCR 分析，RGB 数值/像素坐标/自述未渲染 = 探针失败）
- **SKILL.md**：frontmatter（description 判定表述 + version 2.2.148）；「不派发子 Agent」改「除 UX 判定答题外不派发子 Agent」；阶段 1 去 config 闸叙述（无配置依赖、密钥不入报告）；阶段 3 判定节重写为五步固定编排（mark-judging → emit-jobs → subagent 答题 → ingest-answers → --result 接入；零作业/env_block 直接入库；needs_rejudge 重发指引；ux-judge ≥2.2.4 接口要求）+ 新增「多模探针」节（每 run 一次、model-probe.json 产物、5 次硬停、防伪条款）；阶段 4 Health 两段式；产物契约增 `model-probe.json`/`judgment-jobs.json`/`subagent-answers.json`/`judgments/`；生命周期节改三步编排
- **references/ux-judge-integration.md**：subagent 判定例外（判定模型 = 平台当前模型）；接口要求改 `--emit-jobs`/`--ingest-answers`（2.2.4+）；产物说明增 `method: "subagent"`/tokens=0（平台真实用量不回流，报告不得把 0 当异常）；本地工具只留 refresh-only
- **references/stage3-test-exec.md**：判定段落改三步编排；`--check-config` 命令行删除
- **references/issue-case-grouping.md**：组内批量判定命令改逐例编排（组闭环门禁仍在 --next-group）；路径基准行去 `--skip-check`
- **references/issue-driven-workflow.md**：生命周期批量包装命令（--cases --judge-command）改五步命令序列；补采重判改 `--items <id> --rejudge`；tokens 口径注记；批量并发叙述与路径基准行清理
- **references/supplementary-health.md**：批处理命令去 config/judge-command；去重口径去模型身份；两段式 + Agent 逐例判定；health-phase 字段口径更新（判定用量 v2.2.148 固定 0）
- **references/regression.md + new-device.md + SKILL.md 环境准备节**：「模型配置」确认项随 config 退役删除（判定模型 = 平台当前模型，无配置可备；存量 run 内历史 config 文件仍不复制，事实陈述保留）
- **tests**：`test_new_run_config_gate.py` 重写（无 config rc=0 + stdout 路径协议 + run-state 初始化 + `--skip-check` rc=2 拒绝 + print-only）；`test_health_cases.py` 改造（两段式断言 prepared/pending_judgment、身份测试改 prompts-only + config 文件无关性、批量测试改 import_result 模拟 ingest 产物接入、SimpleNamespace/patch 残留清理）；`test_case_lifecycle.py` 的 run_judge 用例改 mark_judging 三用例（回执校验/重判拦截/全链 passed）；`test_group_judge.py` 删除（subprocess 批量派发标的退役）；`test_issue_execution_plan.py` 去 `--skip-check` 参数

**验证**：全量 `python -m unittest discover -s tests` **223 条全绿（skipped 2）**（基线 225：删 group_judge 3 条、run_judge 用例 2 条换 mark_judging 3 条，余等价迁移）；改动脚本 py_compile 全过；**探针冒烟实测（2026-10-28）**——subagent 通道如实暴露「图像未在其感知中渲染」（探针流程有效性得证），其 PIL 像素分析通道还原全部要素（图片构造正确性交叉确认），主会话视觉通道直读确认与要素表一致；防程序化伪装条款据此入契约。

**配套**：ux-judge 2.2.4（emit-jobs/ingest-answers 判定引擎 + config 体系退役 + `method: "subagent"`/tokens=0 契约）；本机 `<ux-judge>/config.yaml`（untracked，含真实密钥）随退役可删；workflow 侧 verification-pipeline.md 两句语义反转列合入协调项（不在本轮）。

## v2.2.147（2026-10-27）——config 单一事实源：判定配置唯读兄弟目录 ux-judge 根 config.yaml，pipeline 不再保存/复制 config（用户裁决）

> 用户裁决 2026-10-27 四点：①集成部署不会中途修改 ux-judge 根 config（无修改入口，续判混判窗口不存在）；②跨机重判跟目标机器的 config 走（想精确复现自会用相同 config）；③三 skill 部署在同一工作目录（兄弟目录直读，无跨仓路径问题）；④ux-judge 出厂模板三字段全占位桩。取代 v2.2.22/43 的「pipeline 根模板 + run 根自包含快照」模型；v2.2.145 记录的双模板口径混乱（只填 ux-judge example 的部署被拦）随之消灭。

**架构事实（grep 实证）**：判定 config 的唯一消费者是 ux-judge（三仓中唯一 HTTP 调用点）；python-hypium 零接触；pipeline wrapper 只校验不调用——config 是 ux-judge 的燃料，油箱加注口设在流程第一时刻（阶段 1 建 run）。

**变更**：
- **assets/hypium/llm_judge.py（wrapper）**：`resolve_config_path` 重写——显式 `--config` > 兄弟目录 ux-judge 根 config.yaml（`JUDGE_CONFIG_DEFAULT`，按 skill 根的兄弟目录解析）；退役模板级（skill 根 config.yaml）/run 根级/自动复制逻辑与 `_run_root_from_args`；报错指引改为部署契约（三 skill 同工作目录 + `cp config.example.yaml config.yaml` 填三项）
- **assets/hypium/new_run.py**：`create_run` 退役模板拷贝（回归 run 同步生效——regression_run 共用 create_run）；删 run 根 config WARN 检查（闸兜底）；docstring/注释更新
- **config.example.yaml**：**从仓删除**——pipeline 出厂零 config 文件
- **SKILL.md**：阶段 1 rc=3 处置改写（事实源 + 修复指引 + 布局契约）；「run 根不落 config，判定就近读 ux-judge 根」；版本 2.2.146 → 2.2.147
- **tests/test_new_run_config_gate.py**：场景重写——sandbox 摆兄弟 ux-judge 目录，四断言（缺失 rc=3 + 契约指引 / 三占位桩 rc=3 逐字段 / 合法 rc=0 且 run 根与 pipeline 根均无 config / --skip-check 逃生门不变）

**行为面**：新 run 根不再落 config.yaml（run 自包含的 config 快照语义退役）；存量 run 里已有的 config.yaml 不动，ux-judge 判定链按就近原则继续兼容读取（存量不回改）；本机运营缺口（pipeline 根缺 config.yaml 会被 v2.2.145 闸拦）自动消解——本机 ux-judge 根已填 config 直接命中。

**安全确认（git 直查）**：`<ux-judge>/config.yaml` untracked + gitignored（`.gitignore` L3）+ 无提交历史——真实密钥从未入库；改造后唯一要填的文件仍为 untracked，密钥不会误提交。

## v2.2.146（2026-10-27）——ADAPT 检测范围上限：用例检测范围以 issue 声明修改内容为界（指令层软约束）

> 用户裁决 2026-10-27（重启此前搁置的点对点约束议题，改走指令层路线）：在生成规则中加一句——「adapt 生成的用例检测范围，只检测 issue 中对应修改内容的范围，不检测范围外内容」。此前搁置的两条路线（最小 lint 包被否「拦截≠保证」/ 结构直传代价大）均不做；本方案为第三条路线：纯指令层软约束，无 lint、无结构改动、零代码逻辑变更，靠生成 Agent 遵守规则文本，行为验证靠后续真实 run（存量 run 不回改）。判定 LLM 看不到 issue（只拿检查点/prompt/expected + 截图），issue 锚定的范围句只能落在生成侧——三处文本落点覆盖生成链。

**变更**：
- **SKILL.md**：阶段 2 生成段加检测范围上限主句——检查点/expected/prompt 三通道点名（正对实证泄漏通道，不留换字段夹带空间）+ Health 分工表述 + 总则链接；版本 2.2.145 → 2.2.146
- **references/checkpoint-rules.md**：新增「检测范围上限（v2.8）」节——主句 + ADAPT-B01-UI-002-MD 实证回灌（issue 只声明手势条/状态栏，判定混入「卡片被页签栏遮挡」的兜底检查点/prompt 夹带通道）+ 三条边界口径（compliance=unknown 功能可用性降级 / 执行侧页面身份确认 / 范围外异常归 Health 通道，均不受限——防误伤）+ 与「checkpoint 与修改项的绑定」的向下溯源/向上封顶互锁表述；自检清单 +1 行；总则版本 2.7.0 → 2.8.0
- **references/stage2-test-case-gen.md**：ADAPT 用例节 checkpoint 生成 bullet 群 +1 条引用行（生成时刻读到）

**判定侧不动**：verdict 契约已绑定「总体 verdict 取 checks 中最差」（声明意图驱动，自由观察主要落 issues[] 不驱动 verdict）；system.md 规则 5（形态错配双重职责）与本句存在已知张力，动判定侧需单独裁决（未纳入本版）。

**验证**：tests/test_detection_scope_rule.py（新增）——三处话术各自唯一在场（SKILL.md 主句 / checkpoint-rules.md 节名+主句+实证+三边界+互锁+版本 / stage2 引用行）+ 全量回归 + version_consistency_lint 对账 v2.2.146。软约束的终极验证为后续真实 run（ADAPT-B01-UI-002-MD 型范围外混入应不再出现）。

## v2.2.145（2026-10-27）——new_run 配置自检无条件化：缺 config 在建 run 时拦截（不拖到判定环节）

> 实证（沙箱复现，存账本）：v2.2.43 收编的自检带 `os.path.exists(run根/config.yaml)` 条件——skill 根模板缺失时（仓库出厂状态：根上只有 config.example.yaml）不复制、不检查、只 WARN 放行 rc=0，缺 config 的失败拖到阶段 3 判定才暴露（run-215804「缺 config 中断 43 分钟才发现」同型，采证全跑完才炸）；空 config 则本就拦在阶段 1（rc=3）。用户裁决 2026-10-27「需要做」：模板缺失也跑自检，两场景统一拦在阶段 1。

**变更**：
- **new_run.py**：自检条件 `not args.skip_check and os.path.exists(dst)` → `not args.skip_check`——模板缺失时由包装层回退链的「全缺失 → exit 1」生效，new_run 转 rc=3；`--skip-check` 逃生门语义不变；docstring 补 v2.2.145 注记（对齐「创建后立即自检」的既有文档语义——原条件实为实现偏差）
- **SKILL.md**：阶段 1 指令去掉 `--skip-check`（Agent 流程吃到机械闸：rc=3 时按 stderr 指引修复后重跑，不得带病继续采证）；「再按所选 ux-judge 的公开命令检查模型配置」保留（校验判定实际用的配置链）；版本 2.2.144 → 2.2.145
- **tests/test_new_run_config_gate.py（新增）**：沙箱式 subprocess 回归 4 断言——模板缺失 rc=3 + 回退链指引、空 config rc=3（存量行为）、合法 rc=0 + run 根自包含、`--skip-check` rc=0（逃生门）

**验证**：新增 4 条全绿；全量 222 条全绿（218 存量 + 4 新增，skip 2 既有）；version_consistency_lint 对账 v2.2.145；沙箱三场景复跑——缺模板 rc 0→3（新拦截）、空 rc=3 不变、合法 rc=0 不变。

**已知行为面（如实记录）**：配置只填在 ux-judge 根 config.example.yaml 的部署（按 ux-judge 报错指引操作）在阶段 1 会被拦——pipeline 侧模板链只认 skill 根 multi-form-test-pipeline/config.yaml，报错信息已指引改填该位置；判定时显式 `--config` 传其他有效路径的用法不受影响（自检只查回退链，不改判定传参），显式绕过可用 `--skip-check`。

## v2.2.144（2026-10-27）——UX-H-01 断点豁免：仅 sm 档检测留白（md/lg/xl 不挂载、不判定、报告自然无此项）

> 用户裁决 2026-10-27：断点档为 md/lg/xl 的用例跳过 UX-H-01 检测——不检测、不在最终报告展示；仅 sm 档保留。实施点选在生成侧挂载闸（一处改动、两端生效）：豁免项不进 healthItemIds → llm_judge 只判挂载项（judgments 文件与 healthItemIds 严格一致的既有实证）→ 无判定调用、无结果条目 → 报告按实际条目聚合，md/lg/xl 的 UX-H-01 自然不存在。判定侧与报告层零改动、02 格式零改动。

**变更**：
- **supplementary_health.py**：新增 `_capture_tier`（采证 device_state → 断点档，与 UX-H-01 断点定档同口径：vp = display_width px ÷ (density ÷ 160)，<600=sm / <840=md / <1440=lg / ≥1440=xl）；挂载循环顶部加闸——UX-H-01 在档位 ∈ md/lg/xl 时不挂载，`excluded["UX-H-01"] = "断点豁免：md/lg/xl 不检测留白"` 留痕（沿用「已有证据不足」同款 excluded 审计模式）。边界口径：任一采证为 sm、任一采证缺 px/density 无法定档、或采证列表为空 → 保守保留检测（不误豁免）；全部采证落在 md/lg/xl 才豁免（实测 47 例档位纯净无混合，混合规则为防御）。
- **tests/test_supplementary_health.py（新增断言）**：md/lg/xl 三档豁免（不挂载 + excluded 记因）、sm 保留、缺 px/density 保守保留、混合档（sm+md）任一 sm 即保留。
- **SKILL.md**：Health 标注段补断点豁免约束一句；版本 2.2.143 → 2.2.144。

**验证**：tests/ 全量回归 218 条全绿（存量 217 + 新增 1，skip 2 为既有；新增用例含 5 组 subTest 边界）；version_consistency_lint 对账 v2.2.144；既有夹具回归零破坏（全部测试采证均无 device_state 或缺 density → 保守保留路径）；配套 ux-judge 2.2.2（UX-H-01.md v4.18 跳过条件兜底——手工复判/存量重放遇到 md/lg/xl 档判 skip，防误判 fail，其全量 60 项中 2 ERROR 为环境缺 jsonschema/pytest 的既有事实）。

## v2.2.143（2026-10-27）——报告主指标切换用例维度（三色卡与通过率按用例分账，检测项口径保留对照行）

> 用户裁决 2026-10-27：报告样式修改——「生成 / 实执行」标注测试用例维度；通过/问题/跳过与通过率从检测项维度切换到用例维度（通过率 = 通过用例 ÷ 整体用例，去除跳过）。实施发现：run-20261026-224536 的 03 由 ux-judge 的 llm_judge 生成（skipped_items 字段实证）、04 由本仓 report_builder 渲染——两仓 llm_judge 均不改，用例口径在展示层本地计算为权威（与「执行结果」分节同一归类源 case_outcome，页面内数字自洽；03 顶层 pass_rate 为检测项口径，保留为对照行）。

**口径定义（case_level_outcome 四桶）**：
- **通过**：≥1 个 pass 检测项且 0 个 fail 项（skip 项不拖累用例——混 skip 形态：3 过 + 1 跳项 → 通过）
- **问题**：UX判定未通过（ux_fail）或执行失败/受阻（形态不可达 error·v2.2.34 真实发现 / 登录墙·v2.2.93 / 已登录致目标消失·v2.2.98 / 页面不符——执行侧真实发现计问题侧，明细见「执行与判定异常」分节）
- **跳过**：门禁跳过 / 环境受阻（env_mismatch 通道死等非真实发现，v2.2.23 精神剔出分母）/ 测试数据不足 / 全部检测项不适用
- **待判定**：判定中断未重判 / 尚无判定（剔出分母，v2.2.61 精神沿用）
- **通过率** = 通过用例 ÷（总用例 − 跳过 − 待判定）；环境受阻与 case_outcome 的 execution_failure 分家（后者计问题侧）是本版与展示层归因的唯一口径差异

**变更**：
- **report_builder.py**：新增 case_level_outcome / case_level_counts 归类助手；三张指标卡重写——「生成 / 实执行(测试用例)」（用户指定文案）、「用例通过率（跳过用例剔出分母）」（副行「通过 X / 计分 Y · 待判定 Z 例剔出」纯数字）、「通过 / 问题 / 跳过（测试用例）」（条件扩展待判定列 + 副行问题侧拆分「UX判定未通过 X · 执行失败或受阻 Y（形态错误/登录墙/已登录致目标消失计数，明细见「执行与判定异常」）」+ 检测项对照行纯数字）；**报告不携带版本号记账与口径定义文案（用户裁决 2026-10-27 复议：旧版「v2.2.34 口径」「v2.2.93/98」等标注全部退场，规则全文与版本溯源只在 CHANGELOG/SKILL.md；登录墙自担说明句同步移除，计数保留在问题侧拆分、完整归因见执行与判定异常分节）**；侧栏通过率与「待判定 N 例不计分母」后缀同步用例口径；补充健康模式（health_summary 在 03 顶层）沿用「通过率仅按 Adapt 项」裁决——用例按 Adapt 行归类（复用 supplementary_health.partition，Health 附加行不计；纯 Health 用例不入 Adapt 口径），标签「Adapt 用例通过率」，health_banner 说明句去版本标注
- **tests/test_case_level_metrics.py（新增）**：四桶归类单元断言（混 skip 用例归通过 / 形态错误归问题 / 环境受阻归跳过 / 中断归待判定 / 登录墙归问题）+ 计数与通过率 + 渲染断言（新标签、用例数字 2/2/3 + 待判定 1、通过率 50.0% = 2÷4、检测项对照 66.7%、旧标签退场）+ 补充健康模式（Health 附加行 fail 不拖累 Adapt 用例口径 100%）；test_supplementary_health.py 标签断言随口径更新
- **03-ux-health-report.json 零改动（两仓 llm_judge 均不动）**：检测项级字段原样保留（3 处 pass_rate 测试断言零破坏），历史 03 重渲染自动走本地计算，无需迁移

**验证**：217 测试全绿（213 存量 + 4 新增，rc=0，version_consistency_lint 对账 v2.2.143）；三历史 run 离线重渲染对账——run-20261026-224536：用例 91/3/0 · 96.8%（= 91÷94；检测项对照 189/3/1 · 98.4%）；run-20261024-085302：门禁 2 + 受阻 2 归跳用剔出分母（2÷2 = 100%）；run-20261023-214801（补充健康模式）：Adapt 用例 48/4/3 + 待判定 2 · 92.3%（= 48÷52；检测项对照 169/27/4 · 94.1%）。

## v2.2.142（2026-10-26）——契约随复核终态重推导 + Health 证据命名防超长 + 健康命名守卫补全（修复三项执行链缺口）

> 实证来源：① run-20261026-203319（LAP-AL10 XT2 评测 run）4 例 ADAPT fail 经轻量复核 false_positive 改判 pass 后，result.json 的 contract 仍停留在 ux_result_import 判定接入时推导的 failed——sync_case 只重算计数、contract_status backfill 只补缺失跳过已有，03 报告透传过期契约，与终态 pass 自相矛盾；② 同 run Health 阶段在 Windows 默认 MAX_PATH(260) 环境全链路不可执行——HEALTH-&lt;64hex&gt;（71 字符）目录 + capture-&lt;64hex&gt;-&lt;n&gt;（约 79 字符）文件名叠加 run 路径后证据文件达 299~316 字符，CopyFile2/isfile 均报 WinError 3；③ 健康用例命名守卫漂移——v2.2.140 四处「健康用例不输出契约字段」守卫全部只认 UX-HEALTH- 前缀，而 v2.2.131 起健康证据去重用例实际命名为 HEALTH-&lt;digest&gt;，守卫全部漏拦：同 run 12/12 健康用例被 collect_run_report 聚合回填伪契约（对照 run-20261024-203756 在 v2.2.140 前 46/46 干净），探针实证 false_positive 改判形态下 sync_case 钩子同样写入。配套 python-hypium 同日修复：物理全开（SECOND_EXPAND）+ 非全面板显示窗时 query_device_form 按 extra_forms bounds 报语义名（v2.2.38 声明语义落地，上述 run 中 2 例「形态错配」误判的根因；修复后真机三档 set 验收 True）。

**变更**：
- **case_lifecycle.py**：sync_case 读取后置钩子——result 带 post_judgment_review 且非健康用例（UX-HEALTH-/HEALTH- 两代命名都排除）时，以 derive_contract/derive_state_results 按当前明细重推导 contract，有变化才原子写回并保留 mtime；false_positive / data_insufficient / confirmed_fail 全路径生效，守卫与 import_result 一致。
- **健康命名守卫补全（4 处，同源一行修复）**：case_lifecycle.py 复核钩子 / contract_status.py backfill_case / ux_result_import.py 导入 / device_gate.py 门禁，「健康用例不输出契约字段」判断由仅认 `UX-HEALTH-` 补齐 `HEALTH-`（`startswith(("UX-HEALTH-", "HEALTH-"))`）——消除 ③ 的漏拦面；命名彻底统一（单点助手函数化）留后续。
- **health_cases.py**：目录/文件名截断摘要前 24 位（96 bit，单 run 规模碰撞可忽略），防深层 run 路径下证据文件超过 Windows MAX_PATH(260)；fingerprint 仍存完整 evidence_id，复用校验语义不变；跨版本旧长名目录不匹配属预期（health-phase caseIds 集合校验拒绝混跑）。
- **SKILL.md**：版本 2.2.141 → 2.2.142。

**验证**：tests/ 213 条全绿（新增 test_review_refreshes_stale_contract_to_final_state / test_confirmed_fail_contract_survives_review_refresh / test_health_naming_fits_windows_max_path / test_backfill_excludes_digest_health_naming / test_review_hook_skips_digest_health_cases）；version_consistency_lint 对账 v2.2.142；修复后以 run-20261023-182708 HEALTH-38f5d2 真实数据复测两探针（backfill / false_positive 改判钩子）均不再写 contract；python-hypium tests/ 25 条全绿（新增物理全开窗口语义 3 条，含 set_fold_state 端到端 mock）；真机 XT2（7TY0126612000009，物理全开）实测 folded/expanded/full 三档 set_fold_state 验收 True + 读回语义名正确。

## v2.2.141（2026-10-26）——失败复核协议修订：不可审计 fail 处置 + Health 复核证据边界（AI 复核两类问题回灌）

> 实证来源：① run-20261023-182708 HEALTH-38f5d2 UX-H-03——两轮判定 checks 5/5 pass、reason 自认 pass 而 verdict 字段均 fail，复核按原协议只能 uncertain 保留 fail（检测项证据全 pass 而用例终态 fail）；② run-20261024-203756 HEALTH-73a596——复核引用 Adapt 判定结果与 issue 设计意图翻转 UX-H-01（结论碰巧正确、论证越界，该页面在 H-01 v4.17 断点分档下本就 pass）。配套 ux-judge 2.2.1（6ea2d55）unsubstantiated-fail 守卫：标警 + 强制 A6 重判，不机械改判。

**变更**：
- **failure-review.md**：① 新增「判定输出自相矛盾（不可审计 fail）」处置条款——checks 无 fail 支撑 + 复核独立量化达标 → false_positive（verdict=pass）；uncertain 仅限页面状态本身无法确认，不得以「不能手改模型输出」保留已证无依据的 fail；② 新增「Health 复核的证据边界」节——复核依据仅限页面事实（截图/布局树/DOM bounds/源码布局约束）与 Health 自身规则豁免，**禁引 Adapt 判定结果、issue 修复方案、decisions.json 设计意图**作为 Health 改判依据；规则误伤走 golden case 规则回灌（H-01 v4.15/v4.17 先例），不得复核层就地豁免
- **supplementary-health.md**：Health 复核节补证据边界引用（与「不要修改关联 Adapt」成对——行为隔离 + 依据隔离）
- **SKILL.md**：版本 2.2.140 → 2.2.141（协议行为变更入账）

**验证**：version_consistency_lint 三方对账 v2.2.141；tests/ 全量回归；条款锚点（false_positive 通用条款/写回节/supplementary 边界句）逐一断言唯一后写入

## v2.2.140（2026-10-26）——流水线契约产物：ADAPT 检查级四态 + 分形态成绩 + 整轮状态（自 feat/ux-health-case-count v2.2.112 合入 main）

> **出处与改号**：本条为 feat/ux-health-case-count 分支 v2.2.112（20a1bbe，2026-10-21）**单独 cherry-pick** 落 main——分支上其余提交（v6.0 / v2.2.113~115）不在本次合入范围（v2.2.116 已先行改号 v2.2.139 合入）。main 序列已至 v2.2.139，故按 main 序列改记 **v2.2.140**；代码注释/文档内的「v2.2.112」字样均指功能分支原始提交。设计定稿 `all/1_pipeline-contract-requests-analysis.md` 与开发需求 `1_pipeline-contract-requests.md` 均在功能分支（main 无 all/ 目录）。合入按 main 的 issue-driven 新结构适配：llm_judge/ux_result_import 保留 main 的 supplementary_health/sync_case 演进并叠加契约写入点、SKILL.md 落点改为产物树 + 契约注记；v6.0 断点分形上下文零带入（breakpoint_planner/bp_binding lint/assignedDevice hints 均未合入）。

> **ADAPT 结果契约层 additive 改动**：判定链/执行链/UX-HEALTH 生成逻辑零变更；运行时开销 ≈ 0（无新增模型调用与设备操作——「让模型统计」与「拆用例」两条路均被定稿否决 D1/D2）。

**动机**：开发流水线按 `issueId + form + checkId` 关联测试结果回写 issue，需要检查级四态（passed/failed/not_verified/not_applicable）+ reason、与计划一致的分形态结果、整轮运行状态——现有产物只有 E4 execution_status + 检测项 verdict + 展示层六态，无契约字段；「UX Health 仅在报告展示」（UX-HEALTH 不输出契约字段）。

**变更**：
- **A（四态推导）**：新增 `assets/hypium/contract_status.py`——纯函数机械推导 `contract:{status, reason}`（通过 reason=null）。映射口径（D5，与通过率分母一致）：门禁 skip→not_applicable；E4 error（form_unreachable/rotation_locked_by_app）→failed；env_mismatch（通道死等不计分母）→not_verified；判定中断/页面不符/证据受阻/待判定→not_verified；login_wall/login_state_preempted（v2.2.93/98 计 fail 进分母）→failed（reason 前缀归因）；全 skip→not_applicable。写入点三处：ux_result_import（判定接入，叠加于 main 的 sync_case/refresh 演进之上）/ device_gate.write_case_skip（门禁 skip）/ llm_judge.collect_run_report 聚合回填（幂等兜底——历史与中断产物在 03 刷新时补齐）；--run-dir 手动回填；--selftest 18 断言
- **B（分形态 state_results）**：转换期构建 `stateMap`（checkpoint 文本 → {orientation, breakpoint}，**不进判定 prompt**——判定调用数与输入不变）；ux_result_import 把 ux-judge checks 审计链（逐意图 verdict）按 stateMap 机械 join 出每形态四态：精确 → 归一化（去编号前缀）→ 声明文本包含，全部确定性字符串运算；无 checks 粒度/未匹配 → 沿用用例级四态并注明（不虚构分形态判定）
- **C（整轮状态）**：`run-state.json`——new_run 初始化 running → ux_result_import 逐例判定心跳推进 updated_at → report_builder 生成 04（收尾链终点）置 completed 并同步 03 镜像（llm_judge 聚合时透传 run_state/run_state_updated_at，叠加于 main 的 supplementary_health 分区之后）；interrupted 由 Workflow 按 updated_at/超时推断（Skill 崩溃无法自我标注——D5 口径）
- **D（契约透传与机械校验）**：02 ADAPT 用例增 `verifyStates` 字段（spec verificationPlan 项透传——main 的 test-spec-template 已有 verifyStates，本条补 cases 模板与透传约定）；detectionItems itemId 固化确定性规则 **`{caseId}-CP{序号}`**（多轮关联跨轮一致）；scenario_coverage_lint 新增四查：missing_verify_states（硬）/ non_deterministic_item_id（硬）/ adapt_detection_item_not_object（硬）/ state_map_orphan（硬）+ state_map_missing（软告警）；generate_case_script hints 携带 verifyStates/stateMap
- **E（文档）**：stage2（verifyStates 字段/自检项/schema 示例）；stage3 新增「流水线契约产物」节（四态映射表/stateMap join 规则/run-state 生命周期/多轮关联约定）+ ADAPT 契约转换 bullet + 收尾链 run_state 置位；SKILL.md 产物契约树（run-state.json）与契约注记（main 新结构落点）；test-cases 模板 ADAPT 示例同步 verifyStates

**验证**：contract_status --selftest 18/18；device_gate --selftest 45/45（门禁 skip 契约字段）；tests/ 208 用例回归 OK（skip 2）；version_consistency_lint 三方对账 v2.2.140；v6.0 内容泄漏扫描零命中（breakpoint_planner/bp_binding lint/assignedDevice hints/断点分形——除本条目出处注记的声明性文字）；py_compile 全部改动文件通过
.139（2026-10-26）——XT2 md 断点验证面切 M左（-lf）+ per_device 机型键化（自 feat/ux-health-case-count v2.2.116 合入 main）

> **出处与改号**：本条为 feat/ux-health-case-count 分支 v2.2.116（29996f3，2026-10-21，用户裁决 + 穿刺实证）**单独 cherry-pick** 落 main——分支上其余提交（v6.0 / v2.2.112~115）不在本次合入范围。main 序列已有 issue-driven 线的 v2.2.116~v2.2.132，且同日合入 v2.2.137（历史 Case 回归）/ v2.2.138（新设备断点补充），故按 main 序列改记 **v2.2.139**；registry note / hypium_lib / script_template 内的「v2.2.116」字样均指功能分支原始提交。配套 python-hypium 提交 c2761f0 已同日合入其 main（两仓配套部署，老 python-hypium + 新 registry 会使 XT2 配置退化）。

> 两项联动改动：① Mate XT2 的 expanded 语义面从 M右（-f，2048×2232）切 **M左（-lf，2128×2232）**——md 断点用例（UX-HEALTH `-MD` / ADAPT trifold M 档）全部经 M左执行；② `fold_control.per_device` **机型键化**（配置按机型族而非单台 SN）。

**穿刺实证（2026-10-21，SN 7TZ0126628000009 / LAP-AL10 / name=HTX）**：-lf 从 G 基底任意直达 M左 2128×2232（phys 不动）+ 幂等 + 出路干净（M左→-f→M右→-m→外屏→-g→G）；**稳态 15 分钟零翻转**（phys 全开基底，e243 的显示窗不稳记录在当前固件未复现）；a11y 树完整等价（M左 118 节点 / M右 117 节点，深度 20）；2128px@3x=**709vp 仍 md 档**；**M右 实测带 Top=1136 显示偏移**（两次复现，M左 原点无偏移）——疑与实测中 M右 页面不可达相关（根因待 app 复现验证）。

**变更**：
- **A（registry）**：`per_device` 键 `86K0226808000032`→`LAP-AL10`（expanded=`-lf`/2128×2232，half 跟随 `-lf`，confirm_aliases 不变）、`2SR0224906000877`→`GSI-AL00`（XT 一并机型键化，内容不变）；`trifold_keywords` 增 **`lap-al10`**（仅实证型号——宽词 lap-al 有 LAP-AL00 误纳风险，未知变体宁 unknown 不猜，怪名机如 name=HTX 按机型词分类不再依赖 SN 登记）；`sn_registry` 移除 XT2 SN（XT SN 保留——sn_registry 分类快速路 + form_tables 旋转标定仍引用）；note 五处更新（三形态句/半折映射/四形态退出/稳定性/机型键语义）+ version 串追加
- **B（python-hypium，同批）**：`hypium_advanced` 新增 `_device_model`（param get 机型解析，进程缓存 + hdc 守卫 + 5s 短超时）与 `_per_device_entry`（**机型键优先，SN 键回退**兼容旧表与单机标定）；4 个 load 函数（fold_cmd/full_form/extra_forms/confirm_aliases）改用统一解析——multi-form hypium_lib 薄封装零改动；`test_advanced` 增机型键优先用例（+SN 回退对照）
- **C（门禁）**：`device_gate` `_DEFAULT_REGISTRY` 同步（trifold_keywords + sn_registry，一致性闸门同键同值）；selftest 更新 XT2 用例（名称词路径）+ 新增 HTX 怪名机用例（机型词路径）——main 基线 44→45 断言
- **D（文档）**：`script_template` docstring XT2 三形态段（-f→-lf、M左 重返管理面）；`hypium_lib` 注释块补 v2.2.116 段（含 e243 M右 时代实证保留说明）
- **form_tables 保持 SN 键**（单机标定数据，与机型族配置性质不同——XT/X5 旋转通道为逐台标定）

**验证（2026-10-26 main 落地复验）**：device_gate --selftest 45/45；multi-form tests/ 195 用例全过（2 skip 为既有，含 rebase 基线上新增的回归/新设备用例）；python-hypium tests 22 用例全过（其 main 同日合入 c2761f0 后复验）；version_consistency_lint 三方对账 v2.2.139。原分支线验证（2026-10-21）：XT2 在线端到端（分类经机型词/机型键解析出 -lf 配置/-lf 实发 + query 确认 expanded/恢复 G）。

## v2.2.138（2026-10-26）——新增设备断点补测

- 新增 new_device 输入与脚本入口，复用精确型号设备探测、断点分配和执行计划能力。
- 从完整设计目标与明确提供的历史任务计算语义覆盖差集，核验正式判定、复核、回执及实际证据；阻塞、跳过和未判定保留补测。
- 复用原 Case 操作、采证及判定定义，自动绑定新设备并重建独立 run；保留硬约束、序列完整性、未知设备和缺能力记录，历史任务只读。

## v2.2.137（2026-10-26）——历史 Case 回归

- 新增 regression 输入 Schema 与回归入口：精确选择历史 run 中的 Adapt Cases，沿用原设备 SN，不重新设计用例。
- 只读来源定义，在工程内创建新 run，清理运行状态、重新分组排序并初始化待执行回执；不复制旧证据、结果和模型配置。
- 校验原设备在线及授权，记录来源和定义哈希；回归后复用现有按组采证、判定复核、Health 与报告流程。

## 2.2.132

- 页面组按实际设备、目标页面源码路径和必要内容状态组织，明确冲突例外隔离；同一计划生成内部共享采证单元，原始 Adapt Case/Issue/结果保持独立。
- Health 改为全部 Adapt 闭环后的统一批处理，删除逐组生成、关联门禁、Adapt 回写与旧混合生成入口。
- health-phase.json 独立统计 Health 总墙钟、批量判定墙钟和 API Token；支持无额外设备操作的证据复用及判定复用。

# 变更记录

## v2.2.129（2026-10-22）——Adapt 断点覆盖去重

- 普通布局问题按同 issue 的断点及验证约束去重，优先集中在可覆盖多个目标的授权设备；保留明确的设备、横竖屏、折叠过程要求。
- 普通 case 按 issue＋独立断点/必要状态目标生成，每例独立证据、判定和生命周期，同设备同页面仅共享执行组；不可分割的前后对比序列保留一例。
- 新增 issue_coverage.py，从显式目标和可信设备能力确定性分配；case 保留原影响类型与 coverageTargetIds，执行计划校验绑定、重复/遗漏及覆盖计划指纹。

## v2.2.127（2026-10-22）——UX 失败轻量复核

- 当前 Agent 对 fail 一次复核页面、设备状态、采证时刻及数据前提；真实失败保留，不额外启动审核 Agent。
- 确定数据不足时仅跳过受影响检查，保存原始模型结果与依据；不把布局隐藏或加载中误判成缺数据，不重复搜索。
- 组门禁检查失败复核记录和证据引用；复核后跳过仍保留实际模型 token，报告用量不随质量分母过滤。

## v2.2.126（2026-10-22）——固定工程产物目录

- 恢复旧流程要求：必须通过 new_run.py 创建被测工程 .onemulti/output/run-*，所有命令使用其返回的绝对路径。
- 新分组、索引刷新与组门禁 CLI 拒绝工程根 output 等错误目录；新增真实初始化及错误路径回归测试，不迁移现有任务。

## v2.2.125（2026-10-22）——按组领取与结果门禁

- --next-group 仅返回首个未闭环组；--check-group 拒绝跨过未判定组，防止将全部 UX 判定拖至任务最后。
- 复用 ux-judge 公开结果校验，检查判定项覆盖、执行回执及结果时序，关联 Health 一并等待终态。
- Skill 明确只能按取组入口执行，禁止跨组批量采证；已有证据先补判定，不反复重采。

## v2.2.124（2026-10-22）——同一脚本生成索引与计划

- issue_execution_plan.py 统一读取 case.json，校验后生成 02-test-cases.json 与 execution-plan.json，Agent 不再重复维护索引。
- 新增 --refresh-index，支持动态 Health 幂等刷新，不改计划内容或时间；Adapt 分组字段变化时拒绝刷新。
- 写入使用独占锁及临时文件替换，校验失败不发布，普通写入失败回滚索引。

## v2.2.123（2026-10-22）——执行实例与确定性页面分组

- Agent 先完成设备绑定及页面语义明确的 case.json；分组脚本验证后生成 execution-plan.json，不自行推断页面或登录状态。
- 保留各 case 的状态顺序与独立结果，导航前状态/不可共享访问独立分组，缺设备目标保留显式记录。
- 补充分组依据、设备授权、前置冲突、稳定排序及禁止覆盖运行中计划的回归测试。

## v2.2.122（2026-10-22）——页面组判定闭环

- 每组采证后立即判定、接入并核对所有 case 终态，再进入下一组，禁止将模型判定全部拖至最后。
- 进度仅写执行回执，正式 result.json 保留最终判定或明确失败/跳过；未判定不得宣称通过。


## v2.2.121（2026-10-22）——默认 Adapt＋Health

- 未指定范围默认执行两者；用户明确选择 Adapt-only 时跳过 Health 及 Runner 条件依赖。


## v2.2.120（2026-10-22）——按任务范围追加页面 Health

- 明确 Adapt-only 完全跳过 Health；Adapt＋Health 在每个页面组完成 Adapt 后复用 Runner 独立采集与判定命令。
- Runner 为 Health 条件依赖，不迁移主执行流程；依赖路径、独立输出及范围约束显式记录。
- Health cases 动态进入索引，要求完整归档、身份碰撞及引用校验；失败不改写 Adapt 结果。平台自动安装与归档仍需集成。


## v2.2.119（2026-10-22）——保留 Issue 的完整设备状态

- 按设备类型拆 case 时保留状态来源、折叠档位、横竖屏、断点和操作顺序，计划逐项关联 caseId/stateId。
- 页面内安全切换才允许共组，导航前形态约束或切换丢失页面时拆组。
- 采证读回实际状态与宽度并绑定 state_id，部分状态未覆盖不能宣称整例验证完成。

## v2.2.118（2026-10-22）——数据不足不重复尝试

- 判定前核对必要数据条件，确认数据不足时保存证据、记录执行侧 skip，不重复搜索或调用 UX 模型。
- 不确定的数据/布局问题继续判定，部分检查可执行时不整例跳过，不伪造模型结果。
- 复用前置门禁状态剔除无有效判定项，报告按数据不足显示跳过原因。

## v2.2.117（2026-10-22）——路由失败先核查源码

- 首次导航不符先停止界面试探，实际读取页面、入口事件及路由条件，记录文件与符号、失败假设及下一步预期。
- 不把文件名搜索或重复布局 dump 当作源码分析；缺少实现时记录缺口再有限黑盒探索。
- 源码核查复用本任务已有有效记录，计入既定时间预算，不新增独立统计文件。

## v2.2.116（2026-10-22）——按需集中增强定位

- 汇总导航、锚点及 case 内交互控件，复用现有定位，仅对必要的不稳定入口集中补语义 ID。
- 有源码修改才额外构建安装，实际到页验证定位；保留源码差异、安装回执和 buildRevision，避免使用补 ID 前旧包或混淆证据。
- locator-plan.json 记录定位与回归风险，坐标仅基于当前画面兜底；继续由 Agent 直接执行，不恢复 Hypium 脚本生成。


## v2.2.115（2026-10-22）——导航的有限探索兜底

- route-map 优先，路径缺失、过期或落点不符时由当前 Agent 结合只读源码与实际界面探索。
- 页面组累计最多 5 分钟或 15 次界面操作，恢复计入相同预算，禁止重建组或切换 case 重领预算。
- 实测路径与确认依据写入本 run 的 discovered-routes.json，不修改原始 route-map；失败明确记录无法验证并继续独立组。

## v2.2.114（2026-10-22）——页面组重启与简化锚点

- case 使用 startAnchor 与 loginState，取消 firstLaunch 和 availableStartAnchors 的生成要求。
- 同设备按当前状态及锚点组织批次，同页连续检查；每个访问组重启后导航，不设计组间 Back 恢复链。
- home/login 停止后重启；onboarding 卸载并重装本次构建产物，保留数据清除授权及实际锚点校验。
- 设备内优先完成现有登录态及数据相关检查，再执行会清数据的引导批次；引导已消费时不冒充可复用。


## v2.2.113（2026-10-22）——实验取消 Runner 依赖

- 使用本仓 device_gate.probe_device、device-registry.json 和 device-matrix.md，限定只探测授权 SN。
- 不再要求安装或提供 test-runner；保留 python-hypium 与 ux-judge 两项外部依赖。
- 避免调用旧设备门禁 --apply 带入登录门禁及用例改写。


## v2.2.112（2026-10-22）——实验仅验证 Adapt

- 停止生成和执行 Health，仅按 issues.targetForms 建立 ADAPT cases。
- 保留空 uxHealthTestCases 数组及旧报告文件名以兼容现有消费者，明确其不代表 Health 已执行。
- Runner 仅复用设备探测和能力表；不再要求调用 Health 采集命令。


## v2.2.111（2026-10-22）——Issue 直接验证实验

- 实验入口改为按 issues 与 targetForms 建立 cases，由当前 Agent 按设备、页面和兼容前置状态安排直接操作采证。
- 不补 ID、不生成或调试 Hypium 用例脚本；旧实现保留但不作为本模式执行要求。
- 复用 Runner 设备探测、能力表及 Health 采集，复用独立 ux-judge 与原有报告接入；Runner 依赖由调用方显式准备，尚未改平台自动安装。
- 保留最小 02 索引及 cases 契约，平台统计沿用四阶段 ID。


## v2.2.110（2026-10-18）——UX 判定全面复用独立 Skill

当前 Agent 加载独立 ux-judge Skill，按其输入、输出契约执行；移除内部脚本桥接和 worker 自动判定。保留配置检查与一多报告聚合，接入器只校验版本化公开输出并归档原文，不调用模型、不改 verdict。删除重复的规则、提示词与判定实现。

## v2.2.109（2026-10-15）——用例执行统一恢复到稳定首页

- 环境准备凭据记录唯一首页 key 或 text；Hypium 模板每条用例开始前调用 Runner `reset_to_home()`，逐次 Back 并验证锚点，不能确认首页则停止该用例。
- 保留 `close()` 的自然退出策略，不使用 force-stop；用例导航从已验证的稳定首页开始，避免各脚本重复实现恢复逻辑。

## v2.2.108（2026-10-15）——单次任务流程移除续跑指纹

- 明确每个任务创建独立 run 并从环境准备完整执行到报告，不再按旧 run 产物跳阶段或续跑。
- 删除源码、decisions、route-map 的哈希指纹及其续跑校验；保留 Git commit 追溯、构建产物 SHA-256 和本次执行的 install receipt 校验。

## v2.2.107（2026-10-15）——阶段耗时使用统一完成事件

- 管理平台提供统计文件和更新脚本时，四个大阶段完成后向既有 `stage-timings.json` 写入完成时间；可在同一次更新中写入输入 Token、输出 Token、总 Token，且要求 Token 有 Skill 阶段模型调用的 usage 证据，不得使用 Agent 会话总量估算。不再依赖执行阶段可能改写的规格/用例文件修改时间，也不增加每阶段独立标记文件。
- 仅在重新生成规格/用例时重记 `case_generation`；普通执行修复不改变生成阶段边界。无平台统计文件的独立 Skill 运行保持原流程。

## v2.2.106（2026-10-15）——用例执行准备改为批量源码处理与脚本生成

- 执行阶段先从全量测试用例汇总目标页、导航必经页和交互控件，再集中理解源码、补齐必要语义 ID；同页缺失项合并修改，避免逐例触发源码改动。
- 源码修改合并后统一构建、安装并核对回执；全部 Hypium 脚本生成后统一静态检查，再逐例执行、仅对失败用例修复重跑。执行中若必须改源码，先合并同类修改，再重建并重跑受影响用例。
- 删除独立 `id_probe.py` 工具及当前流程引用。登录态导航配置独立命名为 `login-spec.json`；登录门禁自带所需导航操作，不再依赖 ID 探测模块。

## v2.2.105（2026-10-15）——移除独立 ID 探测，改为源码理解与用例执行验证

- 执行阶段不再单独运行 `id_probe.py --probe` 走查设备，也不再要求导航型 `id-spec.json` / `id-demand.json`。
- AI 阅读目标页面与导航必经页面的 ArkTS 源码，优先复用现有稳定 `.id()`；缺少时仅给必要的可交互控件补充语义 ID，并据此生成 Hypium 用例。
- 若源码被修改，必须前台构建、重新安装并核对安装回执；随后以真实 Hypium 用例验证定位和导航。失败时结合截图、布局树与日志修复并重跑，源码分析或可选探针不能替代设备验证。
- `id_probe.py` 保留为历史兼容/人工诊断工具，不属于标准流程。

## v2.2.104（2026-10-15）——增加独立环境准备阶段

- 在 test-spec 之前新增阶段 0：创建 run 后固定工程/设备/工具信息，使用 DevEco CLI 前台构建，安装并验证启动，再检查 LLM 配置与端点。
- 新增 `00-environment-prep.json` 作为阶段完成/失败凭据，记录源码与构建产物指纹、设备和工具版本、安装启动结果；不落盘 API key 等秘密，平台可根据实际落盘时间统计阶段耗时。
- 新 run 默认从环境准备开始；续跑校验工程、设备和产物指纹，不一致则重做准备。环境失败立即停止，不生成 spec/cases。
- 安装启动后先检查引导页、权限弹窗与登录状态：安全跳过明确的引导项，权限按最小授权原则处理；已登录直接继续，未登录时提前提醒登录。最后确认应用进入稳定首页后才允许开始规格/用例生成；匿名态/无需登录场景可声明例外。
- 保留 ID 补齐后的重新构建/安装/回执对账；初始环境准备构建不能替代补 ID 后的重建。

## v2.2.103（2026-10-15）——输入法窗口区域按检测项分流：通用注记剔除 + 分流注记 + 标记排除 + 出口审计（run-20261013-163359 SEARCHRESULTS UX-H-03 键帽误判回灌）

> 判定侧四件（输入分流 + 标记排除 + 出口审计 + 接线）：**llm_judge.py**（`_is_ime_bundle`/`_ime_window_scan`/`_keyboard_scoped_item`/`_ime_region_note` 四新函数 + `_system_overlay_note` exclude_ime 参数 + `compact_layout_tree` IME 子树标记排除 + `_ime_region_hits` 出口审计 + needs_rejudge 旁路扩展 + judge_item/judge_case 接线）+ **agent_ux_health.md v4.21→v4.22（系统输入法窗口区域条款）+ ux_judge_prompts.json 2.7.9→2.7.10** + fixtures +22（含真实树 golden real_search_ime.json）+ SKILL 回灌（产物格式 additive——judgment 新键 ime_region_evidence 仅命中时出现；回退路径：还原四函数与接线块、标记排除 in_ime 参数、基线条款移除并降回 v4.21、prompts changelog 降回 2.7.9 即可，无数据/产物变更）。

**动机**（用户报案 SEARCHRESULTS-001-FOLD-PORT UX-H-03 fail 误判——同 case UX-H-04 键盘避让 pass 判定正确、键盘 bounds 证据链完整）：搜索框聚焦键盘弹起帧（05_screen_top）里系统输入法 com.huawei.hmos.inputmethod 的键帽/剪贴板条被当应用页面内容——「按键文字约 160px > 100px 阈值」+「QWERTY 被拆成左右两列（x∈[556,1200] 640px 空隙）」双重假缺陷判 fail（键帽尺寸/分栏形态是输入法在 2210px 折叠展开屏上的自身渲染，应用不可控）；v2.2.99 系统注记的「键盘弹起照常按判据处理」豁免句全检测项通用——键盘对 UX-H-04 是证据、对其余检测项是噪声，一刀切豁免使 UX-H-03 键盘区域裸奔。误判帧 app 窗口已收缩至 [0,122][2210,1409]、IME 独立 root [0,122][2210,2416]（26 节点完整子树），树内归属信息充分、判定侧未利用。

**变更**：
- **A（输入法窗口扫描）**：`_ime_window_scan(case_dir, captures)`——根直接子节点 bundleName 含 inputmethod = IME 窗口；content_rect = 窗口内内容矩形并集（剔除 area ≥ 85% 窗口面积的近全屏容器——IME root/RelativeContainer 常整屏 bounds，直接并集会把全屏判成键盘区域；真实树 content_rect=(0,1385,2210,2416) 即剪贴板条顶到功能条底）；跨帧聚合帧名；同帧附带 app 窗口矩形（abilityName 判别，与 _system_overlay_hits 同口径）作出口审计护栏；逃生阀与 v2.2.99 同阀 HYPIUM_SYSTEM_OVERLAY_NOTE=0；judge_case 一次计算全检测项共享。
- **B（注记分流）**：`_keyboard_scoped_item`（id==UX-H-04 恒是；name/prompt/checkpoints/expected 含「键盘/输入法」亦是——ADAPT 键盘避让类判据需要键盘 bounds 作证据）+ `_ime_region_note(item, windows)`——键盘作用域项：「键盘区域照本项判据正常处理（bounds 属系统输入法窗口非应用节点，取证注意区分归属）」；其余项：「区域内键帽文字/按键布局/候选词条均为输入法自身渲染（键帽在大屏上物理尺寸大、分栏形态均由输入法决定，应用不可控），**不得作为应用页面大图大字/排版错乱/图片拉伸变形/留白异常的证据**；键盘对输入框的遮挡由 UX-H-04 判据处理，不在本项判定」；`_system_overlay_note(exclude_ime=True)` 通用注记剔除 IME 行、尾句指向分流注记（默认参数 False 向后兼容旧调用）；judge_case `_judge_one` 按 merged item 注入，A6 重判复用同 extra。
- **C（标记排除）**：`compact_layout_tree` walk 线程 `in_ime` 标志（root 直接子节点 `_is_ime_bundle` 则子树置位）——IME 子树节点不再附加 overflow_risk/flat_slot/flush_sb/img_ratio_risk 四类标记（系统元素不应进应用标记复核清单），节点本身保留在压缩树（UX-H-04 需要键盘 Canvas bounds 作遮挡证据）。
- **D（出口审计）**：`_ime_region_hits(ans, ime_scan, keyboard_scoped)`——窄口径（宁漏勿错）：非键盘作用域 + verdict==fail + fail check 的 intent/evidence 或 issues 的 description/location 中出现精确 bounds 引用且矩形**严格内含**于 IME content_rect（±4px 容忍；引用面积 < 区域面积 50%——引用整个键盘面板作遮挡物不属本误判签名不触发；引用落在 app 窗口矩形内的 bounds 先行豁免——实测 IME 布局容器下探屏幕底、与收缩后 app 窗口底部有 24px 重叠带，app 节点证据不因矩形交叠误判进键盘区域）→ audit_warning=ime_region_evidence + 矛盾清单键 + needs_rejudge 旁路强制重判一次（照 frame_misattribution 先例：重判输入含分流注记可自纠、冲突保原判 rejudge_conflict 人工复核）。回灌实证注：原判定未引用精确 bounds（纯目视估算 ~160px），靠输入侧注记 B 拦截；本审计兜「引了 bounds 且指向键盘内容」变体。
- **判定纪律**：基线 agent_ux_health.md **v4.21→v4.22**（视觉分析前置检查增「系统输入法窗口区域（v4.22）」条款）+ prompts 出口 **2.7.9→2.7.10**（changelog 记账）。

**fixtures**：+22 断言（41→63 全绿）——合成树复刻真实形态（app 窗口 + sceneboard 状态栏 + IME root→RelativeContainer 近全屏容器→Column→剪贴板条「来自剪贴板」/Canvas 键盘/功能条 Image）：扫描单窗口 content_rect==(0,1385,2210,2416) + app 护栏矩形采集 + **真实树 golden**（fixtures/real_search_ime.json = 误判 case 05_screen_top 帧原树拷贝，content_rect 同值）；标记排除（IME 功能条 678×53=12.79:1 图不标且节点保留取证、应用侧同型 1450×53=27:1 图照标——排除不外溢）；键盘作用域三分支（UX-H-04 恒是/文本命中/UX-H-03 不命中）；分流注记双文案；通用注记剔除衔接（sceneboard 保留 + 分流指引 + 默认行为不变回归）；审计正反例（键帽/候选 bounds 引用×2 命中、app 底部重叠带引用不误伤、整面板引用不触发、pass 不审计、键盘作用域不审计）；A6 旁路（reason 含数字也触发）；逃生阀 0=关。

## v2.2.102（2026-10-14）——判定证据三重加固：幻觉帧名审计 + 遮挡数字自相矛盾审计 + 滚动终点事实前置（run-20261013-163359 INDEX-001-FOLD-PORT 四误判回灌）

> 判定侧三件（两出口审计 + 一输入事实）：**llm_judge.py**（`_hallucinated_frame_hits` + `_occlusion_claim_contradictions` + 审计接线 + needs_rejudge 旁路扩展 + `_scroll_terminal_note` + judge_case 接线 + `_FRAME_TOKEN_RE` 正则修正）+ **agent_ux_health.md v4.20→v4.21（滚动终点与沉浸式底栏条款）+ ux_judge_prompts.json 2.7.8→2.7.9** + fixtures +6 + SKILL 回灌（产物格式 additive——judgment 新键 hallucinated_frame/occlusion_contradiction 仅命中时出现；回退路径：还原三函数与接线、基线条款移除并降回 v4.20、prompts changelog 降回 2.7.8 即可，无数据/产物变更）。

**动机**（用户报案 INDEX-001-FOLD-PORT 四误判，真机复核全证伪；v2.2.100/101 已治其裁剪标记两条）：残余三缺口——①H-06 证据引用不存在的「05_scroll_11」（capture 只有 scroll_1~8，「第 11 张」被 token 化幻觉），帧归属审计只认已知帧 token 漏网；②「悬浮按钮 bounds [1985,1980][2110,2105] 底边 y=2105px 已侵入 TabBar 区域（顶边 y=2179px）」——**judge 自己引用的数字否定了自己的结论**（2105<2179，垂直向不可能侵入），现有 fabricated-geometry 只覆盖状态栏间距/H-01 留白句式；③在**非终点帧** 05_scroll_8 上建立「底部卡片被 TabBar 白色背景完全遮挡」叙事（末卡 origBounds 底 2967 vs 可视底 2280，仍有内容未滚——滚动序列 8 帧是捕获编排上限非页面底部），且不知沉浸式毛玻璃 TabBar 是设计（应用源码注释自证）。

**变更**：
- **A（幻觉帧名审计）**：`_hallucinated_frame_hits(ans, frame_bounds)`——evidence/issues 中的帧形 token 带数字尾缀、基名存在已知帧成员、但 token 不在帧集 → 幻觉帧；新警告 `hallucinated_frame` 照 fabricated-geometry 先例旁路零数字规则强制重判。顺带修正 `_FRAME_TOKEN_RE` 两个正则缺陷（`\b` 在中文邻接〔及/图/帧〕无词边界漏 token；`\w+` Unicode 模式连中文吞成一整个 token）——ASCII 字符类 + 后行断言收窄，中文语境干净切出（v2.2.100 帧审计同受益：CJK 邻接引用现在也能核帧）。
- **B（遮挡数字自相矛盾审计，fabricated-geometry 泛化）**：`_occlusion_claim_contradictions(ans)`——fail 检查项 evidence 按句切分，同句同时含遮挡动词（侵入/重叠/遮挡/压盖/覆盖，否定式「无重叠」跳过）+「底边…N」与「顶边…N」（底边<顶边=主体整体在客体上方不可能相交）或两个精确 bounds（零交集）→ 复用 `fabricated-geometry` 警告名（needs_rejudge 旁路已存在）+ 附 `occlusion_contradiction` 矛盾清单键。
- **C（滚动终点事实前置）**：`_scroll_terminal_note(case_dir, captures)`——对 05_scroll 前缀帧逐帧机械判终点（全场 origBounds 最大底 > 全场 bounds 最大底 + 20px 容差 = 仍有内容未滚入），注入【滚动终点事实】（列非终点帧+余量+判定纪律：非终点帧上不得建立「底部被遮挡/末行被截断」结论，终点=末项完整可见 bounds==origBounds；沉浸式毛玻璃底栏下内容滚过属设计常态，唯一缺陷形态=真终点上末项仍无法完整滚出底栏）；全终点注入简短终点事实；无滚动帧零噪声；judge_case 一次计算全检测项注入（item 无关，A6 重判复用同 extra）。
- **判定纪律**：基线 agent_ux_health.md **v4.20→v4.21**（视觉分析前置检查增「滚动终点与沉浸式底栏」条款 + 幻觉帧名纪律）+ prompts 出口 **2.7.8→2.7.9**（changelog 记账）。

**验证**：py_compile 通过；fixtures **41 断言全绿**（+6：幻觉帧抓获〔中文邻接切出〕/已知帧与未知前缀不误伤/底边<顶边抓获/真交叠与真交叠 bounds 与否定句不误伤/非终点帧事实含余量纪律沉浸式/全终点简短事实）；**真实数据验证 6/6**（INDEX 原 H-06 判定：幻觉帧 05_scroll_11 被抓获、2105<2179 矛盾被抓获；真实树终点事实：05_scroll_1~4 列非终点+末帧 05_scroll_8 非终点余 551px+沉浸式条款；护栏三组不误伤；HOME-001 帧审计回归 2 条+终点事实正常）；v2.2.99/v2.2.100 真实数据回归 rc=0；version_consistency_lint 通过。

**影响评估**：①INDEX 四误判的错误模式全部有防线：报错 1/2（裁剪标记）v2.2.100/101 源头消灭、报错 3（非终点叙事+幻觉帧+沉浸式）C+A 前置+兜底、报错 4（数字自相矛盾）B 兜底强制重判；②帧 token 正则修正使 v2.2.100 帧审计覆盖面扩大（CJK 邻接引用此前漏核）；③重判成本受控（旁路仅对确证矛盾/幻觉触发，翻转保原判标 rejudge_conflict）；④judgment 新键 additive，存量 run 不回改。

**未做**：①重判翻案类挂账维持撤销（用户裁决 2026-10-14）；②B2/B3 挂账观察不变；③九项挂账不变。

## v2.2.101（2026-10-14）——overflow_risk origBounds 裁剪豁免（img_ratio_risk 同型护栏推广，用户裁决落地）

> 判定侧单点护栏：**llm_judge.py `_overflow_risk_marker` 增 origbounds 参数与裁剪豁免 + compact walk 调用传 origBounds + fixtures 变异同步与 +3 断言**（基线 v4.20「部分可见元素不是缺陷证据」原则的机械化推广，判定标准未变——豁免的标记根本不进判定输入；回退路径：还原函数签名与守卫行、fixture 变异即可，无数据/产物变更）。

**动机**（v2.2.100 未做①，用户裁决 2026-10-14 落地）：overflow_risk（v2.2.66 单行槽位溢出启发式）与 img_ratio_risk 有同一理论漏洞——**被容器裁剪只露局部的文本节点**（bounds≠origBounds），可见槽高是被裁后的伪值，按伪槽高估字号（字号≈槽高×0.8）算文本宽度必然虚高「溢出」（如完整 130px 槽只露 60px，按 60px 估字号算 8 字文本必超单行）——非布局缺陷证据。v2.2.100 已给 img_ratio_risk 落同型豁免；真实树实证 overflow_risk 同样存在该形态（HOME-001-FOLD-CLOSE 全帧扫描：3 个裁剪假阳在豁免名单上且全部 orig≠bounds）。

**变更**：`_overflow_risk_marker(text, bounds, origbounds=None)`——origBounds 存在且 ≠ bounds → 不标记（部分可见，槽高是裁剪伪值估行必然虚高）；compact walk 调用处传 `a.get("origBounds")`；fixtures：mut_overflow_title 变异同步 origBounds（全渲染节点 bounds==origBounds，只改 bounds 会留旧 orig 假性触发豁免——与 v2.2.100 banner 变异同型修正）+ 新增 3 断言。

**验证**：py_compile 通过；fixtures **35 断言全绿**（22 字 569×63 真阳无 orig 照标 / orig==bounds 同值照标 / orig≠bounds 完整槽更高豁免）；**真实树实证**（run-20261013-163359 HOME-001-FOLD-CLOSE 全帧）：新豁免 3 处**全部**因 orig≠bounds（05_screen_top 2 处、05_scroll_7 1 处）、41 个完整渲染真阳候选保留照标；v2.2.100 真实数据验证回归通过（rc=0）；version_consistency_lint 通过。

**影响评估**：①豁免的是「裁剪伪值」类假阳候选，真阳检测面（完整渲染节点的单行槽溢出）零损失；②被豁免节点不再进标记清单 → 判定消息更干净（LLM 少 3 条噪声复核项）；③flat_slot/flush_sb 不受影响（前者是 a11y 退化矩形语义、后者只看槽顶 y 坐标，均与裁剪高度无关）；④基线 v4.20 条款已立「部分可见不是缺陷证据」原则，本变更是其机械化推广，判定标准未动（豁免标记根本不进判定输入）——基线/prompts 版本不升。

**未做**：B2（Swiper 指示器树内专项反证）、B3（验证点字面义判定指引）用户裁决维持挂账观察——v2.2.99/100 已覆盖已观测事故族，等实例再动。

## v2.2.100（2026-10-14）——判定证据帧归属三件套：标记带帧 + origBounds 裁剪豁免 + 出口审计强制重判（「截图不对」/证据张冠李戴根治，run-20261013-163359 审计回灌）

> 判定侧三件成对（源头豁免 + 事实前置 + 出口兜底）：**llm_judge.py 四处**（_img_ratio_risk_marker origBounds 裁剪豁免 / _marker_nodes_block 帧归属 + 两调用点传帧名 / _frame_bounds_map + _frame_misattribution_hits 出口审计 + judge_item 接线 / needs_rejudge 旁路）+ **ux_judge_prompts.json 2.7.7→2.7.8 / agent_ux_health.md v4.19→v4.20（证据帧归属条款）** + fixtures 帧归属组 +7 + SKILL/stage3 回灌（产物格式 additive——judgment 新增 frame_misattribution 键仅在命中时出现；回退路径：还原 llm_judge 四处新增块、prompts changelog 降回 2.7.7、基线条款移除并降回 v4.19 即可，无数据/产物变更）。

**动机**（用户报案 HOME-001-FOLD-CLOSE UX-H-06 第三点「首页底部滚动终点」误判 + 全 run 机械审计）：judge 称「滚动至最底部时，瀑布流末行商品卡图片被截断为极窄横条（h=70px, w=471px, 比例 6.73:1），属底部安全区预留不足导致的裁切」（screenshot 填 05_scroll_8.jpeg）。三重证伪：①被标记节点真身 = **01_initial（首屏未滚动）**里刚露出 70px 头的下一张商品卡——type=FlowItem（可点击卡片容器非图片）、origBounds=[559,2238][1030,2955]（完整 717px）、可见槽位被 WaterFlow 容器底边（y=2308）裁住；②05_scroll_8 本身不是滚动终点（长列末卡还藏着 446px，滚动序列 8 帧是捕获编排上限）——「滚动至最底部」叙事从根上没发生过，真机划到底末卡完整显示（bounds==orig）；③「下一项部分露出容器底边」是滚动列表天然中间态非缺陷。全 run 机械审计（精确 bounds 引用 × 声明帧 vs 各帧树核对）：**10 条引用 7 条张冠李戴（70%）**，横跨 4 用例双向错乱（01_initial↔05_scroll_8、01_initial↔05_screen_top、05_scroll_8↔05_scroll_3），7 条中 3 条直接驱动 fail。根因三层：①标记清单（v2.2.72）跨树聚合去重时丢失帧名、还明示 LLM「清单节点可能仅存在于部分截图对应的树」——等于让它自由联想帧；②img_ratio_risk 只看 bounds 比例不比对 origBounds——被裁剪的部分可见节点天然比例失真；③出口无帧归属核验。

**变更**：
- **A（标记清单带帧归属，事实前置）**：`_marker_nodes_block(*node_lists, labels=None)`——聚合时按去重键记录来源帧集合，数据行格式 `- [标记] 'text' [bounds]（见于 01_initial/05_scroll_3）：msg`；清单头增帧归属纪律指令（evidence 引用节点须注明同帧截图、只能描述该帧内可见元素，跨帧挪用 = 证据链断裂 frame_misattribution 机械审计兜底重判）；两调用点（policy=all 多树聚合传 tree_names 映射 / 单树传 recs[-1] 帧名）同步；无 labels 调用向后兼容（数据行无「见于」）。
- **B（img_ratio_risk origBounds 裁剪豁免，源头消灭假阳标记）**：`_img_ratio_risk_marker(nodetype, bounds, origbounds=None)`——origBounds 存在且 ≠ bounds = 被容器裁剪的部分可见节点，比例是裁剪伪影非素材变形，不标记；compact walk 调用处传 `a.get("origBounds")`；完整渲染节点（bounds==origBounds）不受影响照标（v2.2.72 真阳样本 905×157 banner 保持可检）。
- **C（出口 frame_misattribution 机械审计 + A6 强制重判，兜底）**：新增 `_frame_bounds_map`（每捕获帧全树 bounds 集合，树缺失跳过宁缺勿错）+ `_frame_misattribution_hits`（checks intent+evidence / issues screenshot+description 中「帧 token ≥1 + 精确 bounds」组合：bounds 不在任一所提帧的树而在他帧 → 矛盾清单 ≤3 条）+ judge_item 在 audit_judgment 后接线（命中标 audit_warning=frame_misattribution 并附 `frame_misattribution` 矛盾清单键）+ needs_rejudge 增旁路（照 fabricated-geometry v2.2.68 先例：数字在场但归属错位，零数字规则不适用，强制重判一次；重判输入含 A 的带帧清单可自纠；翻转保原判标 rejudge_conflict 人工复核，防重判风暴机制全部复用）。护栏：区间意图（「05_scroll_1~8」/「05_scroll_1~05_scroll_8」正则展开覆盖中间帧，任一帧含该 bounds 不告警）、静态元素（多帧同 bounds）天然不触发、单帧输入零噪声、纯约值引用（无处存在）不误报。
- **判定纪律**：基线 agent_ux_health.md **v4.19→v4.20**（视觉分析前置检查增「证据帧归属」条款 + 部分可见非缺陷纪律）+ prompts 出口 **2.7.7→2.7.8**（changelog 记账）。

**验证**：py_compile 通过；fixtures **32 断言全绿**（帧归属组 +7：905×157 完整照标 / orig≠bounds 裁剪豁免 / 同值不豁免 / 带帧清单 + 跨帧同节点合并标签 / 无 labels 兼容 / 张冠李戴命中指认实际帧 / 区间意图展开不误伤 / 单帧零噪声）；**真实数据验证 5/5**（真实 01_initial 树 compact 后 peeking 卡 [559,2238][1030,2308] 不再标记；905×157 真阳直调照标；真实多帧聚合清单数据行带「（见于 05_scroll_8）」；原 UX-H-06 判定喂审计两条错位均被抓获并指认实际帧；区间护栏不误伤）；version_consistency_lint 通过。

**影响评估**：①三件套与 v2.2.99「防患于前+兜底于后」同构：B 消灭假阳标记源头（本案 6.73:1 根本不会再出现在清单里）、A 把帧事实前置（LLM 不再猜帧）、C 兜底已有判定（即使仍错位也会被机器抓住强制重判）；②重判成本受控（旁路仅对确证矛盾触发；翻转保原判）；③H-06 判定函数/prompts 规则 6/基线 v4.19 条款零扰动（fixtures H/S 组照绿）；④judgment 新键 frame_misattribution 仅命中时出现（additive，存量 run 不回改）；⑤标记清单对无 labels 的旧调用方（历史路径）行为不变。

**未做**：①overflow_risk 对部分可见节点的同型豁免（本案 overflow_risk 错位是帧归属问题已由 A/C 治，裁剪假阳未见实例）观察后再定；②副本重判翻案类挂账——用户裁决 2026-10-14 **全部撤销**（不重判：HOME-001-FOLD-CLOSE UX-H-06、ADAPT-SIZE-002-FOLD 及历史 ORDERSUBMIT-008 H-01/3 条同型 overflow，存量 run 不回改旧裁决延续）；③Swiper 指示器树内专项反证挂账不变；④九项挂账不变。

## v2.2.99（2026-10-14）——系统 UI 区域机器注记 + 负向存在性检查锚定（系统胶囊误认应用元素根治，run-20261013-163359 ADAPT-SIZE-002-FOLD 误判回灌）

> 判定侧（机器注记通道）+ 生成侧（lint 硬违规）成对：**llm_judge.py 新增 `_system_overlay_hits`/`_system_overlay_note` 两函数一接线 / ux_judge_prompts.json 2.7.6→2.7.7 / agent_ux_health.md v4.18→v4.19（视觉分析前置检查增系统窗口识别条款）+ scenario_coverage_lint.py 增 anchor_policy（unanchored_negative_check 硬违规）+ checkpoint-rules.md 锚定规范小节 + stage2 门禁项 + fixtures S 组 +6 + SKILL/stage3 回灌**（产物格式零改动——注记只增判定消息上下文、lint 只拦新 run 生成期；回退路径：还原 llm_judge 两函数与接线块、prompts changelog 降回 2.7.6、基线条款移除并降回 v4.18、lint 删 anchor_policy 块即可，无数据/产物变更）。

**动机**（run-20261013-163359 ADAPT-SIZE-002-FOLD fail 误判，用户报案 2026-10-14）：折叠屏展开 md 断点用例唯一 fail 项「指示器圆点关闭」，evidence 称「顶部状态栏正下方、搜索框上方，水平居中排列 3 个灰色小圆点（直径约 8px），为 Swiper 默认指示器」（qwen3.7-plus，confidence 0.95）。三重证伪：①应用源码 `HomePageContent.ets` bannerBuilder 的 Swiper 明确 `.indicator(false)`；②布局树 Banner Swiper [50,509][2160,1696] 子树只有 2 完整图 + 2 边缘露出 + SwiperRightCapture，零指示器节点；③「圆点」真身 = `com.ohos.sceneboard` 系统胶囊窗口 **[955,0][1255,100]**（水平居中：屏宽 2210，胶囊中心 1105=屏幕正中），内含 Button + 3 个半透明灰（#7F696B71）Text glyph（19/50/19px）——judge 的位置描述与胶囊完全吻合、与 Banner 指示器位置（banner 底部 y≈1600+）完全不符。系统性佐证：同 run **12 张展开态（PORT）截图全部携带该胶囊**（每次 hostWindowId 不同，逐次新建系统窗口）、5 张折叠态全无；同 run ADAPT-SIZE-001/003-FOLD 截图同带胶囊但无指示器检查项 → 判 pass——检查项在，judge 全图猎圆点，撞上系统胶囊。要求溯源：decisions.json verificationPlan 的指示器只在 lg 条目（md 无），但 decisions proposal「indicator 保持关闭」全断点 + 域分册 size-layout.md 轮播行明确 md/lg indicator=false——**用例生成无错，判定误认**。三层根因：①检查项无空间锚定（复合检查点被逐意图拆分后「指示器圆点关闭」子句丢失 Banner 语境）；②系统窗口污染无标记（截屏整屏捕获，judge 不知哪些像素不属应用）；③判定未对照树（树内零指示器节点可机械反证）。

**变更**：
- **A（判定侧，机器注记通道）**：llm_judge.py 新增 `_system_overlay_hits`（截图内非应用窗口识别：根直接子节点 bundleName≠app_pkg 且无 abilityName = 系统/他应用窗口〔app_pkg 缺失走 abilityName 判别〕；跨帧聚合同 (bundle,bounds) 出现帧名；退化树 <10 节点/读取失败不构成证据，照 H-06 护栏；逃生阀 HYPIUM_SYSTEM_OVERLAY_NOTE=0，其余值含缺省=开）+ `_system_overlay_note`（数字链 + 证据排除指令：区域内视觉元素〔圆点/胶囊/图标/时钟/电量/信号〕不属被测应用、不得作为应用元素存在性/缺失/形态/数量证据；键盘弹起/状态栏避让类系统组件判据除外；应用元素证据须取自应用窗口区域）+ judge_case 一次计算全检测项注入（item 无关；A6 重判复用同 extra 同帧带入）。判定纪律：基线 agent_ux_health.md **v4.18→v4.19**（视觉分析前置检查增「系统/他应用窗口区域识别」条款）+ prompts 出口 **2.7.6→2.7.7**（changelog 记账），机械不否决、判定照检查项语义——H-06 B 通道同构。
- **B（生成侧，lint 硬违规）**：scenario_coverage_lint.py 新增 `_checkpoint_anchor_findings`（anchor_policy）——检查点/expected 的**子句**（，。；、分隔）命中负向存在性信号（无指示器/指示器[^，。；、]{0,8}关闭|隐藏|不显示|移除/无[^，。；、]{0,4}圆点）但同子句无容器锚点（Swiper/轮播/容器/banner/组件内/区域内/TabBar/导航栏/列表/网格）→ 硬违规 `unanchored_negative_check`，note 给锚定改写处方（「Banner 轮播容器内无指示器圆点」形态）。配套文档：checkpoint-rules.md 新增「负向存在性检查必须带容器锚点」小节（对照表）+ stage2-test-case-gen.md 质量门禁清单增项 + stage3 工具表行同步。
- **回灌**：SKILL.md（metadata/footer/llm_judge/scenario_coverage_lint 资产行）+ stage3-test-exec.md（工具表 + footer 3.3.30→3.3.31）。

**验证**：py_compile 通过；fixtures **25 断言全绿**（S 组 +6：状态栏+胶囊双命中且应用窗口排除/注记数字链+排除指令/无系统窗口零噪声/app_package 缺失走 abilityName/逃生阀 0=关/树缺失容错）；**真实数据验证**（run-20261013-163359 ADAPT-SIZE-002-FOLD 真实树+case.json）：胶囊 [955,0][1255,100]+状态栏 [0,0][2210,121] 双命中且应用窗口 com.xxx.xxx 排除、注记全文正确生成、真实 checkpoint「无指示器」与 expected「指示器圆点关闭」两条无锚子句均被 lint 拦截、锚定改写后放行；version_consistency_lint 通过（metadata=footer=CHANGELOG=v2.2.99｜prompts 2.7.7｜基线 v4.19）。

**影响评估**：①防患于前（锚定进子句）+ 兜底于后（注记进判定消息）成对——与 v2.2.98 登录流「提醒+归因」同构；②注记对无系统窗口的截图零噪声（无命中返回空串），对键盘弹起/状态栏避让类判据显式豁免不误伤；③lint 硬违规只对新 run 生成期生效，存量 run 不回改（旧裁决）；④H-06 判定侧函数/prompts 2.7.6 规则 6/基线 v4.18 条款零扰动（fixtures H 组 19 断言照绿）。

**未做**：①Swiper 指示器树内专项反证（组件类型词表维护成本高，注记已覆盖本事故族）挂账；②副本重判翻案类挂账——用户裁决 2026-10-14 全部撤销（见 v2.2.100 未做②）；③九项挂账（config.yaml key 轮换/mall 折叠态 sm 空档等）不变。

## v2.2.98（2026-10-14）——双变更同版本：①登录流模型简化（登录门禁可被静默跳过根治：1.5 双向化 + 时序钉死 + anonymous 启动探测 C 层 + device_gate --apply 硬前置，run-20261014-140931 回灌）②UX-H-06 悬浮元素豁免识别口径扩展（首帧跨帧对照 + 机器悬浮注记，run-20261013-163359 误判回灌）

> **双变更同版本**（①执行侧登录流重构 / ②判定侧修复）。**①登录流（6 代码 + 3 文档）**：hypium_lib（LoginStatePreempted 异常 / assert_anonymous_state / fail_case_login_state_preempted）/ llm_judge（LOGIN_PREEMPT_SKIP 短路 + login_state_preempted_cases 聚合）/ report_builder（徽章/聚合/指标卡三处展示）/ script_template（{{LOGIN_ANON_PREFLIGHT}} + except 分支）/ login_gate（--prompt 双向化 + _run_anonymous_case_count + --ensure/--anonymous-reset 降级手动）/ device_gate（find_login_receipt + --apply 硬前置 + selftest 41→44）+ stage3/SKILL/CHANGELOG 回灌（产物格式 **additive**：result.json 新键 login_state_preempted/receipt 新字段 direction/anonymous_cases 均向后兼容，存量 run 零回改；回退路径：还原六文件对应新增块、文档三节即可，无数据/产物变更）。**②判定侧修复，A（prompt 措辞）+ B（机器注记）双通道**：llm_judge.py 新增两函数一接线 / ux_judge_prompts.json 2.7.5→2.7.6 / agent_ux_health.md v4.17→v4.18（3 文件）+ fixtures H 组固化 + SKILL/stage3 回灌（产物格式零改动；回退路径：还原 llm_judge.py 两函数与接线块、prompts 规则 6 原文并降回 2.7.5、基线三处降回 v4.17 即可，无数据/产物变更）。

**动机**（run-20261013-163359 UX-HEALTH-HOME-001-FOLD-CLOSE H-06 fail 误判，用户报案确认）：回到顶部按钮 [855,2008][980,2133]（125×125 icon-only Image，树内零文本零 fixed 语义）压瀑布流商品卡底部（「时尚轻商务…」+¥188）被判「01_initial 底部悬浮按钮遮挡检查」fail（qwen3.7-plus，confidence 0.95）；**同判定 05_scroll_1~8 滚动帧检查全 pass——v4.2 豁免（v2.2.19 引入）在滚动帧生效、首帧漏**。三层根因：①识别判据绑死「多张滚动截图对照」，01_initial 上的检查无对照通道可用（11 张图同一请求内本可跨帧对照）；②icon-only Image 无语义抓手，单帧目视难辨悬浮按钮 vs 内容贴片；③边界①「固定交互控件」被泛化——滚动商品卡「交互区不可点」套进例外（reason 原话以不可点为由定罪）。

**变更**：
- **B（机器注记，llm_judge.py）**：新增 `_h06_floating_hits`（跨稳态帧几何识别）——候选 = Image/Button、两维 ≤HYPIUM_H06_FLOAT_MAX（默认 160px；**逃生阀 0=关闭、非法值回退默认**，照 H06_NAV_GUARD 先例）、非 TabBar/BottomBar 后代（底栏内部重叠归判据 B）；跨帧证明 = 同 bounds 出现于 ≥2 棵稳态树（01_initial/01_after_swipe/05_scroll 前缀，弹窗/键盘帧排除）**且存在内容差异帧对**（两帧全树 rect 多重集不同——防「页面根本没滚、全页静态」时全部小图标被误标悬浮）+ 帧序列含 ≥1 滚动尝试帧（纯静态截图堆无滚动语义不触发）+ 退化树护栏（<10 节点不构成证据）；新增 `_h06_floating_note`（注记注入 judge_case extra，判据 B 同构）——跨帧恒定数字链 + 豁免复核指令（目视确认悬浮身份 → 压滚动内容〔含可交互卡片/文字/价格〕按规则 6 豁免判 pass；仍判边界=压固定交互控件/自身被裁切照旧）+「未复核=未完成检查」；**机器不否决 LLM、目视终审；A6 重判复用同 extra 注记同帧带入**。
- **A（prompt 措辞，ux_judge_prompts.json 2.7.5→2.7.6，changelog 置顶 +1）**：UX-H-06 规则 6 识别判据改「**任意跨帧对照**」——不限于滚动截图之间，首帧 01_initial 与任一滚动帧对照位置恒定即识别；带【悬浮元素复核（机器注记）】数字链须按注记复核确认；边界①收紧 = 固定交互控件**是不随滚动移动的常驻控件**（TabBar/固定底栏/常驻输入框），**滚动内容即使可交互（商品卡片/文字/价格/链接）被悬浮压盖属豁免范围，不得以「不可点/交互受阻」为由判遮挡**（附本案回灌实证）。
- **基线 agent_ux_health.md v4.17→v4.18**：头部版本行（prompts 2.7.6 联动）+ 判定标准 6 + 「悬浮元素」定义两处同步（识别方法补「含首帧 vs 滚动帧」、豁免范围补「可交互 ≠ 固定交互控件」）。
- **fixtures 固化（evals/judge-fixtures/test_judge_fixtures.py H 组 +6 断言）**：合成双帧复刻本案签名——命中唯一性（跨帧恒定 125×125 Image 且仅它，TabBar 内图标豁免排除）/注记格式（数字链+豁免指令）/非 H-06 不注入/静态帧对（内容零变化）不触发/单帧不触发/逃生阀 0=关。

**验证**：py_compile 通过；fixtures 全绿（19 断言）；**真机重判翻案**（case 副本 `--items UX-H-06`，其余项断点续传零 LLM）：H-06 **fail→pass**，新增专项 check「悬浮元素合规性复核」pass，evidence 引机器注记数字链原文「Image bounds=[855,2008][980,2133]在01_initial/05_scroll_1/05_scroll_8中屏幕坐标恒定，确认为悬浮元素；其仅覆盖滚动列表内容（商品图），未遮挡底部TabBar（y≥2207）或其他固定交互控件，符合规则6豁免条件」——机器注记进链、LLM 按新口径豁免的机制闭环实证；H-03 overflow_risk 维持原判不在本次范围（v2.2.94 口径已另行处理）。

**动机二（登录门禁可被静默跳过，run-20261014-140931 实证，用户裁决 2026-10-14「登录流模型简化」）**：canonical 时序把 1.5 装后登录提醒门设计为「软窗口」——依赖 agent 自觉在 app_meta 与 3-0 之间调用，而 id-spec login 节实际编写迟于设备摸底探查（源码走读/首启权限清理/空态探测），提醒门被挤到探查之后乃至跳过，用户全程不知情（本案 Notes app 无登录能力，损伤为零，但结构性缺口成立——Mall 类应用整批 loginState=loggedIn 用例将走 login_wall fail 链而不必用户知情）。用户裁决定性：**登录/不登录都是用户行为**——skill 的职责是把「需要用户做什么」如实提醒到位（双向：该登录提醒登录/该匿名提醒保持未登录）+ 不可达时如实归因，而不是替用户保证登录态。据此 run 级置态层（4c --ensure 前置硬门禁 / --anonymous-reset 批前置）退役，防患于前（双向提醒+时序钉死+机械前置）与兜底于后（惰性治理+启动探测+fail 归因）成对。

**变更二（登录流重构，6 代码 + 3 文档）**：
- **login_gate.py --prompt 双向化（A 层）**：新增 `_run_anonymous_case_count`（--run-dir 扫 cases/*/case.json 的 loginState，@扇出实例只数 base 防虚胀；无 cases/ 回退 02-test-cases.json）→ run 无 anonymous 用例（缺省）**行为与 v2.2.93 完全不变**（已登录秒过/anonymous 提醒登录→确认即放行，用户自担）；run 含 anonymous 用例（检测目标=登录墙/未登录态 UI）——已未登录 → 「目标有效」秒过；已登录 → 提醒「保持未登录（退出登录）」→ 确认即放行（对称自担）；receipt 增 direction/anonymous_cases 字段（additive）；--ensure/--anonymous-reset 退出 canonical 降级为手动补态/诊断命令（docstring/help/stage3 注记，代码全保留——撞墙批重跑前置态/治理链排查/旧 run 续跑）；selftest +3（计数缺失路/@扇出只数 base/02 回退）。
- **hypium_lib.py C 层兜底**：新增 `LoginStatePreempted` 异常 + `HypiumCaseRunner.assert_anonymous_state(anonymous_markers, logged_in_anchor, trigger_desc)`（dump_tree → classify_login_state；logged_in 首判后 2s 复测防半渲染假阳；logged_in → fail 归因落盘 + raise；anonymous/unknown 放行不猜测；树 dump 失败放行）+ `fail_case_login_state_preempted`（镜像 fail_case_login_wall：execution_status=executed / total=1 failed=1 / login_state_preempted 键 / __login_state_preempted__ 归因行 / login_preempt_fail 取证截图 / advice 引 1.5 receipt 与手动 --anonymous-reset 建议 / tokens 全 0 / 一次性 + 防覆写护栏——与 login_wall 方向对称、记账一致：一个是该登录没登录，一个是该匿名没匿名）。
- **script_template.py**：新增 `{{LOGIN_ANON_PREFLIGHT}}` 占位符（start_app 后 navigate 前；anonymous → 生成器物化 id-spec login trigger 链〔同 navigate() 风格真实 runner 调用〕 + assert_anonymous_state + start_app 冷启复位；loggedIn → 空注释留痕）+ import 行加 LoginStatePreempted + except 分支打印 CASE_PREEMPTED（归因已落盘不重试不修复——用户行为非脚本态）+ docstring 生成约定 8 重写 + 占位符清单行同步。
- **llm_judge.py**：prev 短路链新增 `login_state_preempted` → LOGIN_PREEMPT_SKIP（零 LLM 原样保留，防覆写，与 LOGIN_WALL_SKIP 同模式——执行归因非判定条款，无需动 agent_ux_health 基线）+ collect_run_report 新增 login_preempted 计数与 login_state_preempted_cases 键 + run 级汇总打印两处（流式刷新/收尾）增条件段。
- **report_builder.py**：login_preempt_n 聚合 + per-case 徽章（「已登录致检测目标消失·fail·计入分母·anonymous 启动探测」）+ 指标卡条件段（与 login_wall_n 同构三处）。
- **device_gate.py --apply 硬前置（机械兜底）**：新增 `find_login_receipt`（两路查找：run 根 login-receipt.json〔mall 先例 --workdir 指到 run 根〕/login-gate/login-receipt.json〔SKILL/stage3 1.5 示例〕）+ `_print_receipt_gate`——--apply 缺席 = DEVICE_GATE_FAIL rc=1（处方提示先跑 login_gate --prompt --run-dir）；dry-run WARN 不阻断；--devices-json 离线复盘同受检查（4b 时序在 4c 之前 → receipt 只能源于 1.5，语义自洽；历史 run 均有 receipt 不误伤）；selftest 41→44（+3 receipt 定位断言）。
- **文档回灌**：stage3-test-exec.md——步骤 1.5 重写（时序钉死：id-spec login 节 app_meta 后立即写/登录门前禁插探索性设备操作/4b 硬前置提及/双向提醒四象限）+ 4c 重写（run 级置态层退役/--ensure/--anonymous-reset 标注手动/C 层机制/排序=纯排序非门/已接受代价）+ 5b④ 改写（归因链自洽无需人工复核动作，state 复核+--ensure 补态降级手动补救路径）+ 工具表 login_gate 行/意图映射表登录族行/login_policy 注记/设计动机段 v2.2.98 注记 + 文末版本 footer 3.3.29→3.3.30；SKILL.md 资产表 3 行（script_template 三占位符/device_gate 硬前置+44/login_gate 模型简化）+ footer 双变更；scenario_coverage_lint --ensure 措辞轻同步（检查逻辑零改动）。

**验证二**：py_compile ×6 通过；device_gate --selftest 44/44（+3）；login_gate --selftest 全绿（+3）；version_consistency_lint 通过（metadata == CHANGELOG 顶条目 == footer，均 2.2.98 不变即过）；judge-fixtures 19 断言全绿（判定侧零扰动——短路在 prev 复用链，fixtures 输入不含新键不触发）；离线 E2E（temp run 目录 + devices.json）：无 receipt --apply → rc=1 DEVICE_GATE_FAIL、补写 receipt → 放行。

**影响评估与已接受代价（变更二）**：①canonical 登录流 = 1.5 双向提醒门 + per-case 撞墙惰性治理 + anonymous 启动探测 + fail 归因（「未登录受阻」/「已登录致检测目标消失」两方向对称、均 fail 计入分母、03/04 报告单列）——登录是用户行为，skill 只承诺「提醒到位 + 归因如实」，不再承诺「保证登录态」；②**已接受代价（用户裁决）**：一键登录不可用（设备华为帐号未登录）时整批 loggedIn 用例逐例撞墙 fail（每条有归因、报告单列），不再有 --ensure 批入口一次发现；③存量 run 零回改（result.json 新键/receipt 新字段均 additive，旧产物照常解析——存量 run 不回改旧裁决不变）；④本案 Notes1.0.5 无登录能力（无 login 节 → LOGIN_NOT_APPLICABLE 照落 receipt、4b 前置认可）+ 72 用例无 anonymous → C 层 preflight 零触发，阶段 3 续跑无影响。

**未做（变更二）**：①九项挂账不变（config.yaml key 轮换/mall 折叠态 sm 空档/备份目录去留等，另行裁决）；②receipt 的 anonymous_cases 与实际 anonymous 用例数一致性审计暂不做——1.5 是提醒门不是数据门；③--pre-exec（v2.2.77 三选）语义未动；④id_probe --verify 退役先例之外不再动其余 v2.2.7x 工具。

## v2.2.97（2026-10-14）——执行侧探测 subprocess UTF-8 显式化（Windows GBK 丢营销名字段，Mate X5 典藏版误判 phone 修复）

> 纯执行侧探测工具修复，**5 文件 7 处 subprocess 调用补 `encoding="utf-8", errors="replace"`**（判定链路/判据文档/基线 v4.17/prompts 库 2.7.5/产物格式零改动；回退路径：还原 5 文件对应调用块即可，无数据/产物变更；同步 SKILL.md 版本+资产表 3 行+footer 共 5 处）。

**动机**（用户裁决 2026-10-14，Notes1.0.5 run-20261014-140931 spec_device_confirm 预览实证）：在线设备 2LT0123615000133 实为折叠屏（`param get const.product.name` = "HUAWEI Mate X5 典藏版"），被误判为 phone。逐层定位：`device_gate.py _hdc_shell()`（L245-246）与 `hdc list targets`（L324-325）`text=True` 未指定 encoding → Windows 默认 GBK 解码 hdc 的 UTF-8 输出 → 读线程 UnicodeDecodeError（'gbk' codec can't decode byte 0x88）→ **name 字段整个丢失**（model=ALT-AL10 纯 ASCII 幸存）→ 折叠家族关键词规则（name/model 含 "mate x" → foldable）无从命中 → `const.product.devicetype` 恰报 "phone"（折叠屏系统侧本就报 phone）→ 落兜底误判。分类规则本身无误（营销名通道正是为无 fold 词 devicetype 设计），纯属探测管道编码缺陷。全链路审计 assets/**.py 后同类缺陷共 7 处，用户裁决「修 skill 确保后续不会再出现」。

**变更**（7 处统一补 `encoding="utf-8", errors="replace"`；hypium_lib 2 处原已有 errors="replace" 仅补 encoding——GBK+replace 不崩但中文乱码，同为受害面）：
- `device_gate.py _hdc_shell()`——**主犯**：param get 营销名中文崩解码丢字段
- `device_gate.py probe_devices()`——hdc list targets
- `device_coverage.py hdc_list()`——hdc list targets
- `exec_worker.py`——llm_judge.py 子进程（判定摘要含中文同为受害面）
- `hypium_lib.py` hdc shell 通用通道（probe_forms 等复用）
- `hypium_lib.py` aa dump -l 前台应用名通道
- `probe_forms.py read_density()`——hidumper RenderService screen

**验证**（修复后**无 PYTHONUTF8** 环境回归）：同机 2LT0123615000133 正确识别 `HUAWEI Mate X5 典藏版  foldable/standard ← 覆盖 foldable`，UnicodeDecodeError 消失；修复前曾以 `PYTHONUTF8=1`（PEP 540）旁路先行验证根因唯一。另证 mall run-20261012-112210 不受影响（编排日志/产物全目录无本机 SN，其 foldable 用例由已标定 X5 22N0223A17012182 执行，见 device-registry.json form_tables 双机标定记录）。

**影响评估**：7 处均在执行侧探测链（阶段 3 device_gate per-case 门禁/parallel_exec/exec_worker 判定子进程/阶段 1-2 的 spec_device_confirm 探测），不修则含中文营销名的设备（典藏版/旗舰版等华为后缀常见）将持续误判 → 折叠/平板形态门禁全量 skip（硬阻塞）。探测为运行时行为不落历史产物，存量 run 零影响、无需回改。

**未做**：①「验证点字面义判定指引」原 v2.2.97 候选顺延 v2.2.98 候选（版本号被本次占用）；② device-registry.json 不补 2LT0123615000133 SN 注册（关键词通道修复后自然命中 foldable/standard，SN 注册表保留模拟器口径职责不变）；③ 其余 subprocess 调用（app_meta.py 等 text=True 且已带 encoding 的 4 处）本已合规，未动。

## v2.2.96（2026-10-14）——04 报告整页四部布局重构（设计穿刺 v2 验收模板转正 + 方向支持矩阵退役）

> 出口渲染层重构，**report_builder.py 单文件代码改动**（判定链路/判据文档/llm_judge/hypium_lib 零改动；回退路径：还原 report_builder.py 全文件即可——数据产物零变更，旧 run 重跑即恢复旧版式；同步回退 SKILL.md 版本/两表行/footer 共 4 处）。

**动机**（用户裁决 2026-10-14）：run-20261012-112210 的 04-ux-report.html 设计穿刺 v2（左栏四部导航 + 执行结果状态表 + 问题用例双卡锚跳明细）验收通过，转正为正式出口模板；「报告中穿刺的内容和其他与报告内容无关的全部删除」——穿刺临时注记（header 追加文本/侧栏 footer 判定模型·穿刺版本·矩阵移除三行）不进模板。

**变更**（全部集中在 assets/hypium/report_builder.py，自穿刺脚本 puncture_report_design_v2.py 同源移植）：
- 布局：单栏 wrap → `<div class="layout">` = 左栏 aside.sidebar（232px sticky + scrollspy 滚动高亮，≤960px 折叠为顶部横条）+ main.wrap
- 四部分区标题与锚链：一 总览（指标卡）/ 二 执行结果 / 三 问题用例明细 / 四 全部用例明细
- nav 药丸堆（154 链接平铺）退役 → 执行结果两段状态表（ADAPT / UX-HEALTH 各 success·通过 / fail·问题 / skip·跳过 三列：列头计数、表头徽章三态计数、药丸按状态着色跳用例区段；gated/blocked 归 skip 列）
- 问题用例单卡拆双卡（ADAPT / UX-HEALTH 问题用例，数字 `<a class="jump">` 锚跳明细表，含中断待重判计数）
- 新增两张四列问题明细表：用例ID（行内跳用例区段）/ 用例名称（case.json title）/ 失败原因（issues 证据块优先——render_issue 复用含截图相对路径链接；无块回退 reason 文本 >200 字截断+title 悬浮全文；中断态用例〔fail 徽章 0 失败行〕琥珀注记）/ 关联 issueID（02-test-cases.json adaptTestCases.issueId / uxHealthTestCases.issueIds 映射，缺失显示 —，02 缺失不致命）
- 方向支持矩阵（v2.2.47）从 04 出口退役：build_orientation_matrix 函数 + 调用 + collect_case form_tag/form_class 字段 + nav.cases CSS 全量移除（数据源 case.json formTag / captures device_state 产物不动，仅不再渲染）
- 空态护栏：0 问题用例时明细表出「无问题用例」占位行（侧栏/双卡锚链恒有效）；02-test-cases.json 缺失时 issueID 列出 —
- scrollspy JS 并入 JS 常量（四部锚链滚动高亮）

**影响评估**：纯渲染层——result.json/03 JSON/judgments 判定数据零改动；新 run 与旧 run 重跑 report_builder 均出新版式；既有 04 文件不被覆写（不主动重跑不触发）。验证样本：run-20261012-112210 重判后新态（qwen3.7-plus / 83.1% / ADAPT fail 7 / UX-HEALTH fail 31）结构断言 42/42 全绿（标签平衡/四部+二级锚唯一/154 药丸=154 区段/明细表行数=b-fail 分账/issueID 映射抽查/悬空锚点 0/穿刺与矩阵字样 0 残留）。

**未做**：①v2.2.96 版本号被本次占用——验证点字面义判定指引（原 v2.2.96 候选）顺延 v2.2.97 候选。②存量 run 的 04 不回改（run-20261012-112210 穿刺样本保留原样，重生成需显式指令；验证产物在临时目录 04-ux-report-v2-template.html）。③v2.2.86 fabricated-geometry 审计触发线沿 v2.2.89 先例不随调。④skill 目录名 v2.2.95 → v2.2.96 重命名沿出包惯例待用户裁决。

**回归**：py_compile + 生成样本 42 断言 + version_consistency_lint（三方对账 v2.2.96/基线 v4.17/库 2.7.5）+ judge-fixtures 14 断言（判定链路零关联）。

## v2.2.95（2026-10-13）——UX-H-01 断点分档阈值收紧（居中各侧独立对照 sm 5%/md 10%/lg·xl 20%）

> 判据文档修订，**零代码改动**（回退路径：还原 agent_ux_health.md v4.17→v4.16 四处〔L3 头部版本行/判定标准节头注记/规则二数值与注记/L437 版本演进 v4.17 段〕+ ux_judge_prompts.json 2.7.5→2.7.4〔version + UX-H-01 规则二段 + history 删 2.7.5 条目〕+ test-cases-template.json 3 处 checkpoint + case-format-guide.md 模板行 + verification-rules.md 阈值差异表 UX-H-01 行 + SKILL.md 版本/两资产行/footer——七文档回退）；llm_judge/hypium_lib 零改动。

**动机**（用户裁决 2026-10-13）：v4.15 断点分档对居中限宽合法设计的容忍过宽——居中各侧独立对照阈值收紧一半：sm 10%→5%、md 20%→10%、lg·xl 40%→20%。「居中限宽在 md/lg 本为合法设计」保留（分档维度本身不变），仅容忍度减半；对称性规则（左右差 >3% 屏宽且非分屏判 fail）、弹窗页 skip 豁免、断点定档换算（display_width+density→vp，形态速查兜底）、数值先行九环数字链均不变。

**变更**（基线先行）：
- 基线 agent_ux_health.md v4.16→v4.17：L3 头部版本行 + 规则二分档数值与 v4.17 注记 + 判定标准节头注记 + L437 版本演进补 v4.17 段
- prompts 库 ux_judge_prompts.json 2.7.4→2.7.5：UX-H-01 规则二节头注记 + 分档数值同步 + history 追加 2.7.5 条目（history 缺 2.7.4 条目沿 v2.2.94 现状，2.7.4 演进见 CHANGELOG v2.2.94）
- test-cases-template.json：3 处 UX-HEALTH 静态检测 checkpoint 分档数值同步（sm 5%/md 10%/lg·xl 20%）
- references/case-format-guide.md：静态检测模板行分档数值同步
- references/verification-rules.md：阈值差异表 UX-H-01 行同步（ADAPT 侧合计 >10% 条款零改动——物理隔离）
- SKILL.md：metadata 2.2.95 + 基线资产行 v4.17/分档数值 + prompts 资产行 2.7.3→2.7.5（补 v2.2.94 漏回写，并补 overflow 终审注记）+ footer 116 条/最新段前插

**影响评估**：收紧后各侧 10%-20% 的边际居中布局开始翻 fail——run-20261012-112210 ORDERSUBMIT-008 确认订单页 TAB-LAND GridCol 居中各侧 17.6% < lg·xl 20% 仍 pass（余量 2.4pp）；TAB-PORT 各侧 ~18% 若定档 md（新 10%）则翻 fail（定档取决于 density）；MINE-009 同故障双形态仍双 fail（sm 25.7%>5%、md 38.2%>10%）。存量 run 判定不回改。

**未做**（挂账，沿 v2.2.89 先例）：①v2.2.86 fabricated-geometry 审计触发线（留白声称 >10% 启发式）未随分档阈值调整——收紧后 sm/md 档合法 fail（各侧 5%-10%）不在其审计覆盖内，语义进一步漂移；调整需动 llm_judge.py 代码，另行裁决。②references/UX-base/agent_liubai.md 等 per-item 旧变体仍为 v4.9 合计 10% 旧口径（v2.2.89 起即不同步、正常执行流程不读），沿白名单纪律不改。

**回归**：version_consistency_lint（三方对账 v2.2.95/基线 v4.17/库 2.7.5；目录名滞后软告警沿旧）+ judge-fixtures 14 断言（分档条款零 fixture 依赖）。

## v2.2.94（2026-10-13）——overflow_risk 标记复核终判口径修订（目视证据终审，推算降格复核线索）

> 判据 + 注入文案修订（**含 llm_judge.py 注入文案 1 处代码改动**，判定调度逻辑零改动）。
> 回退路径：基线 v4.16→v4.15 三段（版本行/标题行/终判口径段）+ prompts 库 2.7.4→2.7.3
> （version + UX-H-06 段1尾部 + 段2复核条款回升格条款）+ llm_judge.py 注入文案一段 +
> SKILL.md 版本/资产行/footer 回 v2.2.93（五文档回退）。

**动机**（用户回灌 run-20261012-112210 CATEGORY-003-TAB-LAND UX-H-03 fail 误报 +
裁决「规范没有相关内容而截图无问题应不算问题」）：截图目视商品标题渲染为 2 行
「时尚轻商务系列针织打底/纯羊毛内搭」完整显示、无压盖无截断，按 v4.10 出口条款
「推算溢出量 136px > gap 12px」判 fail。三层根因：①**出口越权定罪**——fail 不等式
（溢出量 > gap → fail，截图无压盖也 fail）只存在于两处出口（prompts 库 UX-H-06
升格条款 + llm_judge 注入文案），基线 v4.6 注记原文只写「目视复核…重叠即按判定
标准 2 定性」，无任何推算 fail 条件；②**推算系统性高估**——估字号 ≈ 槽高 × 0.8 的
单行槽假设对 60-90px 多行矮槽失真（该 case 80px 槽实际 2 行 × 34px 字号完整渲染，
推算按 64px 字号估 3 行，溢出量纯虚高）；③**与既有模式不一致**——四类标记中
img_ratio_risk/flush_sb/flat_slot 均目视终审，唯 overflow_risk 数学推算单独定罪；
v2.2.66 出生事故（HOME-001）截图实际存在真实压盖，目视复核本可捕获——「截图看似
无压盖仍 fail」是对该次漏检的过度矫正（与 v4.9 豁免禁令矫枉过正同型，v2.2.89
刚退役过一轮）。

**变更**（用户裁决：两分支目视终审 + 单 case 重判验证）：
1. **基线 v4.15→v4.16**（agent_ux_health.md）：「文本溢出风险注记」节（v4.6）原文
   「目视复核定性」语义保持，追加**终判口径段**——两分支：① 目视存在压盖（字形与
   下方元素视觉重叠）或截断证据（省略号吞内容、行尾戛然而止、半字）→ 判 fail 附
   推算链；② 目视无压盖且文字完整渲染（行数完整、无内容丢失）→ 判 pass，推算数值
   链与目视结论照记（如「推算溢出 136px，实际渲染 2 行完整容纳」）。**推算溢出量 >
   gap 本身不单独构成 fail 依据**（降格为复核线索与留痕）+ 高估实证入册 + v4.10-
   v4.15 出口越权条款退役说明（打标启发式 v2.2.66 与清单点名纪律 v2.2.71 明确不变）。
2. **prompts 库 2.7.3→2.7.4**（ux_judge_prompts.json，CRLF 字节级 replace 三处，
   双重验证〔解析态 + 字节态唯一命中〕）：version；UX-H-06「文本溢出风险标记」段尾
   ——「重叠即按规则 2 判」升为两分支目视终审表述；「overflow_risk 升格条款
   （v4.10）」整段重写为「复核条款（v4.10 → v4.16 终判口径修订）」——推算为线索
   非终判、两分支终判、高估实证、删除「本条款优先级高于其他目视复核规则」（新口径
   即目视复核，无优先级凌驾）；清单点名纪律原文保留。
3. **llm_judge.py 注入文案 1 处**（标记节点专项清单 overflow 推算段）：同步两分支
   目视终审（「截图看似无压盖 = 渲染层 clip 仍属固定矮槽布局缺陷判 fail」措辞退役）；
   flush_sb/flat_slot/img_ratio_risk 段零改动。
4. **SKILL.md**：metadata 2.2.94 + footer 115 条 + 最新段前插 v2.2.94 摘要 +
   资产行基线 v4.16 + 现行关键口径增 overflow 终审一句。

**零改动**：打标启发式 `_overflow_risk_marker`（v2.2.66，HOME-001 真实压盖防线
保留——标记照打、复核照做、留痕照记，只改终判）、清单点名纪律（v2.2.71）、
flush_sb/flat_slot/img_ratio_risk 三类标记条款、judge-fixtures 断言面（全在打标
函数与图例，终判文案不涉）。

**存量与验证**：存量 run 旧判维持原判不改写历史；**单 case 重判验证**（用户裁决）：
run-20261012-112210 CATEGORY-003-TAB-LAND `--case-dir + --items UX-H-03` 单项重判，
重判前备份（judgments/ + result.json + 03 报告 → run 根 pre_v2.2.94_rejudge_backup/——
沿袭 pre_v2.2.88 命名惯例；v2.2.88 重判无备份靠 03 报告救回的教训）。回归链：
version_consistency_lint（v2.2.94 三处对齐 + 基线 v4.16 + 库 2.7.4）+ judge-fixtures
14/14 + 三处生效面旧语义残留扫描（「溢出量 > gap → 字形必然压盖」「固定矮槽装大字」
「优先级高于其他目视复核」零命中，CHANGELOG 历史条目白名单）。


## v2.2.93（2026-10-13）——装后登录提醒门 + 未登录受阻 fail 归因

> 流程门禁 + 判定归因双链；改动=login_gate.py（--prompt 新模式）/ hypium_lib.py
> （fail_case_login_wall + 挂起-可撤销三挂点）/ llm_judge.py（短路协议 + 聚合计数 +
> --case-dir 防御取键）/ report_builder.py（归因三处显示）+ stage3 文档步骤 1.5 与
> 归因节 + SKILL.md 版本。回退路径：还原四 py 各自上一版 + stage3 文档 + SKILL.md
> 版本回 v2.2.92（无新文件、无既有产物格式破坏——login_wall 为新增键，旧产物零影响）。

**动机**（用户两项裁决 2026-10-13：①确认即放行——确认后未登录属用户自担行为；
②登录墙受阻计 **fail 进通过率分母**）：用户要求在阶段 3 环境准备安装 app 后加一个
控制台提醒用户登录的流程，用户确认后继续；且后续用例若因未登录导致页面未达、一键
登录治理也未成功，报告须显式归因「因未登录未通过」。时序依据=本版前置真机穿刺实证
（Pura X Max / fitness.1.xxxxxx 四阶段）：顶装 `install -r` 重装**登录态保留**（华为
用户/隐私同意/引导跳过全保留）；`bm uninstall -n` 复位重装**登录丢失**——登录放在
3-0 重建重装之前即可全程受用，canonical 时序安全。

**变更**：
1. **步骤 1.5 装后登录提醒门**（login_gate.py `--prompt`，app_meta 装后、3-0 前）：
   - 探测登录态（复用 trigger 树分类）→ 已登录**秒过无感**（receipt confirmed_by=auto）；
   - anonymous → 控制台提醒「请在设备完成 app 登录」（含顶装保登录态说明与不登录
     的归因后果）→ 用户确认：tty `input`（回车/y；伪 tty EOFError 视同非交互）；
     agent 会话两段式——先跑出提醒 **rc=2**，用户确认后带 `--confirm` 重跑；
   - **确认即放行**（用户裁决）：不复测阻断——确认时留痕复测一次（state_at_confirm）
     落 login-receipt.json（mode=prompt），供下游 login_wall 归因 advice 引用对账；
   - 无 login 节/method=none → LOGIN_NOT_APPLICABLE rc=0 跳过（现有语义）。
2. **未登录受阻归因链**（fail·计入分母，与 blocked/page_mismatch 不进分母严格区分）：
   - hypium_lib `fail_case_login_wall(reason, wall_words)`：result.json 落
     execution_status=executed、total=1/failed=1、`login_wall` 归因键、
     `__login_wall__` 归因行（item_name=未登录受阻（fail·计入分母）、advice 引装后门
     receipt）+ login_wall_fail 取证截图 + interrupted/page_mismatch 补 0 对齐判定
     summary 形态；防覆写护栏（已有 total 拒绝覆盖）+ 一次性护栏；
   - **挂起-可撤销**三挂点（防假归因关键设计）：verify_page 墙词命中（去登录/一键
     登录/请先登录/华为账号一键登录）记 `_login_wall_pending`（**不立即落盘**——
     preconditions 检测期撞墙、随后治理成功并 verify 通过的用例会被假 fail）；任何
     verify_page 通过 → LOGIN_WALL_RECOVERED 撤销挂起；navigate_to login_handler
     成功撤销/终态墙兜底挂起；`runner.close()` 收口——挂起仍未决才落 fail（归因
     落盘异常不阻断收尾）；
   - llm_judge **短路协议**：judge_case 入口 total + login_wall 键 → LOGIN_WALL_SKIP
     零 LLM 原样保留（登录墙下证据对判据无效，判定只有噪声；防覆写）；
     --case-dir 调试打印改防御式取键（短路返回执行侧 summary 无 judge 机内计数键，
     严格取键崩——回灌加固）；collect_run_report 增 `login_wall_cases`（已含在
     executed/failed，纯归因单列）+ run 级打印两处；
   - report_builder：报告头部指标「未登录受阻 N 例计 fail 进分母（用户装后门确认
     自担——证据 login-receipt state_at_confirm）」+ 用例 meta 徽章 + 归因 item 行
     三处显示。
3. **文档**：stage3-test-exec.md 环境准备树增步骤 1.5 + 登录节增「未登录受阻归因」
   块（footer v3.3.27 → v3.3.28）；SKILL.md 版本 2.2.92 → 2.2.93（114 条）。

**验证**：login_gate --selftest +1 断言（prompt 不适用路 rc/receipt 契约）全绿；
四文件 py_compile 绿；真机 E2E 四链全绿——①--prompt 非交互：提醒 + rc=2 两段式；
②--prompt --confirm（未登录仍确认）：LOGIN_PROMPT_CONFIRMED state_at_confirm=
anonymous rc=0 receipt 契约完整；③归因主链：墙命中（去登录/一键登录）→ 挂起 →
close 收口 LOGIN_WALL_FAIL_FILED → llm_judge --case-dir LOGIN_WALL_SKIP 零 LLM
failed=1 rc=0 → collect_run_report login_wall_cases=1、executed=1、通过率 0%（分母
含）→ 04 报告三处归因显示；④撤销护栏：墙 → v2.2.91 探索循环治理登录成功（explore
ok=True）→ 重走导航 verify 通过 → LOGIN_WALL_RECOVERED 撤销 → close 零落盘（无假
归因）。

## v2.2.92（2026-10-13）——spec 设备覆盖确认门（阶段1→2 用户确认 + 阶段2 硬门禁）

> 流程门禁新增；改动=新增 `assets/hypium/spec_device_confirm.py` 单文件 + stage1/stage2
> 文档两处 + SKILL.md 版本。回退路径：删该文件 + 还原两文档 + SKILL.md 版本回 v2.2.91。

**动机**（用户裁决 2026-10-13，三项设计裁决：硬门禁/缺口允许继续/预览+确认两段）：
v5.3 起 ADAPT/UX-HEALTH 按 targetForms 声明生成用例（不依赖在线设备），无在线设备的
类型在阶段 3 device_gate 全量 skip 不进分母——skip 语义正确，但「整类设备缺席」信息
要到阶段 3 闸门才暴露，用户对本次检测的设备预期对齐得太晚。用户要求在 spec 落盘后
立即告知：本次生成的检测结果涉及哪些设备类型、当前连接哪些设备、缺口是什么，控制台
打印交用户确认是否继续。

**变更**：
1. **spec_device_confirm.py 新增**（设备口径与 device_gate 完全同源，复用
   probe_devices() 零重复探测逻辑）：
   - **预览**（默认模式）：逐点遍历 testPoints 的 `verificationPlan[].form` ∪
     `targetForms` 求设备类型全集（ADAPT 点主源前者、UX-HEALTH 点主源后者，并集双
     兼容；id 键 pointId/id 双兼容——真实 spec 用 pointId 回灌）；与
     summary.deviceTypeCoverage 交叉校验，不一致 WARN 以逐点为准，旧版 spec 无该节
     降级单条提示；在线设备打印 SN/营销名|型号/class/fold_family + 覆盖标记，unknown
     分类不猜测不参与判定；覆盖矩阵三态——OK / PARTIAL（foldable 仅 small/unresolved
     家族在场：不参与家族扇出，fold 用例将全量 skip）/ MISS（N 个测试点将全量 skip
     不进分母）。
   - **确认两段式**：tty 直跑预览后 input y/N（EOFError/伪 tty 视同非交互——加固
     回灌）；agent 非交互终端先跑预览交用户、确认后 `--confirm` 落
     spec-device-confirm.json receipt（involved / online_devices / gaps / spec
     sha256 / confirmed_by）；缺口允许继续（用户裁决）——留痕不阻断，对应类型阶段 3
     自然 skip，对齐 v5.3 按声明生成的哲学。
   - **阶段 2 前置硬门禁**（`--check`）：校验 receipt 存在 + spec sha256 指纹一致；
     missing / stale（spec 已变更未重新确认）/ corrupt → rc=1 阻断用例生成（指纹
     校验防「改了 spec 不重新确认」的静默失效）。
   - `--selftest`：7 组离线断言（解析全集/交叉校验双差异/旧版降级/OK-PARTIAL-MISS
     矩阵含 fold 家族语义/receipt 回路 missing-stale-corrupt），不碰 hdc。
2. **stage1-test-spec-gen.md**：新增步骤 6「设备覆盖确认门」（v1.7.0 footer）——
   spec 落盘后立即执行的预览/确认/缺口语义/receipt 说明。
3. **stage2-test-case-gen.md**：输入输出节后新增「前置硬门禁：spec 设备确认
   receipt」条款（v3.3.1 footer）——02 生成前 --check 必过，SPEC_CONFIRM_FAIL 停止
   阶段 2；缺口不阻断（已留痕）。

**验证**：selftest 7 组断言全绿 + py_compile；真机 E2E（Pura X Max SN
6HQ0226213000064 在线 + ExerciseAndFitness run-20261009-171131 真实 spec）：预览
正确输出 phone(20点)/foldable(20点) × 1 台在线 foldable/wide ← 覆盖 foldable、
phone MISS 20 点；--confirm 落 receipt（gaps=[phone MISS]）；--check rc=0；spec
追加一字节后 --check rc=1 stale——指纹防篡改语义成立。

## v2.2.91（2026-10-13）——一键登录弹窗通用探索循环（取消→确定交替×4）+ 登录三段链两处既有缺陷收口

> 登录治理健壮性修订；改动集中 `assets/hypium/hypium_lib.py`（探索循环 + scan 两处
> 门）与 `login_gate.py`（receipt 增明细）两文件，判定侧零涉及。回退路径：还原两
> 文件 + SKILL.md 版本回 v2.2.90（metadata/footer/本条目）。

**动机**（用户裁决 2026-10-13，ExerciseAndFitness run-20261009-171131 实证回灌）：
一键登录（华为账号绑定号码在场、协议已勾选）点击后弹「温馨提示：输入参数值无效，
请检查client_id。是否先模拟登录成功？」[取消|确定]——需点**确定**才能登录。既有两套
词表均不可靠：①v2.2.76 mock 通道配套规则只锚「确认」按钮，miss 本例「确定」变体；
②LOGGING_IN 授权链词表（LOGIN_AUTH_CHAIN_RE 含确定）会无差别抢点，无法表达「先取消
探路、失败再确定」的安全序。真机回归另暴露三段链两处既有缺陷：③protocol_check 勾选
误报——login_privacy_checkbox 勾选生效不消弹窗、树签名不变，scan 每轮重复产出同动作
→「点击未生效」POPUP_STUCK 卡死三段链（one_tap 永不执行）；文本标签节点（已阅读并
同意…）无 checked 属性不联动抑制时 round2 误点标签致登录面板整个丢失；④登录面板上
掩码账号行（177******96，绑定号码展示行）与 one_tap 同 priority 2 按树序在前，抢在
one_tap 前被点、反复无效报 STUCK。用户裁决将弹窗处置固化为**全工程通用逻辑**（不锚
定具体工程文案）。

**变更**：
1. **hypium_lib.py 新增 `_explore_post_one_tap_dialog`（~150 行）**：一键登录（协议已
   勾选——protocol_check priority 1 先于 one_tap 2 天然保证）后出现取消/确定类选择
   弹窗（取消 与 确定/确认 成对，不限定标题/正文/来源工程）→ 尝试序列
   [取消, 确定, 取消, 确定]（先走无害路径）；每次点击后验证登录态（成功=一键登录
   面板〔一键登录键/掩码账号行〕与选择弹窗全部从树中消失；系统授权页等非选择弹窗
   交还外层 LOGGING_IN 轮继续处置）；竞态缓冲（一键登录刚点完 ≤3×2s 等弹窗渲染，
   防登录中途重复点一键登录）；面板回场（取消关掉弹窗）→ 重新唤出一键登录再点当轮
   键；单键变体按序取在场键；max_attempts（默认 4）耗尽 → 无法登录返回 False
   （clear_popups 停止登录治理防授权链词表与探索结论打架，login_gate 转 ASSIST/判
   LOGIN_ENSURE_FAIL）。证据：每试截图 popups/login_explore_N.jpeg + 树
   _login_explore_N_before/_after.json，明细挂 last_login_explore。接线点：clear_popups
   点完 one_tap 动作立即同步执行（外层词表无干扰窗口）。
2. **scan_popup_actions 勾选态门**：树内任一协议 checkbox checked=true → 全部协议
   候选（含文本标签节点）不产出——勾选已生效不再重复点（stuck 误报与标签误点双
   根治）；checked 缺失（旧框架不透出）行为不变。**账号行让位门**：一键登录键在场
   → 掩码账号行不产出（同树=登录面板非账号选择页）；账号选择页（无一键登录键）
   行为不变。
3. **login_gate.py**：receipt completion 增 login_explore 明细（每次尝试的
   plan_key/resummoned/key_clicked/前后面板弹窗态/verdict——审计可复盘）。

**验证**：离线断言（勾选跳过双向/账号行让位双场景/探索判定纯函数：面板一键登录键/
掩码行/选择弹窗成对/单键/登录后页面全负例）全绿；真机回归（设备 6HQ0226213000064，
app 重装未登录态，clear_popups(login_completion=True) 全链）：round1 勾选（scan 不再
产出，stuck 误报消失）→ round2 one_tap（账号行让位生效）→ 探索第 1 键取消
not_logged_in（面板回场）→ 第 2 键确定 login_ok（2/4 键达成提前停）→ 我的页华为用户
在场；login_explore 明细完整落 receipt。

## v2.2.90（2026-10-13）——run 产物位置固定到工程 .onemulti/output/（new_run.py 初始化器）

> 约定层修订 + 新增单脚本；**消费方零改动**（llm_judge/report_builder/device_gate 等全部
> 按 --run-dir 显式路径消费、路径不敏感——判定逻辑与判定口径零涉及）。回退路径：删除
> assets/hypium/new_run.py + 八文件 token 反向替换（.onemulti/output/run- → output/run-，
> 36 处）+ SKILL.md/stage3 五段语义重写回退 + 版本回 v2.2.89（metadata/footer/本条目）。

**动机**（用户报案「run 目录生成位置没有固定限制」+ 裁决固定到工程 .onemulti）：run 目录
无代码级创建方——位置由 SKILL.md 文字约定（v2.2.89 及之前 L53 写「skill 目录下的
output/」）+ 会话 cwd 共同决定，落点随会话漂移（实际 run-20261012-112210 落工程根
output/，与约定不符）。固定到被测工程 .onemulti/output/：与上游一多 skill 的
decisions.json / route-map.json 同源（本流水线输入即来自 .onemulti），工程内聚。

**变更**：
1. **新增 assets/hypium/new_run.py（~140 行）**：流水线第一步的 run 目录初始化器。工程根
   锚定三级（--project-root 显式 > 从执行目录向上找最近含 .onemulti 的祖先 > 当前目录+
   stderr 警告〔stage1 输入 decisions.json 本就来自上游一多 skill，.onemulti 缺失时输入
   也无从取〕）；.onemulti/.onemulti/output 幂等逐级创建（用户规格「没有则生成、有则直接
   用」）；run-{ts} 撞名序号防撞（-2/-3 递增）；config 模板创建即拷贝（run 自包含不依赖
   首次 llm_judge 调用的回退链自动复制，已有不覆盖）；v2.2.43 配置自检收编（subprocess 调
   llm_judge --check-config，输出转 stderr 保 stdout 纯净；--skip-check 可跳；失败 exit 3
   且路径仍打 stdout）；**stdout 协议只输出 run 根绝对路径一行**（后续所有 --run-dir 传它），
   人读日志一律 stderr；--print-only dry-run。
2. **SKILL.md**：12 处路径 token 同步 + 语义重写六段〔L19 产物链标注、L53 总览脚注
   （new_run.py 创建+绝对路径传参）、L78 续跑兼容（旧 run 工程根 output/ 原地保留、显式
   传旧路径）、L80 自检收编（v2.2.43 惯例进 new_run.py、exit 3 语义）、L133 路径基准条款
   重写（产物锚定工程根 .onemulti/output/、锚定三级、**禁手工拼相对路径**——v2.2.89 前
   漂移根因入册）、资产表新增 new_run.py 行（hypium 工具区首行）〕；metadata 2.2.89→
   2.2.90 + footer 110→111 条 + 最新段前插 v2.2.90 摘要（v2.2.89 降为「此前」）。
3. **stage1/stage2/stage3**：1+2+9 处路径 token 同步 + stage3 L358 自检示例句补收编说明。
4. **4 个 py help 文案**：device_gate 3 + llm_judge 4 + report_builder 2 +
   scenario_coverage_lint 3 处示例路径同步（纯 help 字符串，零逻辑改动）。
   编辑方式（第 2/3/4 项统一）：Python 字节级 token 替换（保各文件行尾）+ 36 处命中数
   断言；语义段字节级 replace + 每处唯一命中断言。

**兼容（用户三项裁决）**：① 旧 run（工程根 output/run-20261012-112210 +
 pre_v2.2.88_rejudge_backup）**原地保留**——03 报告 case_summaries 与 case 级 result.json
 的 case_dir 绝对路径引用链不迁移（搬即断链），续跑显式 --run-dir 传旧绝对路径；
② 工程内嵌旧版 skill（ComprehensiveMallOrigin\multi-form-test-pipeline\，v2.2.73 时代
拷贝 + 同名 rar）**不动**；③ .onemulti/output/ 与一多 skill route-map.json + html/ 共居
（run-* 前缀天然区分，一多 skill 无清空逻辑）。CHANGELOG 历史条目与 archives 里的
 output/run- 旧写法为历史记载**不改**（v2.2.89 及之前 run 的实际位置即工程根 output/）。

**验证**：version_consistency_lint rc=0（v2.2.90 三处对齐）+ new_run.py 冒烟（--print-only /
 实建〔.onemulti/output 幂等 + config 拷贝 + check-config 收编〕/ 撞名序号 / 显式
 --project-root）+ 生效面旧写法残留扫描（「skill 目录下的 output」零命中；CHANGELOG/
 archives/工程内嵌旧版为白名单）+ judge-fixtures 14/14 回归。

**未做**：① config.yaml 明文 key 轮换/外移（沿袭 v2.2.86 起遗留，new_run 拷贝行为保持
现状）；② 一多 skill（.onemulti/SKILL.md）侧未加共居声明——本 skill 单边写边界即可，一多
 skill 文档不在本仓管辖；③ skill 目录名仍 multi-form-test-pipeline-v2.2.87（lint 软告警
「该出包了」，沿袭用户裁决项）。


## v2.2.89（2026-10-13）——UX-H-01 留白判定重构（对称性 + 断点分档 + 弹窗页面豁免）

> 判据文档修订，**零代码改动**（回退路径：还原 agent_ux_health.md v4.15→v4.14 +
> ux_judge_prompts.json 2.7.3→2.7.2 + test-cases-template.json 3 处 checkpoint +
> case-format-guide.md 模板行 + verification-rules.md 阈值差异表行——五文档回退）；
> llm_judge/hypium_lib 机器规则零改动——H-01 fabricated-geometry fail 侧审计
> （v2.2.86）触发线未随分档阈值调整（语义见「未做」②）。

**动机**（用户裁决三条规格，参考样图 D:\hypium\优化依据-留白\）：① 组件不居中时
左右留白在组件外不对称（非分屏）应统一判 fail（样图 A865E18049F187A394CEF4A65142A12D.jpeg）
——旧口径只看合计占比不看对称性，不对称缺陷（一侧贴边一侧大片留白）在合计 ≤10%
时漏判；② 组件居中时按断点分档放行——居中限宽在 md/lg 本为合法设计（域分册
「lg+ 居中限宽两侧留白对称」语义、size-layout 2220vp 最大使用宽度先例），旧
「合计 >10% 形态无关」把大屏合法居中限宽全判 fail（v4.9 豁免禁令矫枉过正）；
③ 弹窗页面四周留白是 modal 设计使然，旧口径照量两侧留白误判（样图
69F6CA896FE25DA5DC64D428734E9FEE.jpeg）。

**变更**（用户裁决：不对称容差 3%、v4.9 条款推荐重组〔「不可操作」降格量口径 +
豁免禁令/形态无关退役〕、ADAPT 侧物理隔离）：
1. **基线 v4.14→v4.15**（agent_ux_health.md）：检测项 1 判定标准重构——
   【定容器】主内容容器（Scroll/List/Stack 最外层）为准，全宽 chrome
   （标题栏/TabBar/系统栏）不计入（防掩盖内容层不对称）；【量留白】可交互节点带
   扣除降格为量口径（v4.9① 降格——只影响量多少、不参与 pass/fail 门槛）；
   【规则一】左右差 >3% 屏宽且非分屏统一 fail；【规则二】差 ≤3% 居中按横向断点
   各侧独立对照（非合计）——sm [320,600)vp 各 ≤10% / md [600,840)vp 各 ≤20% /
   lg [840,1440)vp 与 xl [1440,+∞)vp 各 ≤40%，任一侧超档 fail；断点定档优先
   【单位口径】display_width px + density（px = vp × density/160）换算 vp 宽对照
   600/840/1440，无密度注记按形态速查（直板竖/折叠外屏=sm，折叠内屏竖/小平板竖
   =md，平板横/三折全展开横=lg，PC/大屏=xl），checks 报「断点档 + 定档依据」；
   【弹窗页面豁免】非全屏浮层（Dialog/Modal/SemiModal/Sheet 佐证 + 目视）判 skip
   注记「弹窗/弹出框页面，左右留白不检测」；分屏例外三条件保留（规则一不适用
   注记）；数值先行升级九环数字链（屏宽 px→density→vp 宽→断点档→容器 bounds→
   左右留白 px/%→左右差→适用阈值→终判）；上下留白豁免（v4.1）保留。头部版本行
   2.7.3 + 尾注 v4.15 追记。
2. **prompts 2.7.2→2.7.3**（ux_judge_prompts.json）：UX-H-01 prompt 全文重写
   （v2.0 分节结构不变：目标/弹窗豁免/检测范围/判定标准/数值先行/分屏例外/量化
   检查/反例/跳过条件/输出要求）；changelog 7→8 条。编辑方式遵循 v2.2.87/88
   先例：Python 字节级 replace（newline='' 保 CRLF 行尾）+ json.loads 回读校验 +
   触发面断言（新条款关键词「断点档/弹窗页面豁免/左右差」不得泄漏到其余 5 项；
   旧口径关键词「豁免禁令/形态无关/合计超过屏幕宽度的 10%」不得残留）。
3. **生成侧同步**：test-cases-template.json 3 处 UX-HEALTH checkpoint 文案
   （「两侧留白合计不超过10%」→ 对称性+断点分档新口径，json.loads 校验）；
   case-format-guide.md UX-HEALTH 步骤模板表同步。
4. **引用摘要刷新**：verification-rules.md 阈值差异表 UX-HEALTH 列（ADAPT 列
   不动——物理隔离）；SKILL.md metadata 2.2.89 + 资产表基线 v4.15 关键口径
   摘要 + prompts 行 2.7.3 + footer。

**隔离声明**：ADAPT 侧 agent_verification.md §3.3（10% 合计口径）与域分册
（D03-07 宽屏 ≥0.95、TH-117 留白率 ≤70%、fold-form 铺满 ≥0.95）本次零改动
——两套标准各自演进；references/UX-base/agent_liubai.md（per-item 变体，正常
执行流程不读）按 v4.9-v4.14 大改先例不同步。

**回归**：version_consistency_lint rc=0（metadata=footer=CHANGELOG=v2.2.89｜
prompts 库 2.7.3｜基线 v4.15）；judge-fixtures 14/14（机器回归不涉 prompt 文本）；
ux_judge_prompts.json / test-cases-template.json json.loads 回读通过。

**未做**：① 新口径真机重判——与 v2.2.88 UX-H-06 重判一并被 run-20261012-112210
自包含 config 的 Kimi key 401 失效阻塞（见 v2.2.88「真机重判」节），key 恢复后
`--items UX-H-01,UX-H-06 --rejudge` 可同批执行，预期收口：大屏合法居中限宽 fail
翻 pass、不对称缺陷补漏、弹窗页误判翻 skip；② llm_judge `_h01_fabricated_margin`
审计触发线（留白声称 >10%）未随分档阈值（md 20%/lg 40%）调整——审计语义为
「fail 判定自报留白超阈值而自引容器 bounds 矛盾」，新口径下自报 >20%/>40% 必然
>10% 仍触发，自报 11%-20% 的 md 档 fail 也会进入审计线但 bounds 矛盾判据未变
（语义未破坏、触发面略宽），留待真实重判数据回灌后决定是否分档化；③ agent_liubai.md
不同步（先例一致）。

## v2.2.88（2026-10-13）——UX-H-06 顶部沉浸式状态栏豁免（规则 1 误报收口：背景延伸≠遮挡）

> 判据文档修订，**零代码改动**（回退路径：还原 agent_ux_health.md v4.14→v4.13 +
> ux_judge_prompts.json 2.7.2→2.7.1 两文档回退）；llm_judge/hypium_lib 机器规则
> 零改动——底部系统栏终态 det-fail、TabBar 同组复核、fabricated-geometry 审计
> 均不受影响，豁免只作用于顶部规则 1 的 LLM 判定面。

**动机**（run-20261012-112210 ComprehensiveMallOrigin PROFILE-014-TAB-PORT
UX-H-06 误报报案）：「我的」页平板竖屏（2232×3184）顶部粉色渐变头图背景延伸进
状态栏区域（0-112px），7 项 checks 唯一 fail 项即此——标题「我的」本体 check 为
pass（字形顶在状态栏底下方约 35px，无垂直交集），内容层零元素被状态栏压盖，
按规则 1 旧措辞「背景延伸进状态栏区域、状态栏图标显示在该元素背景之上，也属
遮挡」字面判 fail，置信度仅 0.72（模型自证边界模糊）。该形态是鸿蒙应用标准的
**沉浸式状态栏设计**（不预留 avoidArea、装饰背景透到状态栏下、内容全部位于
安全区）。规则体系缺陷：规则 2（页面内遮挡）半透明形态有「非设计意图」限定
词，规则 1 无任何设计意图豁免——刻意沉浸式设计与事故性内容越界不可区分。

**变更**（用户裁决：沉浸式豁免，三条件量化 + 数值先行，触发面不泛化——
只动 UX-H-06 规则 1 判定面）：
1. **基线 v4.13→v4.14**（agent_ux_health.md）：新增「沉浸式状态栏豁免（v4.14）」
   独立小节（与 TabBar 复核/文本溢出注记同款体例）——三条件判 pass 并注记
   「沉浸式状态栏：背景延伸、前景内容与状态栏图标无交集」：① 仅装饰层延伸
   （进入状态栏区域的只有背景/边框/圆角/渐变，无前景内容）；② 前景零交集
   （数值先行——checks 必须先报「前景内容最上沿 y vs 状态栏底 y」再下结论，
   缺失数值不得引用豁免）；③ 图标可辨识（时间/信号/电池可读，前景与背景
   同色系/低对比 = 可读性受损）。豁免不适用仍判遮挡：前景内容与状态栏图标
   垂直重叠（[flush_sb] 上溢目视复核不因本豁免免除）或图标可读性受损。
   判定标准 1 补豁免交叉引用；执行步骤 A-顶部「常见场景」与步骤 2 检测规则
   「直接判定遮挡」硬措辞同步改写防口径矛盾；头部版本行联动 prompts 2.7.2；
   版本史追记 v4.14（含误报实证）。
2. **prompts 2.7.1→2.7.2**（ux_judge_prompts.json）：UX-H-06 检查规则 1 追加
   【沉浸式状态栏豁免（v4.14）】条款（三条件 + 两不适用 + 数值先行 + 注记
   措辞，与基线同源）；changelog 6→7 条。编辑方式遵循 v2.2.87 先例：Python
   字节级 replace（newline='' 保留行尾）+ json.loads 回读校验 + 触发面断言
   （豁免条款不得泄漏到其余 5 项）。

**回归**：version_consistency_lint rc=0（metadata=footer=CHANGELOG=v2.2.88｜
prompts 库 2.7.2｜基线 v4.14）；judge-fixtures 14/14（标记管线零扰动——本版
不触 llm_judge 代码与树标记）；ux_judge_prompts.json json.loads 回读通过。

**真机重判**（建议，待执行）：run-20261012-112210——
`python assets/hypium/llm_judge.py --run-dir <run> --items UX-H-06 --rejudge`，
预期 PROFILE-014-TAB-PORT UX-H-06 fail→pass（其余 5 项 verdict 零变化；若同 run
其他用例存在同形态误报——仅背景延伸、前景零交集——一并收口，通过率相应回升）。

## v2.2.87（2026-10-12）——H-06 判定与审计双形态扩展（底部系统栏终态 det-fail + TabBar 同组重叠机器注记）

> 判定侧收口，代码改动仍集中 `llm_judge.py`（回退路径：还原该文件 +
> ux_judge_prompts.json 2.7.1→2.7.0 + agent_ux_health.md v4.13→v4.12 两
> 文档回退）；hypium_lib 与 v2.2.86 机器规则逻辑零改动。

**动机**（用户复核 run-20261012-125002 报案两起 H-06 漏检）：①**SET 三
形态「退出登录」被底部系统 home 栏遮挡全部 pass**——树铁证：退出登录
Text 底边=屏高（CLOSE [544,1810][720,1848]×1848 / PORT [826,2546][1002,
2584]×2584 / LAND [1204,1790][1380,1828]×1828，固定布局无滚动容器），
LLM 逐屏目视竟回报「完整显示未被裁切」——SET-LAND 甚至编造「距屏底
71px（1828-1757）」而树底边=屏高，带 fabricated-geometry 标警仍保
pass（reason 含数字不触发 A6）；系统导航条不透出 a11y 节点，纯目视漏检
是结构性盲区。②**HOME-PORT「我的」图标与文字重合判 pass**——TabBar
同组内 Image（330×330）与 Text（281×164）bounds 相交 46084px²（占文字
面积 100%），图标巨大压盖文字（HOME-LAND 同构缺陷恰从内容区侧抓到才
fail——同一缺陷两种回报，判定抖动）。③**机器侧无判据**——v2.2.85/86
已为 H-02 建活区/占比/编造几何三连防线，H-06 自身零确定性规则，两起
漏检均无机器兜底。

**变更**（用户拍板双形态：判据 A 确定性 fail / 判据 B 机器标可疑 + LLM
目视终审；触发面不泛化纪律——全部只在 UX-H-06 分派面内）：
1. **prompts 2.7.0→2.7.1**（ux_judge_prompts.json；判据语义变化故
   patch bump）：UX-H-06 检查规则 4/5 增底部系统栏**终态判据**〔滚动中
   瞬态贴底不判；滑到最底部后仍相交（或不可滚页固定元素贴底）= 遮挡 =
   fail——用户终态语义拍板〕；新增 **TabBar 同组内部重叠复核条款**
   〔规则 6 与【检查方法】之间：TabBar 同组图标×文字 bounds 相交
   ≥50% 文字面积时必须复核——a11y 槽位退化可致 bounds 交叠而视觉分
   离正常（分支一），真重叠=布局缺陷（分支二）；checks 必须含本复核
   结论〕；changelog 5→6 条。P3/P4 两处 JSON 串内编辑用 Python 字节级
   replace（newline='' 精确替换 + json.loads 回读校验——edit 工具在
   JSON 转义序列与结构行间的落地行为不完全可逆推）。
2. **基线 v4.12→v4.13**（agent_ux_health.md）：H-06 判定标准 4/5 终态
   判据 + 新增「TabBar 同组内部重叠复核（v4.13）」节 + 版本史 v4.13
   追记。
3. **新函数 `_h06_bottom_nav_fail`（判据 A 确定性 fail，零 LLM）**：
   稳态帧白名单〔01_initial/01_after_swipe/05_scroll 前缀——04_* 弹窗/
   03_* 键盘帧独立安全区语义不判〕；TabBar/BottomBar 后代豁免（仅两
   token——底栏自身贴屏底是设计）；文本节点底边落入「屏高−守卫带」区
   （默认 32px，逐帧 display_height 自适应）；**固定布局**（祖先链无
   滚动容器）任一稳态树命中即 fail（不随滚动移动——贴底即终态）；
   **滚动布局**只认末棵稳态树（05_scroll 停滞即停=到底代理——瞬态滑
   过屏底不判）；退化树（<10 可见节点）跳过（同 A3 护卫）；issues 1
   条结构化记录 + reason 完整数字链（bounds/屏高/守卫带/相交 px/固定
   or 滚动归因/逃生阀提示）；逃生阀 `HYPIUM_H06_NAV_GUARD`（int px，
   默认 32；0=显式关闭；非法值回退默认不关闭——镜像 HYPIUM_H02_LIVE_
   ZONE_MIN 模式）。
4. **新函数 `_h06_tabbar_overlap_hits` + `_h06_tabbar_overlap_note`（判
   据 B 机器标可疑 + LLM 目视终审）**：hits——TabBar 后代同组 Image×
   Text bounds 相交 ≥50% 文字面积（首棵命中树即返，防多帧重复噪声）；
   note——命中时注入 judge_case extra〔数字链 + 双分支复核指令 +
   「未复核=未完成检查」强制〕，LLM 按 prompt 2.7.1 条款目视终审（翻盘
   唯一路径——机器不否决 LLM）；判据 B 命中且 LLM 仍 pass → audit_warning
   `tabbar-self-overlap`（judge_item pass 侧挂警）+ A6 旁路
   （needs_rejudge 强制 True——镜像 fabricated-geometry 数字在场旁路
   语义）；**A6 永远不翻 verdict**（冲突保原判）——判据 B 翻盘全押首判
   注记 + prompt 条款。
5. **接线**：DET_SKIP_RULES[UX-H-06] → h06_bottom_nav（deterministic_skip
   分派，det 机制第 4 个 producer）；judge_item pass 侧标警；judge_case
   注记注入；`_walk_anc` 祖先链提取助手。已知边界：ADAPT-OOS-004 函数
   层命中判据 A 但生产不路由（inline 通道不经 UX-H-06 item——id 门隔
   离，G6a 锚定）。

**回归**（gen3\regress_live_zone.py，67→100 断言全绿）：
- G 组 +33：G1-G3 SET×3 det-fail 数字链（bounds/屏高 1848·2584·1828/
  相交 32px/固定布局归因）；G4 误报面×6（HOME×3 滚动视口 + ADAPT-OVL/
  TYPO×3 → None 零误报）；G5 逃生阀双向（0=关闭/非法值回退默认）；G6
  触发面门（非 UX-H-06 / uses_layout_tree=False → None）；G7-G9
  DET_SKIP_RULES 接线 + deterministic_skip 全链路（SET-CLOSE fail 零
  LLM / HOME-CLOSE None 走 LLM）；G10-G12 判据 B 命中面（HOME-PORT/LAND
  各 2 命中 46084px²、HOME-CLOSE 净距 11px 零命中、SET-CLOSE 无
  TabBar 零命中）；G13-G15 注记内容与触发面（非 H-06 空串/无命中空
  串）；G16-G19 needs_rejudge 旁路（pass+标警强制/零数字同判/coverage
  类不回归 v2.2.66/67 语义/skip 侧不触发）；G20-G23 合成场景（弹窗帧
  排除/滚动瞬态不判/滚动终态判/TabBar 后代豁免）；G24-G25 prompts
  2.7.1 + 基线 v4.13 版本联动。
- A/B/C/D/E/F 组 67 断言原样全绿（F17/F18 版本断言 2.7.1/v4.13——
  v4.12 内容断言保留；机器规则/注记零扰动锚定）。

**真机重判**（run-20261012-125002，--items UX-H-06 --rejudge；重判前
备份 gen3\pre_v2.2.87_backup\）：
- **SET×3 H-06 pass→fail（判据 A 确定性，零 LLM）**——det answer 直接
  落盘（A6 冲突逻辑是会话内 LLM 首判 vs A6 重判，不看旧文件），三形态
  数字链各异（CLOSE 1848 / PORT 2584 / LAND 1828 各 32px 相交）。
- **HOME-PORT H-06 pass→fail（判据 B LLM 首判）**——reason「TabBar
  『我的』图标与文字视觉严重重叠，图标尺寸过大压盖文字；DOM bounds
  相交 46084px² 经截图复核确认为真实布局缺陷而非槽位退化」——注记
  数字被引用、双分支复核指令落地；checks 含「TabBar 内部复核」专项
  〔引用注记 bounds + 46084px² + 目视确认〕+ 新「底部系统导航栏遮挡
  检查」正确套用 32px 守卫带语义判 pass（TabBar 底边距屏底 77px——底
  栏豁免口径自洽）；零 A6（首判即 fail，checks-coverage 不触发旁路）。
  HOME-LAND 已 fail 不动（内容区侧已抓到，避免翻 fail case）。
- 03/04 报告刷新；通过率 82.5%→72.5%（4 项判定翻 fail = 两起报案全
  部收口）。

## v2.2.86（2026-10-12）——二期欠账三项集中同步（H-02 活区子判据 prompt 化 + H-01 编造留白审计）

> 判定侧收口，代码改动仍集中 `llm_judge.py`（回退路径：还原该文件 +
> ux_judge_prompts.json 2.7.0→2.6.2 + agent_ux_health.md v4.12→v4.11 两
> 文档回退）；hypium_lib 与 v2.2.85 机器规则逻辑零改动。

**动机**（v2.2.85 尾部二期欠账清单逐项收口）：①**活区判据只在机器侧**——
v2.2.85 确定性 fail 拦的是「VERIFIED+无歧义信号+带级压盖+活区≤50%」，
但 FATAL/NAV_HIJACK 放行（证据歧义不机器定论）或逃生阀调整的 case 活区
不足仍走 LLM 行③，而 v4.5 决策表只量占比——判据不对称：机器 fail 量活
区、LLM pass 不量，「活区不足」对 LLM 是盲的。决策表 v4.6 行③/④补活区
子判据后 prompt/基线/机器三方同一把 50% 半屏尺（含边）。②**H-01 fail 侧
编造零防线**——v2.2.68 fabricated-geometry 审计只盖 H-06 pass 侧（贴边
树+pass+同句间距），旧 run SET-LAND H-01 fail 判定「自引 List bounds
[44,321][2540,608] 算出留白 88px/3.4% 又报 41.0%（约 1060px）」——同
reason 内数字互搏零拦截。③**活区数字注记缺失**——LLM 判活区得从压缩树
自找自算（与 v2.2.84 占比事实同款风险：同一用例两次判定可各报不同数）。

**变更**（三方口径同步 + 判定侧两函数，触发面不变纪律——注记仍只在
FATAL/START_OCCLUDED/VERIFIED+遮挡信号 case 注入，不单独扩面）：
1. **prompts 2.6.2→2.7.0**（ux_judge_prompts.json；决策表语义变化故
   minor bump）：UX-H-02 决策表 v4.5→v4.6——行③ pass 双判据「占比 >
   屏高 50% **且** 可视活区 ≥ 屏高 50%」；行④「占比 ≤50% **或** 活区
   <50%」（任一不达标即 fail）；行②前置核对；新增「可视活区」子判据
   定义段（滚动容器高 − 非家族带级浮层遮挡带，y 区间合并去重叠——判据
   同执行侧「容器级浮层活区」节；无遮挡时活区 = 占比，v4.5 语义零退化
   零噪声）与变化/数字采信段（占比与活区数字以注记「（占比事实：…）
   （活区事实：…）」确定性计算为准，不得以内容子块或目视估读替代）；
   检查步骤 2/3、输出要求 (3)、objective（「上下滑动区域占比与可视活
   区是否 ≥ 50%」）同步；JSON changelog 追加 2.7.0 条目（4→5 条）。
   原文外科手术替换（CRLF 混合行尾零漂移）。
2. **基线 v4.11→v4.12**（agent_ux_health.md）：H-02 节决策表 v4.6——
   表格加「可视活区」列（行②「—」不考察、行③「≥50%」、行④「<50%，
   与另一列任一成立即落本行」）+ 行②前置核对；语义要点三段（活区子判
   据定义/数字采信/注记契约——占比与活区事实同帧注入、无活区注记时活
   区=占比）；头部第 3 行联动 prompts 2.7.0；版本史 406 行追记 v4.12。
3. **llm_judge.py**（五处编辑）：
   - 新函数 `_swipe_live_zone_fact`（**活区事实注记**）：复用 v2.2.85
     `_swipe_live_zone_ratio` 计算，输出「（活区事实：主滚动容器高
     Npx（占比 X%），被非家族带级浮层 … 压盖 Npx（y 区间合并去重
     叠），可视活区 Npx = 屏高 Y%）」数字链；**仅 blocked>0 时非空**
     （无遮挡活区=占比不注入——v4.5 语义零退化、VERIFIED-only 无遮挡
     case 零噪声）；树缺失/退化空串护栏。与占比事实同帧拼装注入
     `_swipe_occlusion_note` 两分支（FATAL/START_OCCLUDED 分支注记强
     化欠账落地：采集失效注记带活区数字）。
   - `_swipe_occlusion_note` VERIFIED 分支指令改 v4.6 行③/④口径（占比
     >50% 且活区 ≥50% pass，任一不达标 fail；活区数字见「（活区事实：
     …）」注记，无该注记时活区=占比）。
   - 新函数 `_h01_fabricated_margin`（**H-01 fail 侧文本自洽审计**，
     v2.2.68 narrow 先例——窄模式+具体矛盾判据，不做泛化数字审计）：
     **不加载树选容器**（卡片布局 bounds 不宽不入集合——防 MINE-009 式
     误报），只查判定自引的宽体 bounds（宽 ≥50% 屏宽）算出的两侧留白
     ≤10% 而留白声称（reason/checks「留白/空白」后 60 字内 px/%，px 按
     屏宽折算，取最大）>10% → 数字自相矛盾 → audit_warning
     `fabricated-geometry`（复用 v2.2.68 标签）+ A6 旁路（needs_rejudge
     ——数字在场但与 DOM 矛盾，泛化豁免不适用数字互搏）。**标警不否
     决**；A6 单发 + rejudge_conflict 冲突保原判。已知边界（docstring
     已记）：判定同时自引全宽滚动容器又按卡片报留白会照样本警——可接
     受。`audit_judgment` 签名加 `screen_w: int = 0`；judge_item 调用点
     为 UX-H-01 经 `_load_pre_swipe_tree` 取 display_width（无树 → 0
     不审计）；pass 侧不审计——fail 侧才需要防线（与 v2.2.68 同口径）。

**回归**（gen3\regress_live_zone.py，49→67 断言全绿）：
- F 组 +18：F1-F5 活区事实注入（CLOSE 56.0%/1034px/压盖 119px、LAND
  33.0%/603px/358px、SET-LAND 空串、合成 blocked=0 空串、树缺失空
  串）；F6-F8 注记同帧与触发面（两分支同帧、VERIFIED-only 无遮挡无注
  记、SET 零扰动）；F9-F16 H-01 编造审计（旧 run zip SET-LAND 真判定
  命中〔自引 88px/3.4% 报 41.0%〕、全语料 12 判定〔zip 6 + 现 run 6〕
  恰好 1 命中零误报、audit 标警在场、A6 触发、自洽 fail 不标、无树不
  审计、pass 侧不审计、H-06 fail 侧不误触）；F17-F18 prompts 2.7.0 +
  基线 v4.12 联动校验。
- A/B/C/D/E 组 49 断言原样全绿（机器规则/占比事实零扰动锚定）。

**真机重判**（run-20261012-125002，--items UX-H-02 --rejudge；重判前
备份 gen3\pre_v2.2.86_backup\）：
- HOME-CLOSE H-02（LLM 路径）：**pass 维持**——reason「垂直滚动区域
  占比 62.4% 且可视活区 56.0% 均超过 50% 阈值，执行侧已验证真实滚动
  位移，符合决策表行 3」——活区事实注记数字被引用、v4.6 行③双判据落
  地；其余 5 项 verdict 零变化、audit 计数 2→2 不动。
- HOME-LAND H-02（机器规则对照）：**fail 维持（确定性，零 LLM）**——
  v2.2.85 规则原样先拦（活区 33.0% ≤ 50% 半屏线），LLM 不触达；其余
  5 项 verdict 零变化。
- 03/04 报告刷新；通过率 82.5% 维持（本次为判据对齐收口、零翻正）。

## v2.2.85（2026-10-12）——H-02 活区半屏线确定性 fail（双 fail 规则）

> 判定侧小修，全部代码改动仍集中 `llm_judge.py`（回退路径：还原该文件）；
> hypium_lib/prompts/基线均未动（决策表行③/④增活区子判据口径属二期，见下）。

**动机**（用户复核 v2.2.84 翻正结果后拍板双 fail + 阈值 50%）：HOME-LAND
H-02 经 v2.2.84 翻正后 LLM 按行③判 pass（容器 52.6% > 50% + 执行侧
VERIFIED）——但 TabBar 带级压盖 358px 后主区**实际可滑面仅 33.0%**：占比
达标 ≠ 体验达标，行③只量了「潜在面」没量「实际可用面」。这是 v2.2.83/84
修复方向的对偶盲区：前两版防「能滑被判不能滑」（假阴性/假证据），本版补
「能滑但可用面不足半屏被判 pass」（体验假阳性）——与 H-06（浮层压盖）同
根因的体验缺陷在 H-02 维度漏检。**双 fail**：H-02 活区不足 + H-06 压盖
（同根因）同时落地，报告可联动复核。

**变更**（llm_judge.py）：
1. **新函数 `_swipe_live_zone_ratio`（活区确定性计算）**：占比事实的「实际
   可用面」对偶——容器高 − 非家族带级浮层遮挡带（y 区间合并去重叠）。
   判据严格复刻执行侧 hypium_lib._live_swipe_start：容器重选与
   find_scroll_bounds 同判据同序（与占比事实选中同一容器）；家族豁免
   （祖先链+自身+子孙，对象 id）；带级浮层门（高≥8% 屏高且宽≥30% 容器宽）；
   点级浮层（20×20）不砍活区——判定侧只认结构性压盖带。装载段提取为
   `_load_pre_swipe_tree` 与占比事实共用（行为零变化，C14-C18 回归锚定）。
2. **新函数 `_swipe_livezone_static_fail`（确定性 fail，零 LLM）**：触发
   条件全部满足才 fail——SWIPE_VERIFIED* 在场（fail 的是可用面不足、不是
   不能滚；UNVERIFIED 形态归行②守卫/LLM）；无 FATAL/NAV_HIJACK（证据
   歧义不机器定论，与行②守卫同口径）；存在带级压盖（blocked>0——「容器
   本来就小」是行④ LLM 领地，占比事实已前置数字；机器 fail 只认结构压盖
   侵蚀主区，H-06 同根因指向才成立）；活区占屏比 ≤ 阈值。reason 披露完整
   数字链（容器/遮挡/活区/阈值），issues 1 条结构化记录（树证据规则不挂
   截图链接）。
3. **阈值 = 50%（用户定夺，与决策表行③/④同一把半屏尺）**：行③量容器
   潜在面（>50% pass），本规则量活区实际面（≤50% fail）——同尺量潜在与
   实际，无第二个魔法数；边界含 50.0%，与行④「≤50% fail」同含边口径。
   备选 40%（语料拟合：LAND 33% ↔ CLOSE 56% 取中）被否——原则拟合优先于
   语料拟合；语料触发集两阈值完全相同（VERIFIED 门控下全语料仅 CLOSE
   56.0%/LAND 33.0% 两例带 VERIFIED，HOME-PORT 52.6% 为 UNVERIFIED 规则
   不触达，SET 三形态同）；活区数字来自布局树确定性计算、无测量噪声，裕
   量差异只关乎改版敏感度、不关乎判定稳定性。
4. **A3 接线**：deterministic_skip 的 swipe_static 分派在行②守卫返回 None
   后接棒活区 fail 规则；det 机制自此可产 skip|pass|fail 三种 verdict
   （控制台标签「确定性skip」→「确定性判定」）。
5. **逃生阀**：`HYPIUM_H02_LIVE_ZONE_MIN`（int 百分比，默认 50；0=显式
   关闭；≥100 同样不触发；非法值回退默认不关闭——防 typo 静默失效）。

**回归**（gen3\regress_live_zone.py，33→49 断言全绿）：
- E 组 +16：E1 LAND 真目录 fail（33.0%/603px/358px/H-06/半屏线数字链）；
  E2 零 LLM + issues 结构；E3 CLOSE 对照 None（56.0% 不触发）；E4 SET 三
  形态 UNVERIFIED 零扰动×3；E5-E7 无树/FATAL/HIJACK 放行；E8 合成 25%
  触发（家族 band 不叠加）；E9 边界 50.0% 含边 fail、50.05% 放行；E10
  无压盖走行④（blocked=0）；E11 逃生阀双向（0=关闭、60=收紧触发 CLOSE）；
  E12/E13 deterministic_skip 集成（LAND 全链 fail、CLOSE None 走 LLM）。
- A/B/C/D 组 33 断言原样全绿（占比事实装载段提取零漂移，C14-C18 锚定）。

**真机重判**（run-20261012-125002，--items UX-H-02 --rejudge；重判前备份
gen3\pre_v2.2.85_backup\）：
- HOME-LAND H-02：pass → **fail（确定性，零 LLM，⟨确定性判定⟩）**——
  reason 数字链「容器 [44,790][2540,1751] 高 961px（占屏 52.6%）→ TabBar
  等带级浮层压盖 358px → 活区 603px = 33.0% ≤ 50% 半屏线，与 UX-H-06 同
  根因」；**双 fail 达成**（H-06 TabBar 压盖同帧在 fail）；扰动面精确 1
  项（其余 5 项 verdict 零变化、audit 计数 1→1 不动）。
- HOME-CLOSE H-02 对照：**pass 维持**（活区 56.0% > 50 规则放行 → v2.2.84
  行③路径原样复现「占比 62.4%（1153px/1848px）>50%+执行侧已验证」）；全
  case 6 项 verdict 零变化、audit 计数 2→2 不动。
- 03/04 报告已刷新；通过率 85% → 82.5%（1 项翻正为真实体验缺陷）。

**二期欠账**（基线/prompts 未动，累积待同步）：决策表行③/④增「活区子
判据行级口径」（占比达标且活区 ≥50% 才 pass）——基线 agent_ux_health.md
v4.11→v4.12 + prompts 2.6.2→2.7.0；连同 v2.2.84 已记的「浮层遮挡=采集
失效非页面缺陷」注记强化、fabricated-geometry 审计扩展 H-01「fail+数字与
树矛盾」模式，三项一次同步。

## v2.2.84（2026-10-12）——判定侧滑动证据注记补盲（H-02 假证据 pass 修复）

> 判定侧小修，全部代码改动仍集中 `llm_judge.py`（回退路径：还原该文件）；
> hypium_lib/prompts/基线均未动。

**动机**（v2.2.83 真机回归后用户复核两问挖出，run-20261012-125002）：①
HOME-CLOSE H-02 判定 reason 自述「5 张截图完全一致、无像素级位移、页面未发生
有效滚动」——与执行侧证据**直接矛盾**（SWIPE_VERIFIED_SIG 在场；树实测 10 个
文本节点一致上移 -175px；用户目视截图确有变化）：LLM 多图对比失误 + v2.2.83
`_swipe_occlusion_note` 盲区——注记只翻译遮挡信号、不翻译 VERIFIED 位移信号，
且措辞按「零位移」场景写死，LLM 按行②「不可滑动」收场 = **假证据 pass**
（verdict 碰巧对、证据链错，与 H-02 假阴性同性质、只是挪到了判定层；HOME-LAND
同款误述一并存在）。②修复①后首次重判又暴露：占比读数交给 LLM 从压缩树自找
节点自算除法不稳定——同一用例两次判定各报 62.4% / 20.8%（后者拿内容子块当
滚动区，行④假证据 **fail**）。占比是决策表行③/④的唯一分水岭数字，本可从树
确定性提取。

**变更**（llm_judge.py）：
1. **`_swipe_occlusion_note` 增 VERIFIED 分支**：信号文件含 SWIPE_VERIFIED*
   （SIG/ANCHOR_MOVE/ANCHOR_OFFSCREEN）时，注记改注入「执行侧已验证真实内容
   位移（前后树签名变化）——按决策表行③/④处理；目视对比不显著不得推翻执行侧
   位移证据」+ reason 注记要求换为「执行侧已验证真实滚动位移」；起点遮挡
   （START_OCCLUDED）同场时附加「已规避进活区、不影响位移证据有效性」。
   仅遮挡零位移/FATAL 场景维持 v2.2.83 原措辞（零位移不构成「不可滑动」
   有效证据）。触发面不变：非 UX-H-02 或无遮挡信号 → 空串零影响。
2. **新函数 `_swipe_scroll_ratio_fact`（占比确定性前置）**：从 captures 首棵
   含树捕获（01_initial 滑前态，Scroll bounds 不随内容滚动变化）按
   find_scroll_bounds 同口径（scrollable 或 type 含 scroll/list/grid；宽>80%
   屏宽 且 高>30% 屏高；取最高者，天然排除水平轮播类）定位主滚动容器，
   占比 = 容器高 ÷ display_height，以「（占比事实：…）」块注入 note 两分支
   ——行②注记与行③/④占比判定一律以此数为准。只给数字不给 verdict（行号
   映射仍由 LLM 按决策表做，与 v2.2.53【单位口径】附注同性质）；captures/
   树缺失或未执行用例 → 空串零注入（SET-PHONE not_executed_gated 实证）。
3. guard `_swipe_static_answer` 未动（VERIFIED 在场本就不机器定论，走 LLM）。

**回归**（离线 33 断言全绿，regress_live_zone.py C 组 25→33）：C11-C13
note 新分支（occl+VERIFIED → 行③/④指令+位移声明；不含零位移误导措辞；混入
RETRY 不受扰）；C14-C18 占比确定性（HOME-CLOSE 62.4%=1153px/1848px 且 bounds
原文核对、真实目录 note 同帧注入、HOME-LAND 52.6%、未执行用例空串、无
captures 目录空串）。**真机重判翻正实录（同 run 目录，--items UX-H-02
--rejudge）**：HOME-CLOSE 首次重判 fail（占比 20.8% 假读数，行④）→ 占比前置
后二次重判 pass：「占比 62.4%（1153px/1848px）>50%，执行侧已验证真实滚动
位移，行③」；HOME-LAND 同款重判 pass：「占比 52.6%（961px/1828px）>50%，
执行侧已验证真实滚动位移，行③」——两例证据链均由「截图完全一致/不可滑动」
假证据修正为真实滚动证据。03/04 报告已刷新（通过率 85% 维持）。

**同 run 关联发现（本版未改代码，记二期素材）**：旧 run（zip 备份）
SET-001-FOLD-LAND UX-H-01 fail 为 LLM 编造几何——check 内自算留白 132px 后
凭空推翻，reason 报「1060px/41.0%」（树证 List 宽 2496px 两侧各 44px），
新 run 已正确判 pass；fabricated-geometry 审计现只覆盖 UX-H-06，可考虑扩展
H-01「fail+占比数字与树容器 bounds 矛盾」模式。

**二期待办**（基线联动，本版未动 ux_judge_prompts.json 2.6.2 / 基线
agent_ux_health.md v4.11）：H-02 决策表 prompt 增「浮层遮挡=采集失效非页面
缺陷」行级口径 +「变化子判据优先采信执行侧 VERIFIED 信号、占比以确定性计算
为准」——v2.2.84 的注记注入与占比前置已在 LLM 路径覆盖主风险，prompt 化后
可去掉运行时依赖。

## v2.2.83（2026-10-12）——滑动落点活区化（H-02 采集失效型假阴性根因修复）

> 独立成版动机（用户裁决）：方便后期不适用时**整版回退**。回退路径两级：
> 运行时逃生阀 `HYPIUM_SWIPE_LIVE_ZONE=0`（不回滚代码即恢复 v2.2.82 滑动公式）；
> 版本回退 = 还原 `hypium_lib.py` / `llm_judge.py` 两文件（本版全部代码改动集中
> 于此，其余为文档）。基线/prompts 库未动（UX-H-02 决策表口径属二期）。

**动机**（DriverLicenseExam1 run-20261012-125002 HOME-LAND H-02 复盘）：折叠屏
展开态 2584×1828，底部 TabBar(y1393-1751，高≈屏高 20%)悬浮压盖主滚动区
(Scroll y790-1751)下部 37%——上滑起点公式 y1+0.85h≈1606 恒落入 TabBar，手势
命中链（TabBar→Tabs 横向链）不含 Scroll，垂直滚动事件永远收不到；屏级 90% cap
(1645) 因 TabBar 上沿只到屏高 76% 而失效。4 次换参上滑全部零位移 → swipe_signals
只有 SWIPE_UNVERIFIED → v2.2.65 行②守卫机器判 pass（零 LLM）——假阴性。
实际可滚：同页折叠态 HOME-CLOSE SWIPE_VERIFIED_SIG 滚 3 屏、Row212 三个 110px
图标被裁成 4px 高（内容溢出视口底边之下）、用户手工可滑（手指自然落在 TabBar
之上活区）。**HOME-PORT 同构**（1828×2584，TabBar y2149-2507 压盖 Scroll
y790-2507，信号同样只有 SWIPE_UNVERIFIED——一并修复）。屏级 10%/90% 护栏只防
系统栏不防应用内浮层——「换挡盲区」。

**变更**：
1. **hypium_lib 活区起点**：①模块级纯函数 `_live_swipe_start`（离线可测）：
   活区=滚动容器 bounds 减「非家族浮层」遮挡带——家族=容器祖先链+自身+子孙
   （容器内 Tabs/轮播合法，兄弟 TabBar 压盖=浮层，窗口根是祖先天然免检防全屏根
   误判）；浮层认定=相交+非家族+（带级：高≥8%屏高 且 宽≥30%容器宽 / 点级：
   覆盖候选起点 且 ≥20×20 防细小装饰误伤）；起点 0.85/0.15 公式语义不变改
   **作用于活区带**（up 取最低可用带 85% / down 取最高可用带 15%，屏级 cap/min
   只收紧不推出带外）；可用带高≥48px 且≥6%容器高，无可用带→FATAL。②
   `_swipe_start_y` 统一入口（swipe()/swipe_verified() 每轮起点接入；复用
   find_scroll_bounds 刚落盘的 _probe.json 零额外设备往返；显式传 bounds 时树
   非本轮跳过判遮挡防旧树误伤；树不可读=证据不足不判遮挡）。③新信号
   `SWIPE_START_OCCLUDED`（起点规避进活区）/`SWIPE_OCCLUDED_FATAL`（活区不可用
   回退旧公式——零位移证据不可用于「无溢出」结论，与 NAV_HIJACK 同列：证据
   无效 ≠ 页面缺陷）。④SWIPE_RETRY 由 stdout-only 改双写落盘（判定侧可数实际
   尝试次数）。⑤逃生阀 `HYPIUM_SWIPE_LIVE_ZONE=0`（回退 v2.2.82 公式）。
2. **llm_judge 防假阴性复发**：①`_swipe_static_answer` 增第四不触发条件——含
   SWIPE_OCCLUDED_FATAL 不机器定论 pass（走 LLM，防「换了个盖章人」式假阴性
   复发）；②reason「3 次换点」硬编码改实数计数（SWIPE_RETRY 行数+1，旧 run
   无 RETRY 落盘时退化措辞不倒推）；③新函数 `_swipe_occlusion_note`——
   FATAL/START_OCCLUDED 在场时 UX-H-02 的 LLM 消息自动附【滑动证据注意】上下文
   （只述证据可靠性事实不引导 verdict，判定标准仍以决策表为准；沿用 v2.2.53
   单位口径块的上下文注入先例）。
3. **文档**：verification-rules.md v1.1.0（「滑动安全区域约束」增容器级浮层
   活区节 + 执行侧第 6 条起点活区护栏 + 判定侧遮挡口径 + 信号速查表 2 行）；
   stage3-test-exec.md v3.3.23（hypium_lib/llm_judge 资产行 + A3 UX-H-02 增补 +
   footer）。

**回归**（离线 25 断言全绿，regress_live_zone.py）：A 组 HOME-LAND 起点
y1606→y1302 规避进活区（活区 y790-1393 的 85%）、非 FATAL；B 组 HOME-CLOSE
起点 y1598→y1615 微调（顶 Banner 带级遮挡，方向无碍）+ SET 三形态
（FOLD-CLOSE/LAND/PORT）全部无遮挡零扰动——真满屏页守卫路径保持；C 组
guard 六断言（FATAL 拦截/实数计数/旧 run 退化/occlusion note 注入语义/
非 H-02 零影响）；D 组合成场景（浮层全覆盖 FATAL/容器内子孙浮层家族豁免/
畸形输入兜底/细小装饰不误伤）。**真机回归（2026-10-12 复放完毕，Pura X
6HQ0226213000123 在线，run-20261012-125002 七例重跑+全量重判，通过率 85%）**：
A 组 HOME-LAND——SWIPE_START_OCCLUDED（起点 y1606→y1302 规避）+
SWIPE_VERIFIED_SIG（第 1 次滑动即产生内容位移；旧 run 4 次换点零位移），UX-H-02
判定 pass 且证据链修正（旧 run「不可滑动」注记系假证据）；HOME-PORT——规避生效
（y2249→y1945）但树实测 Scroll scrollable='false' 且内容无溢出，**修正认知：
PORT 形态真不可滚、非假阴性**（几何同构推断的误导），SWIPE_UNVERIFIED 为正确
证据、行②确定性 pass 成立；B 组 HOME-CLOSE——起点微调 y1598→y1615 +
VERIFIED_SIG 照常滚动，6/6 pass 对照组零破坏；C 组 SET 三形态——无遮挡信号
零扰动，行②确定性 pass 维持各 6/6。正面效应：HOME-LAND UX-H-03 新增 fail
（装饰条 6.67:1 宽高比失真）为滚动后新证据暴露的真实视觉缺陷（旧 run 滑动失效
从未拍到滚动后内容）；UX-H-06 fail 为旧 run 既有发现，非回归退化。

**二期待办**（基线联动，本版未动 ux_judge_prompts.json 2.6.2 / 基线
agent_ux_health.md v4.11）：H-02 决策表 prompt 增「浮层遮挡=采集失效非页面
缺陷」行级口径——本版 LLM 路径的【滑动证据注意】上下文注入已覆盖主风险。

## v2.2.82（2026-10-12）——强行补 ID + 模拟器实测分类（截图串设备根因修复）

**动机**（用户两项裁决）：①「强行补 ID，不然全部走 text，hypium 脚本健壮性
存在问题」——v2.2.81 已建 ID 优先定位，但 demo 业务节点不声明 .id() 则永远
走 L2 text；②「模拟器设备类型识别有问题，大量截图串掉了」。

**变更 1：id_injector.py（强行补 ID 工具，8 断言 selftest）**
- 静态扫描 ArkTS 页面源码，给「有 onClick 的组件」在属性链注入语义化
  `.id('{页面}_{组件}_{语义|序号}')`；单行式（`Row().onClick(..)`）行内插、
  多行链在 onClick 前插；已有 .id( 幂等跳过（二跑零新增）；--dry-run 只出
  报告；id-injected.json 供 probe 对账+阶段2 消费。
- 实战：ExerciseAndFitness1.0.2 注入 78 个（306 文件扫描）→ ohpm install
  （构建前置，模块解析 27 错根因）→ assembleHap（未签名模拟器直装）→
  uninstall && install → SafePage 首启弹窗树上见 SafePage_button_1/2 →
  首页 HomePage_image_1 → click_smart L1 命中（LOCATOR_LAYER 打印）。
- script_template 规则 11.5 增 a0：probe 树 id="" 比例高时先注入再 probe。

**变更 2：模拟器设备类型实测优先（classify_device 模拟器分支）**
- 根因（三台实况探明）：模拟器 name/model 全是 "emulator"（fold/tablet
  关键词全不命中），devicetype 折叠模拟器报 phone；且**模拟器重启后端口
  漂移**——5555 注册表 tablet 实测 phone（1320x2856 直板）、5559 注册表
  phone 实测 tablet（2880x1920）→ 旧逻辑按错位注册表标形态 → 截图串设备。
- 模拟器判定链（实测优先）：①screen_count≥2（RenderService 内外双屏同报，
  5557 实况 2 屏）→ foldable 硬信号；②devicetype 平板词 → tablet；③宽高比
  =max/min ≤1.6（2584/1828=1.41 展开态近方形 vs 2856/1320=2.16 直板）→
  foldable/phone；④无实测信号兜底 sn_registry（旧语义保持）。注册表与实测
  冲突 → WARN_EMULATOR_SN_MISMATCH 以实测为准。
- _probe_one 采集 screen_count；devices_json 路径透传；selftest 36→41 断言
  （+双屏/宽高比/漂移防御场景）。

**回归**：id_injector 8/8、device_gate 41/41、id_probe/login_gate/
version_lint/judge_fixtures 全绿；真机三台分类输出+漂移 WARN 抓获；
click_smart L1 真机命中。

## v2.2.81（2026-10-12）——ID 优先分层定位（用户裁决：优先用 ID）

**动机**：存量 23 个生成脚本统计——click_text 115 / BY.text 142 / BY.type 30 /
**BY.id 0**，100% 纯文本定位。用户裁决「优先用 ID」。根因：demo 业务节点未声明
.id()（3-0 设备树证据：可点击节点 id=""，树里仅有的 id 全是 StatusBar/session
系统 UI）；且用例脚本侧从未消费 3-0 已抓的 ID 数据。

**变更**：
1. **hypium_lib 新增 `find_smart` / `click_smart`**：L1 `BY.id`（稳定，不受文案/
   多语言/改版影响）→ L2 `BY.text`+语义自愈（复用 semantic_text_node）→
   L3 `BY.type` 兜底；每层命中打印 `LOCATOR_LAYER` 留痕（报告可审计哪些控件
   还在 L2 层，倒逼 demo 补 ID）。
2. **id_probe `export_id_map()`**：probe 主流程顺带导出 `id-map.json`——每页
   「有业务 id 的可点击/可校验节点」（StatusBar/session/status_bar 系统前缀
   剔除），{pages: [{page, nodes: [{id, text, type}]}]}。
3. **script_template 新规则 11.5**：所有交互/校验点定位优先级 id > text >
   type；生成侧必查 id-map（有 id 传 ident，无 id 传 text）；id-map 为空页
   text 现状不阻塞；demo 补 .id() → 重跑 probe → 脚本零改动自动升级 L1；
   旧 click_text 保留兼容，新脚本一律 click_smart。

**统计基线**（HomeStay1 run-20261010-230349，23 脚本）：click_text 115 /
BY.text 142 / BY.type 30 / BY.id 0 → 目标：id-map 覆盖节点全 L1。

**回归**：hypium_lib/id_probe compile + click_smart 真机三层降级验证 +
id_probe --selftest + version_consistency_lint。

## v2.2.80（2026-10-12）——登录预置条件模式（用户裁决：登录是预置条件，不是导航步骤）

**动机**：v2.2.79 的 exclude_keywords（排除上游页特征词）不够通用——词表因 app
而异且可能误判。用户裁决：**根据业务场景分析是否需要登录，将登录作为预置条件
优先执行，然后再进行其他操作**。

**变更**：
1. **hypium_lib 新增 `precondition_login()`**：在任何导航之前调用——探测登录态
   （到我的页检查「华为用户/去登录」）→ 未登录走 mock 链（勾协议→一键登录→
   确定候选词）→ 确认登录成功 → 回首页。登录后导航不再撞登录墙。
2. **script_template 规则 12 重写**：preconditions() 函数在 navigate() 之前
   执行登录（不是导航中恢复）；needsLogin 判定：3-0 login_signals + 源码
   isLogin 守卫；case.json 增 needsLogin 字段。
3. **v2.2.79 的 navigate_to/exclude_keywords 降为辅助**——预置登录模式下
   不需要（verify_page 只用目标页独有词即可，无需排除词）。

**对比**：
| 方案 | 流程 | 问题 |
|---|---|---|
| v2.2.79 navigate_to | 导航→撞墙→login→重走链 | 两次导航，慢且依赖 exclude_keywords |
| **v2.2.80 precondition_login** | **登录→导航→verify** | **一次导航，干净确定** |

**回归**：precondition_login 真机验证（已登录跳过/未登录走链/确认成功/回首页）+
verify_page 简单模式验证 + compile + 既有 selftest 全绿。

## v2.2.79（2026-10-12）——verify_page 三层防线 + navigate_to 登录墙感知导航（run-20261012-035336 13 例 page_mismatch 回灌）

**动机**：FEEDBACK 页全形态 verify_page 误通过——expect_keywords「反馈」命中了
「意见反馈」入口文本（我的页菜单项），实际页面还是我的页/登录墙→judge 正确判 pm。
13 例 pm 中 12 例为此根因（FEEDBACK×6 + LOGIN×3 + ADAPT-TRC×3 同路由）。

**变更**：
1. **verify_page 精确化**：①expect_keywords 应为目标页独有元素（生成侧约束）；
   ②新增 exclude_keywords（排除上游页特征词——含排除词即 MISS）；③新增
   require_all 严格模式；④登录墙自动检测（命中词表打 LOGIN_WALL 非 NAV_MISS，
   dump login_wall_{name}.json 存证）。
2. **navigate_to 登录墙感知导航（新 API）**：逐步执行导航→verify→撞登录墙
   自动调 login_handler→登录后**从头重走导航链**。参数：target/steps/
   expect_keywords/exclude_keywords/login_handler/max_retries。
3. **script_template 规则 12 升级**：三层防线说明+ navigate_to 用法示例+
   「expect_keywords 必须目标页独有」生成侧约束。

**回归**：hypium_lib compile + verify_page 三模式冒烟（宽泛/排除/登录墙）+
navigate_to 参数校验 + 既有 selftest 全绿。

## v2.2.78（2026-10-11）——执行层页面核验 verify_page（B06-UI-001 收银台 5 轮调试回灌：69 项 page_mismatch 根因）

**动机**（Mall run 69 项 page_mismatch 分析：脚本 CASE_DONE ≠ 到达目标页——judge
的页面核验为时已晚，脚本已跑完无法自动修复）：B06-UI-001 调试发现 4 层嵌套断链
（立即购买→规格弹层〔非直跳〕→ 选规格+确定〔不选无效〕→ 登录墙〔内存态重启即失〕
→ 弹窗按钮「确定」非「确认」），5 轮 14min 才走通。

**变更**：
1. **hypium_lib**：新增 `runner.verify_page(name, expect_keywords)` 公开方法——当前页
   树含任一关键词即通过（PAGE_VERIFY OK）；全不中打印 NAV_MISS（含当前页前 5 条文本
   供诊断）+ 可选 dump nav_miss_{name}.json 存证。
2. **script_template 规则 12**：①导航链每步后必须 verify_page（无 verify=盲走）；
   ②交互弹层先完成必选交互再点确定（规格选择类 UI 直接点确定静默失败）；③确认按钮
   按候选词表 ['确定','确认','OK'] 匹配；④内存态登录（AppStorageV2）每个可能触发登录
   的步骤后都要检测登录墙并内嵌 mock 链。
3. **教训文档**：lesson/B06-UI-001-debug-lesson.md（5 轮调试全程记录+5 条可泛化规则）。

**回归**：hypium_lib compile + verify_page 冒烟 + 既有 selftest 全绿。

## v2.2.77（2026-10-11）——设备管理+登录管理双增强（Express run 26 page_mismatch 回灌）

**变更**：①device_coverage.py --pre/--post（执行前缺设备提醒+执行后未覆盖补充提醒，
四大主类型 phone/foldable/trifold/tablet + 折叠家族 wide/standard/small）；②
parallel_exec.py + exec_worker.py（多设备并发执行——设备间并行、设备内串行+逐例判定）；
③login_gate.py --pre-exec 三选（manual 120s 手动登录复核 / mock AI mock 链含
recover_app 兜底 / skip 标记登录用例跳过不进分母产 login-skip-list.json）；
④script_template 规则 11。

**回归**：三新文件 compile；device_coverage --pre/--post 对 Express run 离线验证；
login_gate selftest 5/5 + --pre-exec --help。

## v2.2.76（2026-10-10）——自愈导航 + 登录健壮性 + ID 优先生成（run-20261010-162324 WebShortDrama 回灌；用户裁决：零新增硬门禁，漂移自愈不拦截；生成 ID 优先严禁坐标点击）

**动机**（WSD run 83min 修复轮归因）：route-map 文案臆造 ×2（「充值」实为锁集层开通
按钮、「问题反馈」实为「意见与反馈」）各烧一轮返工；无 id 无文本搜索 icon 补错分支
×2 轮；聚合登录 SDK 崩溃把应用打入坏状态连环拖死 5 例（现场考古 bm clean 43min）。

**变更**：
1. **hypium_lib**：①`semantic_text_node` 纯函数 + `runner.click_text`（BY.text 精确→
   树内语义匹配〔子串→2 字滑窗交集≥1+长度差≤8 约束〕→组件级点击，
   TEXT_FALLBACK_HIT 留痕）；②`runner.recover_app`（aa start→bm clean -d 复位→
   再拉起）；③clear_popups 增 `LOGIN_MOCK_CONFIRM_RE`（是否先模拟登录成功/模拟
   验证码登录成功——按钮=确认走 auth_chain）+ 每轮健康哨兵（弹窗点击后前台丢失→
   recover_app 一次，失败中止不空转）。
2. **id_probe**：`--check-ids id1,id2` 快验（重建重装后 30s 确认 id 上树）；id-demand
   增 `anonymous_clickables`（icon-only 入口清单，3-0b 补 id 优先对象）与
   `login_signals`（登录墙信号，画像/排尾编排输入）。
3. **script_template**：规则 1 重写（ID 优先：BY.key > click_text 自愈 > BY.type；
   严禁坐标点击，icon-only 一律补 id；文案以实采树为准）；规则 10（登录三级降级链
   L1 标准→L2 mock→L3 放弃，尝试 ≤2 次+健康哨兵+app_crash blocked 继续其余；
   SDK crash_risk 用例排尾）。

**回归**：semantic_text_node 冒烟三例（问题反馈→意见与反馈/精确/长文本不误报）+
root_has_mock_login + compile + id_probe 15/15 + judge-fixtures 14/14 + device_gate
36/36 + login_gate 5/5 + version lint rc=0。

## v2.2.75（2026-10-10）——评测地基三件：版本记账门禁 + 判定标记 golden 回归 + 文档检索性（TOC/SKILL.md 二次瘦身）

**动机**（skill-creator 视角的现状分析产出——三处结构性短板，全部便宜且直接）：
- **记账失手 ×2 实证**：SKILL.md metadata.version 漂移在 2.2.57（实际 2.2.68，跨 11 版）；
  id_probe v2.2.69 特性只写 docstring 未进 CHANGELOG——「升版本→CHANGELOG→SKILL footer」
  三处手工同步靠自觉必失手，违反本仓「防线优先机械门禁」不变量。
- **判定标记回归不落地**：overflow_risk/flat_slot/flush_sb/img_ratio_risk 四类标记全部来自
  真实 run 漏检回灌（v2.2.66/68/72），「回归 29 断言」散在 CHANGELOG 叙述里每版手工重跑，
  改启发式时无一键回归。
- **检索成本**：stage3（585 行）/size-layout（487 行）无目录超 300 行 TOC 线；SKILL.md
  资产表行密度失衡（Top5 行 1300-2900 字符，37KB 全文每次触发全量进 context）。

**变更**：
1. **assets/version_consistency_lint.py（新）**：SKILL.md metadata == CHANGELOG 顶条目 ==
   footer 三方硬对账；目录名落后内容版本软告警（目录内升版惯例——提示该出包）；
   agent_ux_health.md 补机读版本头「基线版本：v4.11」（纯元数据，判定标准零改动），
   prompts 库 2.6.2 与基线版本一并打印供人工核对联动不变量。
2. **evals/judge-fixtures/（新）**：test_judge_fixtures.py 14 断言——真实树负样本×2
   （empty/sheet 零误报）+ 真实树真阳性保留（home 树 1208×84=14.38:1 横条图→
   img_ratio_risk，PZ-10 邻接形态）+ 定向变异正样本×3（22 字标题×569×63 槽→
   overflow_risk；151×19 扁槽贴状态栏底 137→flat_slot+flush_sb；905×157→
   img_ratio_risk）+ 阈值边界×4 + 图例常量完整性。fixtures 从
   run-20261010-110449 真实树拷贝；变异构造复刻 v2.2.66/68/72 三起事故签名。
   **首跑即抓到真阳性**：real_home_72fp_title 树存在 14.38:1 内容图——「零误报」
   假设被修正为「真阳性保留」断言，正是 golden 回归的价值。
3. **TOC**：stage3-test-exec.md（15 节）+ domain-checkpoints/size-layout.md（7 节）。
4. **SKILL.md 二次瘦身（37.0→28.3KB，-24%）**：资产表 11 个肥行重写为「职责一句+
   关键不变量短句+版本演进见 CHANGELOG」（行为契约本就双写于工具 docstring，
   L2 常驻层只留运行时必知）；原则 3 巨段（2881 字符通道演进史）压缩为运行时契约
   （演进史归 CHANGELOG/registry）；阶段 3 环境准备段同理（1711→1064 字符）。
   L2 常驻 token 估算 ~9K。
5. **stage3 v3.3.22**：TOC + judge-fixtures 指针（无规范性变更）。

**回归**：version_consistency_lint rc=0（含基线版本头机读）；judge-fixtures 14/14；
id_probe selftest 15/15；device_gate 36/36；login_gate 5/5；全部 py 文件 compile 通过。
**AGENTS.md 回归清单同步**（本仓根）：+version_consistency_lint、+judge-fixtures。

## v2.2.74（2026-10-10）——3-0 提效三则跨线移植：锚点预检 + 页间复位 + 启动收敛（v2.2.70 本地线并入 v2.2.73 简化基线，全部为诊断/工具增强，零新增门禁）

**动机**（run-20261010-110449 Notes1.0.5 全量测试 3-0 阶段 52min 耗时分析；该轮
在 v2.2.68 目录本地演进为 v2.2.70〔锚点预检/页间复位/ensure_anchor〕，本条将其
移植到 v2.2.72/73 简化基线——与「补 ID 后不强制 verify」的边调边加模式正交）：
- 锚点返工 ×2 轮（~9.5min）：expect_ids 锚点挂 Column/无 onClick Image/Scroll 上
  （category_sheet/mine_avatar/setting_scroll 三形态）——flat 断言集只认「有
  text 或 clickable」节点，这类 id 验不到也定位不稳；边调边加模式下会在用例
  执行期以「BY.key 找不到→text 兜底→可能点偏」形态暴露，代价更高。
- 页间连续态假设崩塌（~4min）：上页停弹窗/编辑页 → 温和 start_app 不重置路由
  → NavigationLost 硬炸链 → 手工拆逐页跑。
- 开屏广告偶发 + 进程级登录态（~7min）：start_app True 只代表前台包名正确
  （广告页渲染在 app 窗口内）；裸 sleep/单轮 clear_popups 管不住链式弹窗。

**变更**：
1. **id_probe.py**：①`classify_missing`/`_ids_on_tree` 纯函数——缺失逐项分类
   weak_anchor（id 在全量树但 flat 断言集外：处方=挪挂载点，重建重装无效）/
   missing（真缺失：条件渲染/错页/构建链）；probe 轮对 spec 已填 expect_ids 即
   预检（ANCHOR_PRECHECK 打印 + id-demand.json anchor_check 字段）；可选 verify
   的 missing 逐项标 kind 诊断分流（verify 仍是 v2.2.73 口径的可选工具）。
   ②spec 顶层 `resetBetweenPages: true`——页间 force-stop 冷启复位，load_spec
   校验、probe/verify 同源生效。
2. **hypium_lib.py**：新增公开方法 `ensure_anchor(anchor_key/anchor_text,
   timeout, extra_dismiss)`——锚点判定→extra_dismiss 钩子（app 特有弹窗如未
   保存确认 {text:'确认返回', confirm:'确定'}）→clear_popups→前台重拉循环。
   纯新增，不改 start_app/clear_popups 既有行为。
3. **script_template.py**：生成约定第 9 条——启动收敛用 ensure_anchor 替代裸
   sleep；进程级登录态 demo 的内嵌登录模式（已登录早退、登录入口用 id 不用
   可被布局缺陷偏移的文本锚点）。
4. **stage3-test-exec.md v3.3.21**：3-0 三小步后增「提效三则」——锚点选择规则
   （锚 id 挂 text/clickable 节点；容器锚留代码供 LLM 语境、不进 expect_ids/
   脚本定位）、resetBetweenPages、ensure_anchor/内嵌登录。

**回归**：id_probe --selftest 10→15 断言全绿（新增：弱锚点三形态复刻〔容器
Column/无 onClick Image/Scroll〕+ 可断言不误报 + 真缺失分类 +
resetBetweenPages 合法透传/非法拦截两则；既有 10 断言零漂移）；hypium_lib
import + ensure_anchor 存在性 + 全文件 compile；lint 主链路（B13/A7②/占位符/
语法/nav_policy/login_policy/no_cases_scanned）未动。

## v2.2.73（2026-10-10）——3-0 ID 前置闭环永久简化：补 ID 后不再强制 verify 复核（--verify 降可选诊断工具 + lint no_id_probe 门禁移除）

**动机**（用户裁决）：「我就想补 ID，补完之后不去判断加的对不对」——verify 硬门禁
（v2.2.63 引入、v2.2.69 增 soft）对当前工作流过重；保留软告警形态会对从不产
id-probe-verify.json 的 run 每次空响，训练忽略告警，故整体移除而非降级。

**变更**：
1. **scenario_coverage_lint.py**：`no_id_probe` 3-0 入口门禁整体移除——lint_run
   删 skip_id_probe 参数、CLI 删 --skip-id-probe、违规判定块删除；docstring 改
   移除注记（原设计见 v2.2.63/69 条目，回滚即按 v2.2.63 恢复）。
2. **id_probe.py**：`--verify` / `--verify --soft` 代码保留、文档标注降为「可选
   复核工具」（诊断「补了没重建/没重装/装旧包/挂错节点」仍有效；产物
   id-probe-verify.json 无消费方，仅供人工复核）。--probe/--selftest 不变。
3. **stage3-test-exec.md**（阶段 3 → v3.3.20）：3-0 四小步裁为三小步
   （probe → 补 ID → 重建重装对账）；原 3-0d 拆「归档 id-supplement.md（必做，
   lint raw_coord_click 降软备案开关）+ verify（可选）」；ID 补齐规范第 0 条、
   资产表 lint/id_probe 两行同步。
4. **口径同步**：SKILL.md metadata 2.2.73 + 资产表两行 + 页脚；app_meta.py 三处
   提示文本（--check-receipt 处方、docstring 互补表述）改「可选」。

**验证**：scenario_coverage_lint.py / id_probe.py / app_meta.py py_compile 通过；
id_probe --selftest 10/10 通过；lint 主链路（B13/A7②/占位符/语法/nav_policy/
login_policy/no_cases_scanned）未动。

**遗留**：四种失败端点（补了没重建/重建没重装/装旧包/ID 挂条件渲染节点）回归
无人拦——兜底为 llm_judge page_mismatch 页面身份核验（停错页判 skip 不假 pass）
+ 用例脚本 ID→text 双路定位；真会漏的是「ID 挂错节点但页面碰巧也到」低概率错位。
--check-receipt 对账（磁盘 vs 装机）仍是独立防线不受影响。

## v2.2.72（2026-10-10）——UX-H-03 增图片宽高比失真子判据 + img_ratio_risk 标记 + 标记清单跨树聚合：run-171131 HOME-001 banner 905×157 拉伸漏检回灌（基线 v4.11 + prompt 库 2.6.2 + 判定输入新标记，不新增检测项）

**动机**（run-20261009-171131 HOME-001-FOLD-CLOSE 01_initial 定向检查实证）：
- 首页 banner 主图 DOM [50,384][955,541] = **905×157px（5.76:1）**，同水平带右邻
  50×157px 碎片条，575px 高 Swiper 容器内图片仅占 157px（27%，矮条化）；视觉模型
  复核确认拼接错位/重影/上下裁切。原检测项无图片比例判据——该页全 pass 漏检。
- FOLD-PORT 孪生态同 banner 达 **2049×157px（13.05:1）**，宽屏形态更严重。

**变更**：
1. **基线 agent_ux_health.md v4.11**：检测项 3「大图大字、页面布局问题」新增
   「图片宽高比失真」**子判据**（不新增检测项，维持 6 项编制，编排仍归静态合并
   action 零新增步数）。判据：内容图（w≥100,h≥40，排除图标/指示点/分隔线）
   宽高比超 [0.25,4.0] 且目视有拉伸/裁切/拼接变形证据判 fail；容器矮条化
   （图高<容器高 40% 且 ratio>3.5）强信号；数值先行强制；背景图豁免仅限
   高度、其失真照判；无内容图不计。验收口径维持 6 条，问题类型「大图大字」
   注明含图片拉伸比例失真。
2. **ux_judge_prompts.json 2.6.1→2.6.2**：UX-H-03 条目并入同款子判据
   （判定标准 4 + img_ratio_risk 联动 + 数值先行 + 豁免 + 无内容图不计）。
3. **llm_judge.py v2.2.72**：
   - `_img_ratio_risk_marker`：Image 类且 w≥100/h≥40 且 ratio∉[0.25,4.0] →
     img_ratio_risk 标记，随压缩树 + 图例进判定输入。
   - `_marker_nodes_block` 扩 img_ratio_risk 点名 + 判定规则句（报数值链与
     最接近常见比偏差，目视定性；合法超宽素材可 pass 须给目视依据）。
   - **标记清单跨树聚合**（本轮穿刺新发现）：policy=all 原只注每朝向**末棵**
     树，banner 类节点在后续滚动树已移出视野——标记随树选择丢失。首轮 e2e
     穿刺：注入树零 img_ratio_risk 行，LLM 自述「树中无标记」并以目视估比
     2.72 编造 pass。治法：清单按 case 全部布局树聚合去重（varargs + 去重），
     点名不再依赖注入树恰含该节点。
4. **口径同步**（示例与说明维持 6 项）：SKILL.md（description/用例表/测试点
   节/资产表 4 行/验收）、stage1（公式/步骤 4/字段表/自检/示例）、stage2
   （示例/expected_result）、stage3（资产表含 2.6.2 版本链/并发说明/判定路径/
   H5 可行性）、   case-format-guide、verification-rules、test-spec-template.json
   ——大图大字项注明 v4.11 起含图片宽高比失真子判据。
5. **SKILL.md 瘦身**：9 个肥行压缩（footer 版本史 + 资产表 4 行行内演进叙述
   →「版本演进见 CHANGELOG.md」指针），84.7KB→36.1KB（-57%）；运行时操作
   契约全保留，93 条版本史以 CHANGELOG 为唯一档（零孤本信息）。旧目录
   multi-form-test-pipeline-v2.2.68 更名存档为「-skill瘦身前」（胖版对照），
   v2.2.72 成为唯一工作目录。
6. login_gate.py 模块 docstring 版本链订正（v2.2.64 → 标注 2.2.70 收尾状态机、
   现行 2.2.72，一行）。

**验证**：
- py_compile 通过；ux_judge_prompts.json / test-spec-template.json json.load
  通过（6 items / 6 detectionItems）。
- **噪声扫描**：run-171131 全量 142 棵树，46 命中全部集中于 3 个真实组件
  （HOME-001 CLOSE 905×157=5.76:1、PORT 2049×157=13.05:1、GUIDE-003 引导页
  2124×267=7.96:1×5 屏），零图标/分隔线误报。
- **e2e 穿刺**（复制 case 目录+清判定产物+真实 qwen3.7-plus 全量 8 图）：
  - 专项穿刺（并轨前 UX-H-08 专项目 prompt）：首轮 pass（标记丢失，见变更 3）；
    跨树聚合修复后同数据判 **fail** 且证据带数值链——显式引用标记节点
    [50,384][955,541]/905×157/5.76:1 + 目视拉丝变形，其余图片 1.07/1.67/1.70
    带 pass 数值链，issues 定位「首页顶部Banner区域」。
  - 并轨穿刺（2.6.2 UX-H-03）：集成链路全通——标记清单注入、标记节点被
    check 显式引用带数值链；用例判 **fail**（字号超标 + 标题矮槽溢出 +
    状态栏侵入 3 项检出）。但 banner 比例失真目视子判据两轮均判 pass
    （「装饰背景无主体」/「有人物比例正常」，两轮说法还互相矛盾）——与
    专项目穿刺的 fail 相反：LLM 目视裁量边界 + 并轨注意力稀释实录。
    已收紧豁免闸（豁免前必须排查同带碎片条/容器错配双量化信号，任一存在
    不得仅凭「未见拉伸」放行）；audit 层硬闸（标记节点 pass 未报双信号 →
    重判）待定。
- 判定输入增量：46 命中去重后清单仅数行（去重按 bounds+标记语）。

**遗留**：banner 目视子判据的 audit 硬闸用户裁决**暂缓观察**（下次真实 run 先看
收紧后豁免闸的表现再定）；GUIDE-003 引导图 7.96:1 属真失真
还是合法宽幅素材，待下次 run 由 UX-H-03 视觉定性；P04 app 侧修复
（HotCoursePage.ets）仍待执行。〔v2.2.69-71 补录与 SKILL.md 版本脚注同步已随
本条目一并完成〕


## v2.2.71（2026-10-10）——llm_judge 标记节点专项清单：压缩树注入后点名 overflow_risk/flush_sb/flat_slot 命中节点，checks 必须逐节点出现（v4.10 升格联动）〔补录〕

**动机**：v2.2.68 起标记随压缩树注入，但图例挂在树尾、8 图一次请求注意力稀释
——run 穿刺中 LLM 对树内标记节点视而不见（H-06 矮槽标题 pass 放行），标记
「可见」不等于「被检查」。

**变更**：`_marker_nodes_block`——树注入后追加「标记节点专项清单」：逐节点点名
（text/bounds/标记语），checks 必须逐节点出现，清单节点未被检查 = 未完成检查；
单树策略（每朝向末棵树）注入（跨树聚合系 v2.2.72 增量）。

**验证**：HOME-001 真实树穿刺——清单注入后标记节点被 check 显式引用（v4.10
升格穿刺 B 组同源数据）。〔补录条目，细节以代码注释与基线 footer 记载为准〕

**遗留**：无独立遗留（img_ratio_risk 扩类与跨树聚合见 v2.2.72）。


## v2.2.70（2026-10-10）——登录收尾状态机（LOGGING_IN/login_completion）+ UX 判定回灌双发：基线 v4.9（UX-H-01 不可操作量化+设计豁免封死）/ v4.10（UX-H-06 overflow_risk 几何推算升格）+ prompt 库 2.6.0/2.6.1〔补录〕

**动机**：①一键登录点击后授权链/账号确认/面板收尾无人值守，LOGIN_ASSIST 兜底
此前仅 method=manual；②run-20261009-171131 判定层回灌两案——UX-H-01 留白
「不可操作」无量化口径且设计豁免有漏洞、UX-H-06 overflow_risk 标记只注不判
（复核指令级别，LLM 可无视）。

**变更**：
1. **hypium_lib.py**：LOGGING_IN / login_completion 收尾语境——授权链
   auth_chain + 提示确认词表、掩码账号行 account_row（账号选择页本机号码）、
   面板稳态判据；一键登录（one_tap）点击后自动进入收尾语境并自动续期；
   LOGIN_ASSIST 混合模式（人点一下、剩下全自动）扩至全部 method。
2. **login_gate.py**：trigger_steps dump 树竞态修复（固定 wait 2s → 轮询
   稳态）；三段链+收尾状态机与 clear_popups 登录治理衔接；LOGIN_ASSIST
   人工兜底入口不限于 manual。
3. **基线 agent_ux_health.md v4.9**：UX-H-01 不可操作量化 + 设计豁免封死；
   **v4.10**：UX-H-06 overflow_risk 从「复核指令」升格「几何推算必须给出
   结论」（字形总高 ≈ N×槽高×0.9，与下方紧邻元素间隙 gap 比较，overflow >
   gap → 必然压盖判 fail）；ux_judge_prompts.json 2.6.0/2.6.1 同步。

**验证**：HOME-001 热门课程标题 A/B 穿刺（needle_judge.py：A 现版 v4.8 复现
pass 漏检 → B v4.10 几何推算 fail 检出）；登录收尾真机 --ensure 端到端实测
未跑。

**遗留**：login_gate.py 模块 docstring 仍标 v2.2.64（内容已述及 v2.2.70 行为，
版本号同步挂起）；登录收尾 --ensure 端到端实测待跑。〔补录条目〕


## v2.2.69（2026-10-09）——id_probe --verify --soft（advisory 软门禁）：导航断页不炸链，全量收集一次人工确认〔补录〕

**动机**：--verify 默认 hard——导航断页即抛 NavigationLost 中断整段执行，单页
断链导致全量 ID 体检收不到，无法「收集全部问题一次人工确认」。

**变更**：`--soft` 软门禁——断页记 lost_log（page/step/error/expected/actual
即现场）→ force-stop 冷启复位（skipGuide 直达主态）续收下一页，断页不 yield
树（树无断言意义；复位不保证后续页可达，不可达页同样只记不断——soft 的价值
是全量收集不是保证全绿）；缺失/断页仍 rc=1，但产物 gate="advisory"，消费端
（run_batch 等）据此放行执行（用例脚本 ID→text 双路兜底），全量 missing/
nav_errors 清单随报告人工复核。默认仍 hard：缺失即拦停整段执行。

**验证**：--selftest 离线断言全绿；run-171131 前置 id-probe --verify 全命中
（17:59:43 ok:true——该 run 的「26 分钟空窗」即 agent 据此补 ID+重建，非用户
改码）。

**遗留**：无。〔补录条目，日期按代码时间线回溯〕


## v2.2.68（2026-10-09）——UX-H-06 垂直轴扁平槽/贴状态栏标记 + 编造几何审计：run-191002 HOME-001/AGREEDIALOG-007 双案漏检回灌（基线 v4.8 + prompt 库 2.5.0 + 判定输入双标记 + audit 新警告）

**动机**（run-20261008-191002 ExerciseAndFitness1.0.2 两起 H-06 漏检实证）：
- **HOME-001**：页面标题「首页」a11y 槽位 [50,113][201,132]（151×19px，2 字≈75px/字）
  紧贴状态栏底（112）仅 1px——渲染字形垂直溢出压状态栏时间/图标，14/14 用例 H-06
  全 pass，15/16 判定把标题槽位几何数字写进 checks 当放行证据。a11y bounds 是退化
  布局槽位而非渲染字形外接框；同 app 22 字课程标题槽高 7px/15px、CE1「0-3岁」14px
  同签名（跨 app 泛化）。
- **AGREEDIALOG-007-FOLD-PORT**：隐私弹窗标题 [675,113][1550,196]（875×83px、20 字
  ≈44px/字卡单行临界）槽顶 113 贴状态栏底 112——CLOSE 双胞胎同几何目视确认首行压
  状态栏判 **fail**（引用真实数字）；PORT 却判 pass，check 编造「标题起始 y≈130px、
  垂直间距约18px」、reason「约17px安全间距」——DOM 三棵树均为 y=113/1px，**证据
  数字与判定输入直接矛盾**。四层根因：①垂直轴 DOM 盲区（v2.2.66 overflow_risk 只堵
  水平轴）；②prompt「DOM 非无遮挡充分依据」被反用为 pass 证据；③A6 只抓零数字
  笼统话术，有数字（哪怕是编的）即豁免；④无 evidence-DOM 数字交叉校验。

**变更**：
1. **基线 agent_ux_health.md v4.8**：H-06 判定标准 1 增「[flat_slot]/[flush_sb] 标记
   节点 bounds 间隙数字不得作为无遮挡依据」；新增「扁平槽位与贴边签名的强制目视」节
   （两类标记语义 + 双案实证 + 证据数字溯源：checks/reason 坐标须与 DOM 实际 bounds
   一致，禁止「≈」估算编造）。
2. **ux_judge_prompts.json 2.4.0→2.5.0**（H-06 1576→1945 字符，其余 5 项零漂移）：
   检查方法句扩三类标记复核（overflow_risk 水平轴 / flat_slot 垂直轴扁平槽 bounds
   不可信 / flush_sb 贴状态栏禁以 1px 槽位间隙放行）；输出要求增证据数字溯源条款。
3. **llm_judge.py**：
   - `_flat_slot_marker`：槽高 1-23px 且含 CJK、每 CJK 字符宽≥40px → flat_slot 标记
     （双 run 全量树扫描零误报，仅命中页面/卡片标题类）。
   - `_status_bar_bottom`：预扫树中 statusbar 节点取状态栏底 y（无则 0——不启用贴边
     标记，宁可漏标不可错标）。
   - `compact_layout_tree`：叶子文本节点附加 flat_slot + flush_sb（槽顶∈[状态栏底,
     +2px]）标记，与 overflow_risk 互补；`_TREE_MARKER_LEGEND` 图例扩三标记语义。
   - `audit_judgment` 增 `fabricated-geometry`（仅 UX-H-06，`tree_flush_flat` 由
     judge_item 从判定树 blob 计算）：树含贴边节点 + verdict pass + checks/reason
     「状态栏」同句声称间距/间隙≥8px 与 DOM 直接矛盾 → 警告。
   - `needs_rejudge`：fabricated-geometry 旁路零数字规则（数字在场但错误，A6 原条件
     永不满足），强制补证据重判一次。
4. **回归 29 断言全绿**：标记单元矩阵（首页 19px 标/底部 tab 37px 不标/时钟无 CJK
   不标/h=24 越界不标）+ 真实树四案（HOME-001-CLOSE 顶部首页双标 + 底部 tab 零标 +
   05_scroll_1 课程卡 h=15 仅 flat、PORT 22 字标题 h=7 flat、AGREEDIALOG-PORT 标题
   flush 非 flat + 底部按钮零标、CE1「0-3岁」跨 app）+ 全 run 183 树噪声扫描
   （flush_sb 节点 y1 全∈[112,114]、flat_slot 槽高全≤23）+ fabricated-geometry
   六格矩阵（事故复盘命中/无树标志不命中/真话 y=113·1px 不误伤/fail 不审/非状态栏
   同句 75px 不误伤/reason 单独编造命中）+ A6 矩阵（旁路触发 + 三不回归）+ 图例与
   prompts 版本。
5. **文档**：SKILL.md 2.2.68（基线行 v4.8、llm_judge 行、prompts 行 2.5.0、footer）；
   stage3-test-exec.md 3.3.19。

## v2.2.67（2026-10-09）——UX-H-04 键盘焦点语义 + 遍历契约 + 证据缺口 lint：FEEDBACK-004 误判回灌（基线 v4.7 + prompt 库 2.4.0 + lint/judge 双层防线）

**动机**（run-20261008-211830 UX-HEALTH-FEEDBACK-004-FOLD-PORT 误判实证，ChildrenEducation1
意见反馈页）：UX-H-04 判 fail——issues 称「点击‘联系方式（选填）’输入框唤起键盘后输入框
被遮挡约 25px」。用户实测指误：点击「问题描述」（TextArea）时键盘弹出、页面自动上移，
非聚焦的联系方式（TextInput）底部被键盘临时盖住；而**直接点击联系方式时页面进一步
上移并不遮挡**。脚本 hypium_script.py L56 只点击了 TextArea（问题描述），从未点击
TextInput（联系方式）——LLM 叙述了一次从未发生的点击。三层根因：①**执行缺口**——
上游协议「遍历所有输入框，每个仅点击 1 次」没落进生成契约（意图映射表/模板/lint 均无
遍历要求），联系方式自身聚焦态无证据；②**判定语义缺口**——H-04 prompt 判定标准
「任何一个输入框被遮挡即判失败」缺焦点限定，非聚焦框被键盘临时覆盖（表单滚动正常
行为）被计入问题；③**叙事幻觉**——issues/checks/reason 叙述了未发生的操作，reason
带数字（25px）绕过 A6 泛化重判（与 HOME-001/MINE-010 同族盲区）。

**实现**（四件 + 文档）：

1. **基线 agent_ux_health.md v4.7**：H-04 整节重写——执行步骤遍历全部输入类控件
   （TextInput/TextArea/RichEditor/SearchField/Editor 等，含仅有占位提示的；每框仅
   点击 1 次各采一张 03_keyboard_after_{n}）；判定标准改焦点语义：每框只以自身聚焦
   截图为判、非聚焦框被键盘临时覆盖不计、「任何一个输入框被遮挡即判失败」准确口径
   =每框自证结果并集；证据缺失标注不臆断；issues/checks/reason 禁止叙述未发生的
   操作；DOM 消失规则限定该聚焦框。
2. **ux_judge_prompts.json 2.4.0**：H-04 prompt 重写（479→889 字符，其余 5 项零
   漂移）——【焦点语义】【非聚焦框不计】【整体口径】【截图语义】【证据缺失不臆断】
   【叙事真实性】【DOM 消失】【跳过条件】【输出要求】九节。
3. **执行契约三处同步**：stage3-test-exec.md 意图映射表键盘行改「遍历全部输入类控件，
   每框 1 次各采一张」；script_template.py 规则 3 硬前缀说明改 03_keyboard_after_{n}
   逐输入框语义；scenario_coverage_lint.py 增 **keyboard_traversal 软告警**——键盘态
   捕获存在时代码行（去注释）引用 ≥2 种输入类控件（BY.type 精确词）而 after 张数<
   类型种数 → 疑未遍历（软级防三目兜底单类型页误报；FEEDBACK-004 原脚本真阳性命中）。
4. **llm_judge.py keyboard_coverage_warning**：仅 UX-H-04——判定用树输入类节点数
   （与 no_text_input det 词表同口径：type 词表或非空 hint）> 键盘态截图数
   （03_keyboard_after_*）→ audit_warning **keyboard-coverage**（确定性口径、不否决、
   needs_rejudge 排除不触发 A6——缺截图重判补不出，需重执行补采）。

**回归**（20 断言全绿）：FEEDBACK-004 真实 captures.json+树命中警告（2 输入框>1 张
after）；补第 2 张 after/H-06/无树三阴性不触发；A6 排除矩阵（keyboard-coverage 单独
不重判/混合 generic-reason 照判/checks-coverage v2.2.66 语义保持）；deterministic_skip
有输入页面照常送 LLM（词表未动）；lint 阳性（原脚本命中，附注含 TextArea/TextInput 与
张数）+双阴性（两类型各一张/单类型单张）；prompts version=2.4.0 且 H-04 含焦点语义；
三 py 文件 compile 通过。

## v2.2.66（2026-10-09）——UX-H-06 视觉细则回灌 + 溢出注记 + 覆盖 lint：HOME-001 标题压标签漏检回灌（基线 v4.6 + prompt 库 2.3.0 + llm_judge 溢出启发式/audit 扩展）

**动机**（run-20261008-191002 UX-HEALTH-HOME-001-FOLD-CLOSE 漏检实证）：热门课程
卡片 22 字标题「你真的会跑步吗？关于跑步机的正确使用训练(课程)」在 569×63px 单行
槽位，实际渲染换行 2 行、第二行压盖下方「难度：初级/50分钟」标签行——用户截图指认
属实，但 UX-H-06 判 pass。三层根因：①**DOM 结构性盲区**——a11y bounds 报布局槽位
而非渲染文本外接框，树里标题底边 1773 与标签顶边 1779 有 6px「干净」间隙，重叠在
数据层不可见（8 棵树全扫描唯一命中是状态栏时钟父子嵌套假象）；②**LLM 目视漏检**
——image_policy=all 一次 8 图注意力稀释，checks 仅 3 条粗意图违反 H-06 prompt「按
截图×区域」要求；③**审计链盲区**——reason 带数字绕过 A6 泛化重判（与 MINE-010
同族）。前置审计另发现：ux_judge_prompts.json H-06 在从基线/UX-base 提取时把视觉
细则压缩丢失（半透明遮挡/层级穿透/调试层忽略/origBounds 禁令/间距大-中间元素/
Web 旁文本/元素对清单模板/小艺建议条——基线 agent_ux_health.md 与 references/
UX-base/agent_zhedang.md 均已有，仅 JSON 缺）。

**实现**（四件 + 文档）：

1. **基线 agent_ux_health.md v4.6**：UX-H-06 判定标准 2 补半透明遮挡/层级穿透
   （底层穿透上层显示，跨截图对照排除滚动位移后定性）两形态+水平相邻控件像素
   交集即重叠；规则 4 底部遮挡对象补小艺建议条；新增「文本溢出风险注记」节——
   [overflow_risk] 标记语义（复核指令非结论，HOME-001 实证数据内嵌）。
2. **ux_judge_prompts.json 2.3.0**：H-06 prompt 回灌（747→1576 字符，其余 5 项
   零漂移）——视觉前置检查+调试层忽略+「DOM 非无遮挡充分依据」+顶部仅视觉禁
   origBounds、DOM-截图矛盾强制复核两条（间距大有中间元素/文本紧邻 Web 组件）、
   overflow_risk 标记语义与复核要求、规则 2 补半透明/穿透、规则 4 补小艺建议条、
   输出要求改「checks 按截图×区域给结论（每张截图至少 1 条，覆盖全部截图）」。
3. **llm_judge.py 溢出注记**：compact_layout_tree 对叶子文本节点跑单行槽位溢出
   启发式（槽高 30-90px 单行、字号≈槽高×0.8、CJK 加权〔全角 1.0/半角 0.5〕宽
   >槽宽×1.1 → 附 overflow_risk 估行数标记；组合文本容器〔子树有文本，如时钟
   Flex〕/多行槽位〔>90px〕/短文本〔<8 字〕不判防误报），随 json.dumps 进判定
   输入，树尾统一图例 _TREE_MARKER_LEGEND 解释语义。
4. **llm_judge.py audit checks-coverage**：audit_judgment 签名扩 (item_id,
   n_images)——仅 UX-H-06 且 n_images≥2 时 checks<截图数 → audit_warning
   （未逐屏给结论；HOME-001 实证 8 图 3 条粗意图照样 pass）。标警告不否决；
   needs_rejudge 排除该警告不触发 A6 重判（reason 量化补强治不了覆盖缺失）。

**回归**：HOME-001 真实树 01_initial.json 经 compact_layout_tree 139 节点**唯一
命中**漏检标题（估 2 行超单行槽位）零误报（副标题/难度标签/50分钟/时钟组合/多行
卡标题均不触发）；audit 范围矩阵（H-06 8图3条→命中、9条→不命中、H-01→不漏入、
单图→不触发）与 A6 排除矩阵（coverage 单独不重判/generic-reason 照判/混合照判/
带数字不判）全绿；py_compile 通过。

## v2.2.65（2026-10-09）——UX-H-02 滑动判定决策表化 + 确定性 pass 守卫：MINE-010 误判回灌（基线 v4.5 + prompt 库 2.2.0 + llm_judge det 扩展 pass verdict）

**动机**（run-20261008-191002 UX-HEALTH-MINE-010-FOLD-CLOSE 误判实证）：页面真不可
滚（布局树 Scroll scrollable="false"、子 Column 底边 1689 < 视口底边 2242 无溢出；
swipe_verified 3 次换点〔x=540/669/410〕上滑树内容签名零位移 → swipe_signals.log 仅
SWIPE_UNVERIFIED；占比 82.6%>50% 问题条件也不成立），LLM（qwen3.7-plus）仍把
prompt 允许陈述的「不可滑动」注记升级成 fail、自创「必须验证实际可滑动」强制要求
——违反 ux_judge_prompts UX-H-02 显式规则「无变化不计入问题/禁止仅凭滑动前后截图
一致判 fail」。audit 链未拦：误判 reason 带量化数字，A6 泛化重判（触发条件是
reason 零数字）不命中——「规则写得对但 LLM 不读、审计链结构性盲区」需要机器防线。

**实现**（三件 + 文档）：
- **基线 v4.5**（agent_ux_health.md）：UX-H-02 节判定决策表化——4 行显式 verdict
  （行①无垂直滚动组件 skip / 行②滑动证据全部无变化 pass〔任何占比，注记「不可
  滑动，不计入」+占比〕/ 行③有变化+>50% pass / 行④有变化+≤50% fail——**唯一
  fail 行**）；语义要点：占比只在「有变化」前提下考察，无变化时占比仅注记；本项
  只惩罚「确实能滚但滚动区太小」。v2.2.58 抖动交叉核对降为行②取证细则（全部证据
  无变化才落行②，禁止仅凭 01 对一致判 fail）。
- **prompt 库 2.2.0**（ux_judge_prompts.json）：UX-H-02 prompt 同步决策表（1372
  字符，检查步骤按行号落 verdict；其余 5 项不动）。
- **llm_judge det 机制扩展 pass verdict**：DET_SKIP_RULES 增 `UX-H-02:
  swipe_static`——`_swipe_static_answer()` 读 case_dir/swipe_signals.log，含
  SWIPE_UNVERIFIED（树内容签名零位移，天然无状态栏时钟像素抖动）且无任何
  SWIPE_VERIFIED*/SWIPE_NAV_HIJACK → 确定性 pass（deterministic: true、零 LLM）；
  护栏：信号文件缺失/不可读/含歧义信号一律不触发（历史 run 与旧脚本照走 LLM）。
  --no-det-skip 逃生覆盖；det_skipped 计数器语义扩为「确定性前置判定项」。

**回归**：py_compile OK；单元 4 路径（无文件→None / 仅 UNVERIFIED→pass /
VERIFIED 在场→None / NAV_HIJACK 在场→None）；MINE-010 副本 e2e（--rejudge --items
UX-H-02：verdict 翻正 pass + deterministic + tokens=0，result.json 通过计数同步）；
UX-H-04 det-skip 同入口回归不破坏——全绿。

**文档**：agent_ux_health.md v4.5（脚注版本链）；ux_judge_prompts.json 2.2.0；
stage3-test-exec.md 3.3.16（资产表 llm_judge/ux_judge_prompts 两行 + A3 节扩展 +
det_skipped 计数语义 + 版本注）；SKILL.md 2.2.65（同三行 + footer）。

**范围外备注**：audit 泛化重判被带数字 reason 绕过是另一结构性话题（量化在场≠
判定正确），本次不扩——det 守卫已覆盖其最高危形态（规则显式允许的结论被推翻）。

## v2.2.64（2026-10-09）——登录态前置管理：登录从「弹窗清障问题」升维为环境前置状态（login_gate 门禁 + loginState 契约 + 登录治理引擎升级 + lint login_policy 三查）

**动机**（弹窗治理中途触发缺口修复方案.md 评审结论的系统性解）：v2.2.50 登录类
弹窗治理只覆盖 start_app/显式 clear_popups 两个入口——用例中途（收藏/点赞/评论/
下单）触发的登录墙无治理；一键登录前的协议勾选框（不勾则一键登录点了无效）不在
任何词表里；「同意并登录」确认变体、[帐账]号写法分裂等词表缺口零散。逐用例打补丁
的模型本身是错的：登录是**环境前置状态**（与形态门禁 require_form 同构），run 级
前置一次置态，逐例中途撞墙降级为小概率异常留痕。反向缺口同样存在：run-191002 的
4 例「登录页执行UX健康检查」以登录页为检测目标——若 run 默认登录，这类用例的
检测对象会被前置消灭，必须显式声明例外。

**实现**（五件 + 文档）：
- **① login_gate.py 新资产**（步骤 4c 承载）：`--ensure` run 级一次——探测
  （trigger_steps→classify_login_state 树分类）→ 未登录走治理三段链 → 复核落
  login-receipt.json（rc 0/1 硬门禁）；一键登录不可用（设备华为帐号未登）→
  LOGIN_ASSIST 人工兜底（HYPIUM_LOGIN_ASSIST_TIMEOUT 默认 60s/0 关）；
  `--state` 只探测；`--anonymous-reset` bm clean -d 置未登录态（匿名批前置——
  **客户端造数用例禁排匿名批**，数据会被清）；无 login 节/method=none →
  LOGIN_NOT_APPLICABLE rc=0。批排序：anonymous 批最前 → logged-in 批
  --ensure 一次。--selftest 离线 5 断言。
- **② loginState 三态契约**（case.json，生成期必落）：loggedIn（默认缺省，
  lint 按缺省校验）/anonymous（显式——page.name/route 含 登录/login 或
  checkpoints/expected 命中 登录页/登录面板/登录弹窗/一键登录/[帐账]号/未登录；
  UX-H-05 登录弹窗类与 ADAPT 登录页适配类同判「检测目标=登录场景」）/none（app
  无登录能力）。script_template 增 {{LOGIN_STATE_INIT}}（loggedIn→
  expect_logged_in=True；anonymous→auto_clear_login=False 护栏）+
  {{NAV_POPUP_CLEAR}}（loggedIn 非弹窗目标→clear_popups() 兜底；弹窗目标/
  anonymous→空注释留痕——检测目标保护）+ 第 8 条生成约定。
- **③ hypium_lib 登录治理引擎升级**：登录链三段编排——protocol_check 协议勾选
  新类（checkbox 类型+同意词表+两道防误勾护栏：同树登录信号语境门+面积护栏，
  「不同意」永不点；无登录语境的孤立勾选框不碰）→ login_one_tap（[帐账]号
  兼收+「并注册」尾缀）→ 确认词表升正则（同意(并继续|并登录|登录)?/允许全家，
  原全等覆盖逐一兼容）；新增纯函数 classify_login_state(root,
  anonymous_markers, anchor)（匿名标记/已登录锚点树分类，双信号并存取匿名
  保守）；runner 增 auto_clear_login（anonymous 用例置 False——登录类不自动
  治理，privacy/权限/广告照清）/expect_logged_in（撞登录墙打印
  LOGIN_WALL_APPEARED 异常留痕不静默）；POPUP_STUCK 增协议未勾提示 +
  assist_timeout 零动作留痕事件 + POPUP_REMAINING 候选打印。
- **④ lint login_policy 三查**（scenario_coverage_lint）：`loginwall_no_clear`
  硬违规——loggedIn 用例 test_steps 含登录墙高发动作（收藏/点赞/评论/下单/
  关注/订阅/购买/预约）且动作后有后续步骤，但脚本零 `runner.clear_popups(`
  调用（行首锚定防注释误认；判据含「弹窗」的触发即捕获编排除外）；
  `login_state_mismatch` 硬违规——判据/页面命中登录场景信号但 loginState=
  loggedIn（--ensure 会前置消灭检测目标；**run-191002 的 4 例「登录页执行
  UX健康检查」真阳性命中**），反向 anonymous 无信号 → login_anon_unmotivated
  软告警（匿名批有 bm clean+批排序成本，误标不便宜）；anonymous 脚本显式
  clear_popups() → `anonymous_cleanup` 硬违规（会清掉检测目标）或缺
  auto_clear_login=False 护卫行 → `anonymous_login_guard_missing` 硬违规。
- **⑤ id-spec.json 可选 login 节**（3-0a 随导航规格写，login_gate 消费、
  id_probe 不校验不执行）：{method: one_tap|manual|none, trigger_steps,
  anonymous_markers, logged_in_anchor}。
- **文档**：stage3 v3.3.15（步骤 4 loginState 落字段规则/新 4c 登录态前置与
  批排序/意图映射表登录场景族行/弹窗治理节 v2.2.64 段/5b 修复循环 ④ 登录墙
  分流/资产表+lint 行）；SKILL.md 2.2.64（login_gate 行+四资产行增补）；
  弹窗治理中途触发缺口修复方案.md 标记已被本版取代（层 2/2.5 由③实现、层 1
  由前置模型收窄替代）。

**回归**：popup_regress.py 26/26（词表变体/确认正则/语境门/优先级/面积护栏/
classify 全分支）；login_gate --selftest 5/5；lint 合成九路径 9/9（anonymous
合规/缺护栏/误清理、登录信号+loggedIn、登录墙动作有/无兜底、弹窗目标除外、
行内注释不算调用）；run-191002 副本 v2.2.63 基线零漂移（8 raw_coord_click+
no_id_probe+72 软告警不变）+ 4 新 login_state_mismatch 真阳性（该 run 的
UX-HEALTH-LOGIN-009×4——语义正确：历史 run 无 loginState 字段按 loggedIn
缺省判，登录页用例在新契约下必须显式 anonymous，版本敏感性已在 CHANGELOG
说明）。真机验证项（下个真实 run 承接）：--ensure 三段链真机走通、一键登录
不可用路径 LOGIN_ASSIST、anonymous 批 bm clean 置态后登录面板捕获完好。

## v2.2.63（2026-10-09）——导航真实性四层防线：3-0 ID 前置闭环（id_probe 探针/回执/硬门禁）+ lint nav_policy 坐标点击拦截 + 树相对导航 API + judge 页面身份核验（page_mismatch）

**动机**（run-20261008-191002 ExerciseAndFitness 事故实证）：生成器给 40 份脚本内嵌
arrow_tap helper——猜屏幕右缘坐标 `(w-25, c.y)` 打列表项展开箭头；首页内容区两侧各
50px 边距，箭头中心实测 ≈w-68（PORT bounds [2137,825][2175,900] → 中心 (2156,862)），
点击全部落空白、onClick 永不触发。8 份脚本实调（KNOWLEDGE-002×4、HOTCOURSE-004×4），
4 用例整程停留首页；多模态判定把首页截图收作目标页证据，产出 ~16 项假 pass。四层
缺口：ID 补齐凭走读自觉无验证（0 探针）、生成器坐标猜算无静态拦截（0 lint）、执行器
无导航守卫（点击落空静默继续）、判定无页面身份核验（错页照判）。同 run 补判还触发
`--items` 覆盖事故：UX-H-05 局部重判把 result.json 从 4 pass+2 skip 覆盖成 1 项。

**实现**（四层防线 + 两处配套）：
- **① 3-0 ID 前置闭环**（stage3 流程重构，新资产 id_probe.py）：a `--probe` 读
  id-spec.json（每页 steps+expect_ids）真机走查导航链 → id-demand.json（缺失控件
  快照/建议 ID）+ trees/；b 按清单补 .id() 并登记 expect_ids；c 重建重装 +
  app_meta `--check-receipt`（新增 install_receipt：逐产物 sha256+combined 指纹
  +installed_at；--project-root 此模式可省）——防「构建没生效/装的还是旧包」
  （与 v2.2.52 无条件顶装互补）；d `--verify` 全部 expect_ids 树上命中
  （attributes.id 或 key）→ ID_PROBE_OK rc=0 硬门禁，任一缺失 rc=1 回 b。
  op 词表 start_app/click_if_text/click_sibling_image/guard_gone/guard_appear/
  wait/press_back 全树相对定位；--selftest 离线 10 断言含事故 bounds 复刻。
- **② lint nav_policy 三查**（scenario_coverage_lint）：活代码裸坐标
  `driver.click((x,y))` 且同函数块无 `guard_navigation(` → `raw_coord_click`
  硬违规（run 目录非空 id-supplement.md 备案坐标兜底时降软，守卫仍必须有）；
  坐标仅死 helper → `dead_coord_helper` 软告警；未调用 helper → `dead_helper`
  软告警（顺带发现模板第二处死 helper `_shot`）；滑动豁免（坐标 API 本义）；
  函数级活性分析（被调/main/模块顶层=活）；cases/ 空目录 → `no_cases_scanned`
  硬违规——回归实测 cases/ 缺失曾静默 PASS 假绿，「没查」不能当「查过」；
  **3-0 入口门禁 `no_id_probe`**：run 目录无 id-probe-verify.json（或 ok≠true）→
  硬违规（「执行过 3-0」此前无机械拦截——verify rc=1 只是内部硬门禁，不跑没人
  知道；借既有 lint 步骤收口防跳过 3-0 直接生成；--skip-id-probe 逃生仅历史
  run 复盘）。
- **③ 树相对导航 API**（hypium_lib）：NavigationLost 异常（**非 skip**，与
  FormUnreachable 严格分家——形态是环境不可抗、导航未达是执行缺陷；自然上抛
  rc≠0 → 5b 处方 1b）；dump_tree()（_nav_tree.json 诊断件）；click_sibling_image
  （find_text_node→sibling_click_target：兄弟中小于 120px 可点 Image 优先、退父容器
  中心，bounds 实算不猜）；guard_navigation（gone/appear 双守卫 BY.text 轻量轮询）；
  纯函数可离线单测。
- **④ judge 页面身份核验**（llm_judge）：SYSTEM_PROMPT 全局规则 7——判定第一步
  核验截图页面身份（TabBar/标题/导航栏特征），整体停留非目标页 →
  verdict=page_mismatch、checks 全 skip、严禁错页判 pass/fail；schema 增
  page_mismatch；summary/03 单列 page_mismatch_items 且剔出分母
  （judged = total - interrupted - page_mismatch）；audit/续判/aggregate_checks
  对新 verdict 自然免疫（不在 pass/fail 词表）。
- **配套 A —— --items 合并回写**：局部重判按 item_id 合并进既有 result.json
  （旧判定保留、计数由合并后 results 重算、__env_block__ 过期合成行弃）——
  修复补判覆盖事故。
- **配套 B —— report_builder INTEGRITY 断言**：逐用例以 verdicts 明细重算
  passed/failed/skipped/interrupted/page_mismatch 对账顶层计数，失配 → 报告
  banner + 控制台 INTEGRITY_WARN（明细是唯一事实源）；page_mismatch 橙徽章
  「页面不符（导航未达·不计分母）」全链展示（行/汇总/指标/分母剔除）。

**验证**：全文件 py_compile PASS；id_probe --selftest 10/10 PASS（含事故箭头中心
(2156,862) 断言）；lint 静态回归 run-191002 副本（40 用例）——**8 硬违规精确命中
8 份实调脚本、32 软 dead_coord_helper、40 软 dead_helper（全 `_shot`，真实冗余）**；
no_cases_scanned 空目录实测拦截；llm_judge 离线回归（page_mismatch 剔分母
pass_rate=9/11=81.8%、合并保留/覆盖语义、03 字段落盘）；report_builder 离线回归
7/7（徽章/标签/指标/banner 触发与不触发对照）；SKILL.md/stage3-test-exec.md
（3.3.14）/资产表/流程步骤 1-2/5b 故障表（导航未达+1b 处方）/验证结论模板同步。

## v2.2.62（2026-10-08）——多形态帧判定形态上下文修复：【设备形态】逐图标注

**动机**（run-20261008-170641 EvalFitness ADAPT-SIZE-001-FOLD 实证）：【设备形态】
块旧取 `imgs[0]` 首图 device_state 作全局唯一形态上下文。同用例多形态帧共存时
（折叠态基线 01_folded + 展开态验证 02_expanded），judge 拿首帧折叠参数
（folded/1080px）判末帧展开断言（expanded/2224px）→ 假 FAIL：截图地面真值
2224×2496px 展开态、DOM 4 列符合工程声明，判定却称「实际为折叠态 1080px、
仅 2 列不符 md 预期」——形态错关联把正确行为判成缺陷。单形态用例（此前全部
run）imgs[0] 恰为唯一形态，缺陷未暴露。

**实现**：llm_judge 新增 `_form_context_block(imgs)`——形态签名（orientation/
rotation/fold/display_width/display_height 五字段元组）全一致 → 维持旧行为单行
`【设备形态】{...}`（既有 run 提示词逐字节不变）；签名不一致 → 逐图标注行
（截图序号+捕获名+各自 device_state）+ 防误判指令（「勿以首图状态作全局结论，
逐项核对时按对应截图的实测形态判定」）。与 v2.2.53 多形态树修复（policy=all
逐朝向取树并标注）同构，形态树/形态上下文两处口径对齐。首图为折叠帧+末图
展开验证的「跨形态重排判定」用例从此可正确送判（此前只能回退单捕获口径规避）。

**验证**：py_compile PASS；离线三场景——单图=旧行为零变化、同形态多图=单行
（提示词稳定）、异形态折叠对（复刻本 run 假 FAIL 输入）=逐图标注+指令齐发。

## v2.2.61（2026-10-08）——报告语义分家与信号聚合：判定中断独立计数 / 滑动锚点 fallback 聚合告警 / lint CLI 对齐

**动机**（skill 流程问题清单 12 项，用户裁决修 #4/#5/#8/#11）：①调用失败占位
（interrupted）记 verdict=fail 混入 failed 与通过率分母——UX-H-05 两次「Invalid
\escape」假 FAIL 实证 infra 中断伪装成 app 缺陷；②滑动证据信号（SWIPE_*）只进
stdout、run 目录无持久化，报告侧无从聚合「锚点全程未命中」类配置错误——By 对象
误注入恒走 fallback 曾静默漏过整个用例（run-20261008-152351 ②）；③lint ③（自证
防范）与 ⑦（判据保真）共存口径未文档化，存在「为压相似度删限定语」的错误解法；
④两条 lint 一条吃位置参数一条只吃 `--run-dir`，记忆成本。

**实现**：
- #4 语义分家：llm_judge `judge_case` summary 单列 `interrupted`（failed 排除）；
  `collect_run_report` 新增 `interrupted_items`，pass_rate 分母改 `judged =
  total - interrupted`。report_builder 同口径（旧产物 `.get(interrupted, 0)`
  兼容）：指标区「中断（待重判）N 不计分母」、case meta 中断行、条目级
  `.b-interrupted` 琥珀徽章（VERDICT_LABEL「中断（调用失败·待重判）」）。
- #5 信号持久化+聚合：hypium_lib 新增 `_sig(tag, msg)`——stdout 照旧 + 追加 tag
  行到 `case_dir/swipe_signals.log`（只落信号名防膨胀）；swipe_verified 的 8 个
  信号点改走双写（RECOVERED/FALLBACK/HIJACK/ROLLBACK_OK/ROLLBACK_FAIL/
  ANCHOR_OFFSCREEN/ANCHOR_MOVE/VERIFIED_SIG/UNVERIFIED；SWIPE_RETRY 信息级留
  stdout）。report_builder 聚合 `all_fallback` = 有终态调用且锚点零正命中且发生
  fallback → 顶部「⚠ 滑动锚点异常 N」+ case meta「guard/anchor 疑似配置错误」；
  单次 fallback 合法（窄屏顶出首屏），不告警。swipe_signals.log 纳入
  `_clear_previous_round` 重跑轮清理（对齐 v2.2.25「重执行=新证据=旧信号作废」，
  防多轮信号混合）。
- #8 共存口径：checkpoint-rules.md 判据来源节新增「限定从句引用与 ③ 相似度共存」
  段——从句可整句嵌入自译句式（③ 是整字段 bigram Jaccard，短从句不单独推高），
  禁止为压相似度删限定语。
- #11 CLI 对齐：scenario_coverage_lint run_dir 改位置参数与 `--run-dir` 等价
  （与 checkpoint_source_lint 形态一致）；首跑抓出 main 尾部 `args.run_dir` 漏改
  （AttributeError），一并修复。

**验证**：py_compile ×4 PASS；test_llm_judge_parse 7/7；EvalExercise/EvalCalendar
两 run 报告重放数字零变化（75.0%/92.9%，中断/滑动条目全隐藏=旧产物兼容）；合成
夹具端到端——interrupted=1 时 03 interrupted_items=1 且分母 4→3、04 徽章/口径注
释/「/ 中断 1」齐发（夹具首版误选门禁跳过用例，验证了 gated 桶确实不进分母）；
swipe 正反用例——2×FALLBACK+2×SIG 告警、FALLBACK+ANCHOR_MOVE 不告警；lint 双形
态输出逐字节一致。

**不修项及理由**（用户裁决）：#6 跨 run 记忆前置消费（设计成本高）、#7 probe 单次
复用（⑦ 已切断该错误链，YAGNI）、#9 生成 prompt 硬约束（模型侧无确定可行修法）、
#10 判据四处重复的重构（风险大于收益）、#12 软告警消费闭环（⑦ 已设观察期出口，
别抢跑）。

## v2.2.60（2026-10-08）——checkpoint_source_lint ⑦ 判据保真：条件限定从句丢失软告警

**动机**（EvalExercise run-20261008-152351 实证）：UX-06-01 判据原文「sm 4 / md 8 /
lg 12 列（GridRow 默认；工程自定义 breakpoints 时按声明值）」在阶段 2 摘要转写时被
截成「md 8 列」——限定从句（分支条件）丢失后判定侧拿默认列数表机械对照非 GridRow
布局，并把横滑 Swiper 露边当栅格缺陷，ADAPT-FOLD 假 FAIL 两轮（重判 3 次、改判据
2 次才闭环）。现有六类检查只验「来源合法性」（①-⑥），不验「转写保真」——该损耗
模式无机械拦截，下次命中即复现（judge temperature=0 确定性）。

**实现**：
- ⑦ 判据保真（软告警）：spec uxItemIds 引用的检测项 criteria 含条件限定词族
  （默认/声明/自定义，`CRITERIA_QUALIFIER_RE`）而 checkpoint+expected_result 一个
  限定词都不保留 → criteria-qualifier-lost 软告警，compliance 不变。触发面窄：
  85 项判据仅 UX-06-01（列数条件表）与 UX-06-10（轮播按产品声明）2 项含从句。
- 新增 `load_detection_items_index` / `build_ux_criteria_map`（issueId → 引用项
  criteria 原文），lintVersion 1.2 → 1.3，docstring 六类 → 七类。
- 软告警起步理由：限定语「丢没丢」是语义级判断（区别于占位符残留的字面匹配），
  观察误报一轮后再定是否升硬违规——对齐 ④ 域数值脱节的分层惯例。

**验证**：EvalExercise run 重放——PHONE（实截断：UX-06-01 的 sm 分支条件整体丢失）
命中 ⑦ 软告警、TAB/FOLD（已保留声明/自定义限定词）干净、RC=0，正反两向一次验证；
EvalCalendar run 回归 RC=0，⑦ 零误报（既有 ④ 840vp 告警与升级前一致）；py_compile
PASS。

**升降判据**：观察后续 2 个 run——⑦ 命中即被处置（补限定语/确认豁免）则维持现状；
若连续无人消费（参照 ④ 840vp 三响无处理的先例）则升硬违规或删除，不做只记录
不消费的报告噪音。

## v2.2.59（2026-10-08）——EvalExercise run 修复回灌：llm_judge 反斜杠修复 + 锚点注入口径/判据书写口径文档化

**动机**（run-20261008-152351 实测三事）：①模型在 evidence/screenshot 字段回显
Windows 反斜杠路径（`screenshots\04_popup_open_1.jpeg` 的 `\0`/`\4`）→
parse_json_answer 抛「Invalid \escape」连续复现 2 次，合法项被误记「判定调用失败」；
②生成器把 swipe_verified 的 anchor 按 `BY.text(…)` 对象注入（形参实际收纯文本串，
`_tree_text_bounds` 精确匹配）→ 恒假 SWIPE_ANCHOR_FALLBACK；③判定把横滑 Swiper 露边
当栅格列数/裁切缺陷、并自行假定 320dpi 换算 vp 档位做 skip 依据。

**实现**：
- llm_judge.parse_json_answer：JSONDecodeError 含 escape 时把不构成合法 JSON 转义的
  反斜杠加倍后重试（`re.sub(r'\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})', r'\\\\', raw)`
  ——仅修转义层，不动语义字段；\u 仅在恰跟 4 位 hex 时豁免，覆盖 "C:\users\..."
  绝对路径。首版把 u 留在单字符豁免类致 \u+任意 全被豁免、4hex 分支永不生效，
  回归测试 T5 抓出后修正——测试先于上线找到自己引入的 bug 的实证）。
- 新增 assets/hypium/test_llm_judge_parse.py：parse_json_answer 7 用例回归脚本
  （事故复现 / 合法转义保留 / \u+非4hex / markdown 包裹 / 无 JSON / 截断 / 非 escape
  类错误照抛），RC 0/1 纪律，无 pytest 依赖。接线方式：parse_json_answer docstring
  指针（改该函数者必见），不新增工作流步骤。
- verification-rules.md §滑动证据有效性协议·第 5 条补「注入口径」：guard=selector
  表达式 / anchor=带引号文本串 + 假 fallback 漏诊风险 + guard/anchor 选型规则
  （guard 取全树唯一常驻文本避开页首标题撞词；anchor 取中屏位区块题，窄屏顶出首屏
  属合法 fallback）。
- size-layout.md 新增「判定书写与组件甄别口径」三条：判据条件限定语不截断（UX-06-01
  的「GridRow 默认；自定义按声明值」）/ 检测对象点名目标区块 + Swiper 露边豁免 /
  vp 禁止假定 dpi（用 device_state rotation/fold_state + 跨形态 DOM 对照替代）。

**验证**：修复后 UX-H-05 重判成功（无弹窗 skip 正确落盘）；anchor 口径修正后
FOLD-PORT 锚点位移 1394px、FOLD-CLOSE 锚点离屏两正信号实测（v2.2.58 锚点正路径
验收闭环）；ADAPT-FOLD 按重排判据 PASS；py_compile PASS；回归测试 7/7 通过
（T5 在首版收窄实现上失败，暴露豁免类 bug，修正后全绿）。

## v2.2.58（2026-10-08）——滑动证据三态判定 + 守恒锚点/锚点位移（EvalCalendar run-20261008-141131 回灌）

**动机**（真机 run 实证）：uitest 注入手势偶发 no-op 或被外层 Swiper/Tabs 手势链
认领——swipe 调用成功返回但页面零位移，裸「滑动→截图」证据对不可信；另存在滑动
被解释为点击、页面被导航离题致整组捕获离题的失败模式。

**实现**：
- hypium_lib.swipe_verified 三态判定：scrolled / noop（SWIPE_UNVERIFIED）/
  navigated（SWIPE_NAV_HIJACK，证据无效 ≠ 页面缺陷）；回顶钉基线 + 换参重试
  （0.4s 中线→0.8s 右偏→1.2s 左偏）+ Refresh 落定护栏 + page_guard 守恒锚点
  （防页签劫持，失守回滚+BACK）+ anchor 锚点位移判据（y 移动 ≥30px 或离屏=真滚动，
  未找到退整树签名）。
- 生成器侧：PAGE_SWIPE_GUARD 按页注入 guard/anchor（装包后探树选型再生成）。
- 判定侧兜底：ux_judge_prompts.json / agent_verification.md / agent_ux_health.md
  三处同步「01 证据对一致时必须交叉核对 05_scroll_{n} 逐屏系列」；verification-rules.md
  新增「滑动证据有效性协议」节（执行侧/判定侧/信号速查）。
- 后续补齐：references/UX-base/agent_huadong.md 同步抖动交叉核对条款（维护链四处
  一致；本条在 v2.2.58 交付时遗漏、当会话补上）。

**验证**：EvalCalendar FOLD-PORT 6/6 PASS（回顶后第 1 次滑动即位移）；EvalExercise
run-20261008-152351 复验锚点位移/离屏两正信号 + guard 全程无 PAGE_DRIFT。

## v2.2.57（2026-10-08）——scenario_coverage_lint 增 detectionItems 形状校验（malformed_detection_item 硬违规）

**动机**（真机 run 实证）：ADAPT 用例 detectionItems 对象缺 itemId → llm_judge.normalize_detection_items 落「无法解析的 detectionItems 条目」分支（:529）→ 判定期显式 fail（v2.2.31 防线兜底，但执行+判定整轮成本已付，事后补 itemId 重生成）。成因：itemId 是阶段 3 转换期新造合成 ID（02-test-cases.json 无此字段、无上游来源可抄），LLM 透传有源字段（checkpoints/expected）时最易丢；lint 现有规则零覆盖——missing_detection_items 只拦整体为空，A7② 只查带 itemId 的条目。

**实现**（scenario_coverage_lint.py）：
- lint_run 逐用例循环（detectionItems 非空分支、A7② 之前）逐条校验：非 str 且非「带非空 itemId 的 dict」→ 硬违规 `malformed_detection_item`；诊断区分「对象缺/空 itemId（keys 列表）」与「非法类型」；note 给处方：合成 ID 如 "ADAPT-CP" 即可（judge 按内联检测项直接判定，itemId 只是归档标签）。
- 头部 docstring「四规则」扩为「五规则」（B13 / A7② / 占位符残留 / 语法门禁 / detectionItems 形状）。
- 范围：全部带 detectionItems 用例（normalize 契约通用，非仅 ADAPT）；**judge 侧不做宽容解析**（v2.2.31 显式 fail 防线保留——防配置缺失伪装判定通过）。

**验证**：py_compile PASS；假 run 目录四用例实测——缺 itemId 对象（keys 诊断）与 int 非法类型（类型诊断）均拦、带 itemId+checkpoints 内联对象与字符串库引用（UX-H-01）零误报、rc 0/1 转换正确。

## v2.2.56（2026-10-08）——scenario_coverage_lint 增生成期语法门禁（syntax_error 硬违规）

**动机**：v2.2.55 拦占位符残留后，用户确认把语法级缺陷也前移——缺括号/缩进错/中文引号等此前要到执行器第一轮 SyntaxError 栈 rc≠0 才暴露，同样晚一轮 + 真机成本已付。

**实现**（scenario_coverage_lint.py，三处）：
- 新增 `_syntax_error()`：内置 `compile(script_text, path, "exec")` 只解析不执行（零进程开销），SyntaxError 返回「line N: msg: 源码片段」定位串。
- lint_run 逐用例挂第四条硬违规 `syntax_error`：与占位符残留同位置（detectionItems 分流 continue 之前，对全部用例含纯代码断言路径生效）；note 自带修复处方「修复转换脚本并重新生成本用例」。
- 头部 docstring「三规则」扩为「四规则」（B13 / A7② / 占位符残留 / 语法门禁）。

**边界（如实）**：只拦 SyntaxError 级；NameError（未定义名）是运行期语义，静态不可判不查。与 v2.2.55 互补而非重叠——实测 `{{APP_PACKAGE}}` 残留是合法集合字面量、compile() 可过（样例无 syntax_error 违规但有 placeholder_residue），两规则覆盖不同缺陷半区。

**验证**：py_compile PASS；假 run 目录实测——ADAPT-B（缺右括号 + {{NAVIGATE_STEPS}}）双违规并存（syntax_error 带 line 1 定位）、UX-HEALTH-C（占位残留但语法合法）仅 placeholder_residue（证互补）、干净用例 rc=0 PASS。

## v2.2.55（2026-10-08）——scenario_coverage_lint 增占位符残留硬拦截（生成期拦截模板占位未替换）

**动机**：用户问「导航步骤占位符未被替换有没有校验」——查证后确认无：scenario_coverage_lint 只管意图覆盖/B13/A7②，checkpoint_source_lint 只管判据来源；值类占位符有防呆（app_ability 空值 ValueError、APP_PACKAGE/APP_ABILITY 约定取 app-meta.json），但代码块类占位符（{{NAVIGATE_STEPS}}/{{SCENARIOS}}）漏替换要到执行期 rc≠0（语法错/NameError）才暴露——修复循环晚一轮、真机成本已付。

**实现**（scenario_coverage_lint.py，三处）：
- 新增 `TEMPLATE_PLACEHOLDER` 正则（`\{\{\s*[A-Z][A-Z0-9_]*\s*\}\}`——{{ 全大写/下划线 }} 词法即 script_template 占位符形态，单花括 f-string/dict 字面量天然不匹配防误报）+ `_placeholder_hits()`（去重保序）。
- lint_run 逐用例挂第三条硬违规 `placeholder_residue`：置于 B13 之后、detectionItems 分流 continue **之前**——漏替换与判定路径无关，纯代码断言路径（cases_skipped）同样拦截；note 直接给修复处方「修复转换脚本并重新生成本用例」。
- 头部 docstring 脚本质量「双规则」扩为「三规则」（B13/A7②/占位符残留）。

**验证**：py_compile PASS；假 run 目录三用例实测——ADAPT-B 残留 {{NAVIGATE_STEPS}}×2 去重报 1 条硬违规、UX-HEALTH-C 无 detectionItems（本会 skip 的路径）残留 {{APP_PACKAGE}} 同样拦截（证明 continue 前置生效）、纯净用例 rc=0 PASS。

## v2.2.54（2026-10-08）——旋转锁记忆：app 锁定向 run 级回放 + app_meta orientation 先验

**动机**：v2.2.47 三态分型后，rotation_locked_by_app（app 锁方向=真实发现，error 计入分母）在折叠/平板 run 中成片复现——同一 app 同一页面的每个旋转用例都要重新走完整 try_rotate（通道枚举 + 2.5s 钳制检测 + 折叠基底重置，10-40s/例）：墙钟浪费之外，时序敏感的钳制检测还会在 locked_by_app/channel_dead 间抖动（同因异型），且设备被反复「转过去又弹回」扰动前台 app 状态。

**实现**：
- **hypium_lib.py**：run 级旋转锁记忆。首次实测 rotation_locked_by_app 落 `{run}/rotation-lock-memory.json`（case_dir 父目录 basename=='cases' 识别 run 根，@wide/@std 实例目录同规；识别不出=记忆禁用=逐例实测旧行为）；require_form 旋转前置查询，同（device_sn+bundle+目标朝向+page_key）命中 → 直接 FormUnreachable(kind=rotation_locked_by_app) 附「记忆回放」注记（报告口径与首测一致：error 计入分母，result.json 留回放溯源字段）。
- **三条红线（设计护栏）**：① 只记有回证的 app 锁——channel_dead/assist_timeout/fold 开合失败是环境瞬态，记忆会把一次抖动固化成整 run 放弃；② 键带页面——rotation_page_key() = case.json page（str/dict 双形态，与 llm_judge 同口径）+ test_steps.action 链 sha1 前 8 位，锁是页/能力级而非包级（视频页锁横屏/其余页自由旋转是合法设计），包级键会把 A 页锁定错杀成全 app 锁定、B 页用例被假 error 污染分母；③ 生命周期严格 run 级绝不跨 run——app 更新可修复锁，跨 run 记忆换来 staleness 假发现。
- **工程细节**：read-modify-write 合并（多设备并行用例进程良性竞态：极端并发丢一条=下一用例重新实测，语义无损）；tmp+os.replace 原子写；写失败静默（记忆是优化项不是正确性依赖，分型结论已在本用例 result 落盘）；不进 _clear_previous_round（run 级而非用例级——4 轮修复循环的 2-4 轮重跑不重复付费实测同一把锁）；HYPIUM_ROTATION_MEMORY=0 逃生阀（默认开，与 LOGIN/ROTATION_ASSIST 环境变量族同模式）。
- **app_meta.py**：旋转先验——discover() 增读入口 ability 的 orientation 声明（module.json5 abilities，portrait*/landscape*=锁向，auto_*/unspecified=随系统）→ app-meta.json `orientation_declared` 字段 + 锁向 [info] 提示。仅报告语境与人工复核用，不做执行/生成门禁（manifest 可被运行时 setPreferredOrientation 按页覆盖；按声明过滤横屏用例即违背「真实发现不隐身」）。
- 日志指纹：ROTATION_LOCK_MEMO（记录）/ ROTATION_LOCK_MEMO_HIT（回放）/ ROTATION_MEMO_WRITE_FAIL（写失败静默）。

**验证**：py_compile 双文件 PASS；离线单测 30/30 PASS（开关 strip 语义、page_key 哈希口径〔checkpoint 不入键/action 链敏感/page dict-str 异键/缺文件空串退化〕、四元组匹配全维不命中、记录幂等+异键追加+read-modify-write 合并、env=0 record/lookup 双静默、无 run 根双静默、损坏文件容错）。真机回归待下轮 run：锁定 app 的第二个同键旋转用例应打 ROTATION_LOCK_MEMO_HIT 且 result.json reason 含「记忆回放」。

## v2.2.53（2026-10-08）——判定单位口径：vp/px 错配治理（判据 vp 确定性换算附注 px + density 实测注入 + 【单位口径】注入块）

**动机**：用户在执行中发现 vp 与 px 数值直接比对。根因是鸿蒙生态双层单位在判定层相交而无换算机制——判据侧 vp（agent_verification.md 断点阈值 600/840/1440vp〔harmonyrun 时代遗产〕、xlsx 检测项判定标准/verificationPlan.check 的边距宽度值——设计规范天然 vp/fp 口径）vs 证据侧 px（uitest dumpLayout 树 bounds、截图、device_state.display_width/height——hypium 管线捕获物全 px）。LLM 拿「≤8vp」直接比 px bounds 差 density/160 倍（真机 3.0~3.5x）。管线唯一的 px→vp 换算在设备分类层（device_gate `宽度vp = 宽度px/(density_dpi/160)`），从未暴露给判定层；UX-HEALTH 路径因阈值 px 标定（100px）内部自洽而回避了问题，ADAPT 路径判据 vp/证据 px 裸露。同类事故已有前科：probe_forms 曾以 /2.5 系数硬推 vp 致断点标注失真（已修正为 density 实测换算）——设备侧修了，判定侧没跟。

**实现**（组包时确定性换算，零 LLM 依赖；密度缺失显式降级不静默）：
- **hypium_lib.py**：device_state() 增 `density` 字段——新增 read_density()（hdc hidumper RenderService 实测，正则与 device_gate._parse_screen / probe_forms.read_density 同口径 `densityDpi[xxx]|density=xxx`）+ density_for()（按 (sn, 排序后屏幕尺寸) 缓存：旋转不变不重读、折叠/三折换屏 (w,h) 变化才重读，每屏每进程至多一次 hidumper）；不可读为 0。
- **llm_judge.py**：① annotate_vp_px()——判据文本「N vp」换算附注 `8vp[≈24px@480dpi]`（正则 `\d+(\.\d+)?\s*vp`，px = vp×density/160；无 vp 字样零改动，UX-HEALTH px 阈值不受影响；density<=0 原文返回不换算）；render_inline_criteria 增 density 形参，checkpoints/expected/整段 prompt 全覆盖（意图边界与编号不变，checks 可 diff 语义保留）；② unit_context_block()——判定消息注入【单位口径】块：证据全 px 基线 / 换算系数（density 实测值，多屏并存时列全部并注明附注统一取首个）/ 断点 600/840/1440 vp 口径 / fp 不换算声明；③ SYSTEM_PROMPT 全局规则 6（比对一律 px 对 px，禁止未换算 vp 直比，无 density 禁猜系数）；④ judge_item 组包接线（_annotation_density 取时间序首个合法 density）。
- **agent_verification.md**：断点节加单位口径注记（树 bounds/display_width 均 px、600/840/1440 为 vp、比对前必须换算）。
- **文档接线**：stage3-test-exec.md 资产表 hypium_lib/llm_judge 行 + 判定消息结构 + 判定输出契约增单位口径条 + footer bump 3.3.9（v3.3.9 叙事）；SKILL.md version 2.2.53 + 资产表两行 + footer 首段叙事。

**边界与残余风险（有意不覆盖）**：无单位数值（如「宽度大于 600 显示双栏」）不做确定性换算——无法区分 vp/px/数量，靠注入的换算规则与断点 vp 口径声明由 LLM 判读；fp 字号判据依赖未采集的系统字号缩放，显式声明不自动换算；多屏设备 read_density 取 RS 输出首个 density 值（内外屏通常一致，差异机型靠附注自带 density 值可审计）；历史 captures 无 density 字段 → 显式声明「vp 判据未换算」降级可判，不猜系数。

**验证**：py_compile 双文件通过；annotate_vp_px 纯函数离线断言（含 vp/px 混合、无单位、density 缺失、小数 vp 四类用例）；grep 接线扫描；真机回归待下轮 run：带 vp 判据的 ADAPT 用例 judgments.reason 应引用换算后 px 值比对（如「边距 24px ≈ 8vp@480」而非 vp 对 px 原始值直比），captures.json device_state 应含 density 字段。

## v2.2.52（2026-10-08）——回退 v2.2.41 已装跳过预检（app_meta.py 恢复无条件重装；bm uninstall -n 修复保留）

**动机**：v2.2.41 的「已装跳过预检」（install() 入口 `bm dump -n` 判存 bundle 名命中即跳过整个安装）与阶段 3 步骤 3 ID 补齐的「重建 HAP → 重装」链路冲突：执行顺序为步骤 1 环境准备先装包 → 步骤 3 ID 补齐后重建重装，走到重装时 bundle 必然已装 → 必命中跳过 → 新补的语义 ID 永不上设备（ID 补齐仅追加 `.id()`，bundleName/versionCode 均不变，预检两道判据均识别不出包内容变化）。下游连锁：生成脚本「定位器 ID 优先」`BY.key(新 ID)` 在旧包中不存在 → 执行失败；5b 修复循环 ③「补 ID 重建 → 重跑 app_meta.py」处方成 no-op（重跑仍命中跳过）→ 4 轮烧完标 error；故障表「ID 补齐后未重装」处方同失效；装后即验 `aa start` 只验可启动——旧包正常启动 → APP_META_OK 假绿，全程无显式报错（唯一线索 app-meta.json `install_skipped` 无任何消费方）。根因：v2.2.33 定「重装同走 app_meta.py」时 install 无条件重装、语义自洽，v2.2.41 加预检时未同步审计步骤 3 / 5b③ / 故障表等接线点（改 A 忘 B）。用户决策：回退。

**实现**（部分回退——v2.2.41 两件事只回退其一）：
- **回退：已装跳过预检**（`assets/hypium/app_meta.py`）——install() 删除 `if not force: _is_installed(...)` 预检块与 force 形参，恢复无条件重装（单 HAP `hdc install -r` 顶装 / 目录 `bm install -p`，均幂等顶装口径）；删除 `_is_installed()`（回退后无调用方——verify() 自行 inline bm dump）；CLI 删除 `--force` 参数（预检没了失去语义）；verify() 失败处方文本去掉「--force 顶装」；模块 docstring 同步。`install_skipped` 字段随之消失（全链无代码消费，安全）。
- **保留：复位处方 uninstall 命令修复**（v2.2.41 另一半）——`bm uninstall -n <bundle>`（原 `uninstall` 非法 shell 命令致复位静默失效）与 `_uninstall_and_retry_dir` 修复不动，共用包名残留族 9568267/9568296 复位链路不受影响。
- **文档接线**（v2.2.41 忘掉的全部接上）：stage3-test-exec.md 步骤 1 包安装校验行（恢复无条件口径，步骤 3 冲突随之消除）/ 核心资产表 app_meta.py 行 / 版本注记 bump 3.3.8 + v3.3.8 回退叙事；SKILL.md 资产表同款行 / frontmatter version 2.2.52 / 版本注记首段回退叙事；故障表「ID 补齐后未重装」处方随回退自动恢复有效（无需改文）；v2.2.41 原条目保留不改（历史保真）。

**代价**（v2.2.41 原始动机回归）：每次环境准备无条件重装——单 HAP `install -r` 顶装开销可忽略；多产物工程每轮重推全部 HAP/HSP + `bm install -p`，重复 run 环境准备时长回升。可接受；若日后不可接受，再上产物 mtime/sha256 新鲜度判断的根治方案（本次不做）。

**验证**：py_compile 通过；`--help` 无 `--force` 参数；全 skill grep `已装跳过|install_skipped|--force|_is_installed|已装自动跳过|强制重装` 仅剩 CHANGELOG 历史条目、v2.2.52 回退叙事与保留的 uninstall 修复句（可执行代码与操作指令零残留）；main() 调用点签名对齐。真机回归待下轮 run 自然覆盖：已装设备重跑 app_meta.py 应执行安装并 APP_META_OK；ID 补齐 → hvigorw assembleHap → app_meta.py 重装生效 BY.key 命中；共用包名冲突 bm uninstall -n 复位仍自愈。

## v2.2.51（2026-09-30）——llm_judge 判定调用显式关闭 thinking（enable_thinking=false）

**动机**：实测发现——coding.dashscope OpenAI 兼容端点的 qwen3.7-plus **非流式调用默认开启 thinking**（最小请求实测：message 含 reasoning_content 字段、reasoning_tokens=109 计入 completion_tokens），此前「非流式默认关思考」的假设不成立。对判定链路的影响：① 思考走独立 reasoning_content 字段、不进 content，`parse_json_answer` 只读 content，判定 JSON 提取无干扰——功能无损但纯耗 token；② reasoning_tokens 占用 max_tokens=8192 额度，多图复杂判定的长思考可能挤压 checks 审计链输出空间（截断风险）；③ 判定是逐检测项高频调用，token 成本与墙钟时延随项数线性放大。判定任务为结构化输出（temperature=0 贪心解码 + checks 审计链 + reason 量化契约），思考无增益。

**实现**（`assets/hypium/llm_judge.py`）：
- `LLMJudge.chat()` 请求体增顶层参数 `"enable_thinking": False`（chat() 内 session.post 调用点，全文件唯一 chat/completions 请求）；其余参数（model/messages/max_tokens=8192/temperature=0）不变。

**验证**：端点实测对照——加参数前：message fields 含 reasoning_content、completion_tokens=113（reasoning_tokens=109）；加参数后：reasoning_content 字段消失、completion_tokens=1、content 输出正常。py_compile 语法检查通过。grep 确认全 skill 无其他 LLM 调用点。

**未做**：存量 judgments 不重判（enable_thinking 不改变判定内容，仅 token/时延；下次 run 自然生效）。

## v2.2.50（2026-09-29）——弹窗治理增五类：登录分策（一键登录→暂不→人工）+ 更新/评分/通知/实名

**动机**：用户决策——v2.2.21 治理仅覆盖权限/广告两类，登录/更新/评分/通知引导/实名弹窗的否定键不在词表→卡屏→锚点超时用例失败。登录分策经两轮简化定案（单一策略，无 login_mode 开关）：①一键登录键自动点（唯一自动点的登录确认键）；②无一键登录有暂不键→自动点（批量跑不卡屏）；③只剩手动登录键（立即登录/去登录/手机号登录/账号密码登录/微信登录/QQ登录/苹果登录/获取验证码等，**永不自动点**）→ LOGIN_ASSIST 人工辅助。手动信号词用具体复合词而非裸「登录/注册」（防页面 Tab 误报）。验证码/风控与网络异常弹窗故意不覆盖（前者无安全动作，后者属环境态走修复循环 3a）。

**实现**（`assets/hypium/hypium_lib.py`）：
- 新词表：`LOGIN_ONE_TAP_RE`（一键登录/本机号码一键登录/华为账号一键登录/继续登录，fullmatch）、`LOGIN_DISMISS_TEXTS`（暂不登录/暂不注册/暂不使用/跳过登录）、`LOGIN_MANUAL_SIGNAL_RE`（手动信号，search+is_btn+面积护栏，绝不点击）、`DISMISS_EXTRA_RES`（update=下次再说/暂不更新；rate=暂不评价/残忍拒绝/残忍离开；notify=暂不开启；realname=暂不实名/暂不认证/暂不——以后再说/关闭/知道了 已被 AD 词表覆盖不重复）。
- `scan_popup_actions()`：动作结构增 `subkind`（login 专用：one_tap/dismiss/manual_signal）；priority 2=一键登录、3=登录暂不+四类否定键、8=手动信号（仅信号不参与点击）；五类独立 kind 进 popup_events.json 审计。离线纯函数性质不变。
- `clear_popups()`：可点动作过滤 manual_signal；只剩信号时转 `_assist_manual_login()`——控制台提示 + 3s 轮询信号消失（人工完成登录或关闭弹窗后自动续跑），`HYPIUM_LOGIN_ASSIST_TIMEOUT` 默认 60s/0=关/非法值回退 60，超时如实留痕不抛错（登录墙由后续锚点等待自然失败承接）；assist 事件记 popup_events.json（action=assist_manual），每次治理至多辅助一轮；一键登录点击记 action=click_confirm。
- 文档同步：`stage3-test-exec.md` 弹窗治理节分类表扩五类 + LOGIN_ASSIST 说明 + 故意不覆盖边界；`SKILL.md` hypium_lib 基线行。

**验证**：py_compile/import 通过；`scan_popup_actions` 离线回归（合成树 29 项全过）：①登录弹窗三键并存（一键登录+暂不登录+立即登录）→ one_tap(pri2) 最先、dismiss(pri3) 次之、立即登录仅 manual_signal(pri8) 永不出现在可点序列；②本机号码一键登录+无文本 close× → one_tap+ad key 兜底共存；③四类否定键各命中对应 kind（含裸「暂不」→realname）；④正常页「登录/注册」Tab 不命中任何动作；⑤手动信号变体（微信登录/获取验证码/账号密码登录）仅信号；⑥权限/广告旧类回归不变（Paf key pri0/跳过 3s/以后再说/AtomicService 黑名单）。

**未做**：LOGIN_ASSIST 真机人工辅助与登录链路 e2e 验证（当前无待跑 run，下次全量跑自然生效，观察 popup_events.json 中 login/assist_manual 事件）；HarmonyOS 新系统弹窗变体词条（遇到再补）。

## v2.2.49（2026-09-29）——D03-07 宽屏不留白阈值 ≥0.99→≥0.95，双缘贴边断言同步放宽（域判据）

**动机**：用户决策——「宽屏不留白」（xlsx UX-06-07 / 域分册 D03-07）占比阈值 0.99→0.95。原判据「占比 ≥0.99 且左缘==0、右缘==屏宽（双缘同时断言）」在双断言下贴边即占比≈1.0，仅改数值无实际放宽效果——经确认双缘断言同步放宽：占比 ≥0.95 且左右合计留白 ≤5%，不要求精确双缘贴边。与通用留白口径形成层次：宽屏全宽铺展专用 5%（严）vs 两侧留白兜底 10%（宽）。TH-117 留白率 ≤70% / fold-form 展开态铺满 ≥0.95 为独立判据不动。

**实现**（xlsx 判定库 + 域分册索引同步）：
- `references/domain-checkpoints/ux-detection-items.json` UX-06-07：criteria 改「lg 下内容区/Navigation 全宽：占比 ≥0.95 且左右合计留白 ≤5%（不要求精确双缘贴边）」——该条是 ADAPT 用例命中时的第一优先级判定标准（进 expected/note）。
- `references/domain-checkpoints/detection-items.md` D03-07 索引行同步。
- `assets/hypium/llm_judge.py` SYSTEM_PROMPT 量化示例句「占比 0.944 < 0.99」→「< 0.95」（0.944 < 0.95 示例逻辑仍成立，仅数字对齐）。
- `SKILL.md` version 2.2.49；v2.2.48「未做」行修订（D03-07 由本条接手）。

**验证**：ux-detection-items.json 解析通过；全库 grep 确认 0.99 仅存于 CHANGELOG 历史条目。

**未做**：已有用例 case.json 中固化的 0.99 判据不回改（重新生成用例后自然更新）；新阈值真实 LLM 重判（当前无待判 run）。

## v2.2.48（2026-09-29）——留白判定阈值 5%→10%（UX-HEALTH 基线 v4.4 + ADAPT 侧同步）

**动机**：用户决策——留白/未全屏判定阈值由 5% 放宽至 10%，口径明确为**左右合计**（两侧留白相加 >10% 即问题，非各自——UX-H-01 prompt「合计超过」措辞保留，ADAPT 侧原模糊表述统一补齐「合计」），UX-HEALTH（UX-H-01）与 ADAPT（agent_verification.md §3.3）两套标准同值。上下留白不检测（v4.1 口径）、大屏横屏分屏例外三条件（±5% 误差 / 右侧可空 / 左侧填充 ≥95%）均不变；隔离机制不变（各自维护、判定路径仍物理隔离）；ADAPT 判据优先级不变（xlsx 命中标准 > verificationPlan.check > 方法学默认值——decisions.json 声明值仍优先于 10% 默认）。

**实现**（UX-HEALTH 基线 v4.3→v4.4 先改基线再同步出口；ADAPT 侧方法学同轮同步）：
- `agent_ux_health.md`（基线，唯一事实来源）：检测项 1 检查内容/判断标准留白阈值 5%→10%，判断标准行标注 v4.4；尾注补 v4.4 演进。
- `ux_judge_prompts.json`（同源同步）：UX-H-01 判定标准「留白合计超过 5%」→「两侧留白合计超过 10%」，节标注 v4.4。
- `references/UX-base/agent_liubai.md`（per-item 基线变体）：检查内容/判断标准 2 处 5%→10%。
- `assets/test-cases-template.json`（3 处）与 `references/case-format-guide.md` UX-HEALTH 步骤模板表（1 处）：checkpoint 示例「两侧留白不超过5%」→「不超过10%」。
- ADAPT 侧：`agent_verification.md` §3.3 标题与判定行 5%→10%；`references/verification-rules.md` 第三层症状索引留白行 + action 示例 5%→10%，阈值差异表留白行两列同步 10%（UX-HEALTH 列为 v4.4 漏改的滞后行，一并修正）；`references/case-format-guide.md` 留白内嵌模板（action+checkpoint）5%→10%。
- `SKILL.md` version 2.2.48 + agent_ux_health 基线行标注 v4.4（含 ADAPT 同步说明）。

**验证**：两个 JSON（ux_judge_prompts / test-cases-template）解析通过；全库 grep 确认留白阈值 5% 仅存于 CHANGELOG 历史条目与档案目录（非生效判据）。

**未做**：新阈值真实 LLM 重判（当前无待判 run）；域分册独立留白类判据当时不动（D03-07 后由 v2.2.49 放宽为 ≥0.95 + 双缘放宽，TH-117 留白率 ≤70% / fold-form 展开态铺满 ≥0.95 仍不动）。

## v2.2.47（2026-09-29）——旋转失败三态分型 + form_tables 旋转通道回执表（registry v2.0）

**动机**：run-20260929-100001 双机实测 FOLD-LAND（X5）/TRI-LAND（XT）landscape 用例受阻——try_rotate 全向失败统一落 FormUnreachable「不可达」，但 2026-09-29 双机标定实证两类根因迥异：X5 全通道无回执 + 桌面可达横屏 + 前台 app 拉回竖屏（app 层锁竖屏=**真实发现**，应按产品缺陷流转）；XT full 档 RPC 2/2 回执生效、M 档 -motion 受理但状态漂移 + 达成后 ~10s 自发回落（执行侧通道问题，**禁止下不可达结论**）。用户第一原则三态：① app 不支持旋转=真实发现非误报；② app 支持却误报不可达=错误；③ 通道失败只能「待人工复核」。

**实现**：
- **registry v2.0 form_tables**：顶层新增 `form_tables`（SN → fold_state → portrait/landscape → {steps, verdict}），双机标定固化——XT full.portrait=[sa4607 -motion,1] / full.landscape=[uitest_rpc ROTATION_90] / expanded.portrait=[]（空步=降级 legacy 折叠往返复位）/ expanded.landscape 标定 rotation_channel_dead；X5 expanded.portrait=[] / expanded.landscape=[uitest_rpc, sa4607] 标定 rotation_locked_by_app。step.ch ∈ {sa4607（hidumper 4607 直发 arg）, uitest_rpc（driver.set_display_rotation(arg)）}；note/calibrated 元数据键 loader 跳过；未标定 SN → {} 降级 legacy（保守默认 rotation_channel_dead）。
- **hypium_lib.py 三态判定**：FORM_BLOCK_KINDS/FORM_ERROR_KINDS 常量（error=form_unreachable+rotation_locked_by_app 计入分母；rotation_channel_dead/assist_timeout=blocked 不进分母）；`parse_dms_events()`+RE_DMS_EVENT（DMS 旋转事件日志解析纯函数——发送前后事件列表差=「命令被系统受理」客观证据，设备钟偏移无关）；`load_rotation_table()`；`_send_with_receipt()`（回执化发送，DMS 词表缺失设备退化为纯宽高比判定）；`_rotation_table_path()`（表直连：回执+宽高比+1s 持久性复查+1 次重试，XT 自发回落兜底）；`_clamp_check()`（app 层钳制检测）；try_rotate 重构——②策略拒绝写分型 kind、③表直连（verdict 表定分型直落；失败 kind≠rotation_channel_dead 不再撞 legacy）、legacy -motion 循环回执化（receipt_ever 留痕）、③.5 折叠往返、④三态收口（clamp 命中→rotation_locked_by_app；否则 rotation_channel_dead 分「受理但被钳制」与「全静默」两档文案；HYPIUM_ROTATION_ASSIST 人工辅助超时→assist_timeout）；ROTATION_ASSIST_TIMEOUT_DEFAULT 60→0（无人值守默认，环境变量仍可开）；skip_case()/require_form() kind 透传 + 四分型文案。
- **script_template.py**：CASE_SKIPPED 打印带 kind token（executor 前缀 grep 兼容）。
- **llm_judge.py**：_is_form_err 扩 kind 集；03 报告 dict 增 form_error_kinds/blocked_kinds 计数；refresh-only 与总计打印分型明细；逐用例 est 重分类扩展（rotation_locked_by_app 同 error）。
- **report_builder.py**：_case_status/用例行渲染 kind 集（rotation_locked_by_app 同 error 计分母，分型文案与 skip_case 落盘一致）；VERDICT_LABEL「错误（形态·真实发现）」；04 新增**方向支持矩阵** section（设备×形态×方向达成情况：声明=case.json formTag、实测=captures device_state、分型=result env_block.kind——零新增产物）。
- **device_gate.py**：--selftest 扩 7 断言（form_tables 结构 lint 5 条纯 JSON + parse_dms_events/load_rotation_table 纯函数 2 条；hypium pip 缺包 WARN 跳过不计数，无设备环境可全绿）；顺带修复 run_selftest 家族层计数 bug（`total += len(_FAMILY_SELFTEST)` 误在循环体内执行使分母虚胀 8×8 → 逐条 +1，36/36 实跑核对）。

**验证**：`--selftest` 36/36 PASS（分类 20 + 家族 8 + form_tables 7 + 双源一致性 1）；py_compile ×5；registry JSON 解析 + load_rotation_table 三例（XT/X5/未知 SN→{}）+ parse_dms_events 合成样例 + FormUnreachable.kind 单元验证；04 报告全量冒烟（真实 run-20260929-100001 数据：16 用例 section + 16 矩阵行 + 分型文案渲染正确，输出临时目录不覆写原产物）。

**未做**：3 个 blocked 用例不重跑（用户裁决——验证=离线 selftest+冒烟）；XT 自发回落根因（铰链再同步 vs 触碰，由持久性复查+重试兜底）；RPC 旋转绝对/相对语义（绝对+270 偏移 vs 相对）按实证登记未深究；TRI-FULL-PORT 产物缺失搁置。

## v2.2.46（2026-09-29）——device_gate 多设备探测解析修复（hdc list targets 换行分隔）

**动机**：run-20260929-100001 双机实测（X5 22N0223A17012182 + XT 2SR0224906000877 同时在线）：本机 `hdc list targets` 输出为**换行分隔裸 SN**（无 `[USB]` 方括号、无逗号），而 probe_devices 仅按逗号切分 → 两台并成一条档案（SN 字符串内嵌换行，hdc 调用仍以首台语义应答 X5）→ XT 整体不可见，trifold 腿 7 条用例被误闸 skip（闸门期发现，尚未进入执行/判定，误闸 result.json 删除重放）。

**实现**：probe_devices 切分改 `re.split(r"[\s,]+", ...)`——旧版逗号单行（`[USB]sn,[USB]sn`）与新版换行裸 SN 两种输出格式同口径解析；全库 grep 确认 `hdc list targets` 解析仅此一处（hypium_lib 按 case.json device_sn 直连，不走该解析）。

**验证**：`--selftest` 29/29 PASS；双机 `--apply` 实测：X5（foldable/standard）+ XT（trifold）各自独立识别（各自 evidence 打印），11 条可跑 / 5 条合法 skip，7 条误闸 skip result.json 删除后重放正确（[KEEP] 护栏不再误持）。

**未做**：EvalBeauty 阶段 3 执行续行（本次修复的正向验证场）。

## v2.2.45（2026-09-29）——折叠家族化（fold 家族扇出 + 三折叠镜像生成）

**动机**（用户两条规则）：① 阔折（Pura X Max）与普折（Mate X5/6/7）构造形态集合不同（内屏竖 664=md/横 939=lg vs 展开=md），一条 fold 用例在两类上应各执行一次（家族内多台只跑其一）；② 三折叠（Mate XT）与折叠共享「展开 md 适配」语义但 targetForms 通常不声明 trifold——生成期探测在线三折叠时镜像补齐，否则阶段 3 形态覆盖缺口。

**实现**：
- **registry v1.9**：新增 `trifold_keywords: ["mate xt"]`（SN 注册表之外的关键词化 trifold 识别，先于折叠关键词——「mate x」是「mate xt」超串）、`sn_families: {"127.0.0.1:5557": "standard"}`、`fold_families: {wide: ["pura x"], standard: ["mate x"], small: ["flip","pocket","xfold","pixel fold","magic v","mix fold"]}`；notes 同步；device_gate `_DEFAULT_REGISTRY` 双源同步（一致性闸门 9 键）。
- **device_gate.py 家族层**：`resolve_fold_family()`（sn_families 注册 → fold_families 词表命中 name/model → unresolved）；`classify_device` 插 trifold 关键词步骤（SN 注册表→姿态→平板词→**trifold 关键词**→折叠词→…）；`_probe_one` 对 foldable 填 fold_family/family_evidence（trifold 不解析家族）。
- **4b 家族扇出**（`plan_cases`/`apply_plan` 重写）：form=foldable 且 wide+standard 都在场 → 各绑一台（家族内 setdefault 去重取探测序第一台），≥2 参与家族物化 `cases/{id}@wide|@std` 实例目录（case.json 副本 + device_sn/device_class/fold_family/instance_of），base 目录落扇出模板 skip（not_executed_gated，[KEEP] 防覆写）；单家族直绑 base（产物布局与历史一致）；small/unresolved 暂不参与（设备 WARN + 用例 skip 留痕）；`load_case_summaries` 跳过 @ 实例目录（闸门重放从 base 重规划）。**llm_judge/report_builder 零改动**（按 case_dir 逐实例处理）。
- **迟到三折叠 WARN**（用户裁决）：三折叠在场但本 run 无 form=trifold 用例 → 闸门打印形态覆盖缺口提醒，不自动镜像，回阶段 2 重放。
- **--selftest 29 断言**：新增 _FAMILY_SELFTEST 8 条（wide/standard/small/sn_families/unresolved）+ registry 一致性扩 9 键 + Mate XT 未注册条目改期望 trifold（关键词路径）。
- **stage2-test-case-gen.md v3.3.0**：三折叠镜像生成章节（触发条件/ADAPT-TRI 判据同 FOLD + ADAPT-TRI-FULL 判据同 TAB lg 仅当 verifyStates 含 lg/UXH 5 条 TRI- 分形/mirror_of 溯源字段/迟到三折不生成）；trifold id 前缀消歧（-TRI-CLOSE 等替代与折叠屏共用的 -FOLD-CLOSE——targetForms 双声明时目录冲突）；断点模式 trifold 形态切换 action 模板；ADAPT form 词表加 trifold；设备探测加三折叠判定；质量门禁清单镜像项。
- **stage3-test-exec.md v3.3.7**：4b 家族扇出细则 + 用例目录契约 @ 实例目录 + E4 计数口径（实例各计实执行、base 计 not_executed_gated）+ 完整流程/资产表同步。
- **SKILL.md 2.2.45**：设备类型词汇加家族层；阶段 2 三折叠镜像（生成侧感知在线设备的唯一例外）+ UXH 解耦原则例外注；device_gate 资产行 v2.2.45 摘要。

**验证**：`--selftest` 29/29 PASS（分类 21 + 家族 8，含双源一致性）；离线 mock 5 场景全过——①X5+PuraXMax+XT 三机 dry-run：FOLD 出 @std/@wide 双实例 + TRI 直绑 + 2 skip；②--apply：实例物化（device_sn/fold_family/instance_of 回写）+ base 模板 skip；③单家族 X5：直绑 base 无 @ 目录；④nova Flip：skip「折叠家族不在执行范围」+ WARN；⑤迟到三折叠（X5+XT 无 TRI 用例）：WARN 打印。

**未做**：EvalBeauty 阶段 2 重放（16 条 = 9 基础 + 7 镜像）与阶段 3 执行——属下游验证流程非 skill 资产；lint ③ 措辞修复（ADAPT-SIZE-001-PHONE/TAB/FOLD 三条 expected_result/checkpoint 词级 Jaccard 超阈值）随重放一并处理。

## v2.2.44（2026-09-29）——悬空指针清理（fold-control-4607-probe.md 两度散佚→双源承载）+ registry 一致性闸门 + 资产瘦身 + 归档密钥面收口

**动机**：fold-control-4607-probe.md 两度散佚（v2.2.33 目录换名丢失→v2.2.36 补建→后续清理再丢），库内 16 处活引用悬空；用户裁决 A 方案（改指 references/device-registry.json fold_control note + device-matrix.md 开合通道节双源）并要求其余审计项一并落地、不能影响执行流程。

**实现**：
- 16 处活引用改指/如实标注：SKILL.md 4 处（含 frontmatter version 2.2.38→2.2.44 陈旧值顺带修、L25 hiduzzer→hidumper 笔误）、device-matrix.md 2 处、device-registry.json note 自指摘除 2 处、stage3-test-exec.md 3 处、hypium_lib.py 3 处（+L510 调用方注记 init_device 归档落点）、script_template.py 2 处；CHANGELOG 历史提及按惯例保留。
- §4A 直发 hidumper 词表三家族（1p2q 等）确认散佚（全库 grep 零命中）——如实标注不假指；管理面不受影响（词表外值照走 RS 回退）。
- device_gate selftest 第 21 断言：内嵌 _DEFAULT_REGISTRY ↔ references/device-registry.json 同键同值一致性闸门（堵 v1.7/v1.8 两次「改 JSON 忘改内嵌」的手工双改漂移；JSON 缺失=兜底路径合法不算失败）。
- 资产瘦身：init_device.py/hifi_render.py（v2.0 零调用遗产，仅剩 docstring 历史提及，全库零 import 实证）移入 references/archives/（可恢复不硬删）；assets/hypium/__pycache__ 删除；SKILL「9 文件」口径同步「7 文件+生成模板」。
- 归档密钥面收口：结果汇总 6 个 run 根 config.yaml（含真实 api_key 的 v2.2.43 前旧格式副本）删除——本机重判走 v2.2.43 模板自动复制恢复，零影响（新 run 无关；重判用当前模板配置）。

**验证**：py_compile ×3 通过；--selftest 21/21；grep 活引用清零（仅 CHANGELOG 历史保留）；registry JSON 解析通过；「9 文件」/hiduzzer 残留清零；6 处归档 config 删除确认；note 字段零代码消费实证（22 处同名命中均为局部变量/其他数据结构）。

**未做**：SKILL.md（46KB）/stage3（68KB）版本编年压缩——巨型行混编现行契约与历史，逐段甄别需单独一轮（「不能影响流程」约束）。

## v2.2.43（2026-09-28）

### config.yaml 模板化：skill 根=模板、判定时自动复制到 run 根、占位桩校验前移 + --check-config

**动机**（用户简化裁决「run 里的 config 从 skill 下的 config 复制就行，
skill 根就是个模板，用户填了即可，不需要脱敏」）：run 内 config.yaml 原靠
流程侧（agent）手工放置——全库代码零写入（shutil.copy 零命中），孤 run 缺
config 拖到判定环节才暴露（run-215804 中断 43 分钟实证）；且原非空校验挡不
住占位桩——skill 根 config.yaml 一度为 `name/base_url/api_key: xx` 桩
（非空通过校验但请求必败），复制进 run 后照样「有配置」假象。

**实现**：
- llm_judge.py `resolve_config_path` 回退链升级（v2.2.22 基础上模板化）：
  显式 --config 不存在或未填值 → 立即报错（防 typo 与占位桩静默换源）；
  run 根/case 目录 config.yaml 存在即用且须有效（以 run 根为准不覆盖，
  无效报错不静默跳级）；skill 根模板有值 → **自动复制到 run 根**
  （shutil.copyfile，run 自包含；复制失败降级继续用模板不阻断）；未填值
  → exit 1 + 编辑模板指引；全缺失 → 列出已查路径 + 填写指引
- 新增 `validate_config_file`/`_config_is_placeholder`：占位黑名单（xx/
  xxx/your_*/`<...>`/填入/待填/placeholder/changeme/sk-xxx/...）+
  base_url 须 http(s):// 开头 + api_key 长度≥10；报错只报字段名与原因，
  **永不回显 api_key 值**（密钥零回显贯彻校验/复制/输出全程）
- `--check-config` 模式：阶段 1 建 run 前置自检（SKILL.md 阶段进入规则
  已接线）——exit 0 打命中路径与模型名；exit 1 给填写指引；带 --run-dir
  时顺带完成模板→run 根复制
- skill 根 config.yaml：回填真实值（源为用户恢复的 run-20260928-092849
  真实配置，Copy-Item 直拷 + PowerShell 无 BOM 重写注释头，密钥全程零
  回显）+ 4 行注释头（字段填写说明/自检命令/勿外传提示）

**验证**（五件全绿）：py_compile ✓；--check-config 正例 exit 0（命中模板
+ model=qwen3.7-plus，密钥零回显）✓；假 run 骨架 → 模板自动复制 MD5 一致
（5D90EF08）✓；--config 指向 xx 桩 → exit 1 + 三字段填写指引 ✓；run 根
已有桩 config → 报错指明「回退命中的」层级且文件未被覆盖（以 run 根为准）✓。

**文档**：SKILL.md（阶段进入规则加 --check-config 前置步 + 资产表回退链
口径 v2.2.43 + footer 版本）；stage3-test-exec.md（配置节重写为模板语义 +
CLI 示例默认免 --config）。

## v2.2.42（2026-09-28）

### 三折叠独立成词 trifold（UX-HEALTH 五面分形）+ 阔折断点可达性修复 + 探针 §3 横竖标签纠错

**动机**（用户裁决「一起修改 + 三折叠用例数量规划，开始」）：① 三折
UX-HEALTH 此前套折叠屏 3 条分形，缺 M 横/竖与 G 横/竖朝向细分——三折完整
健康面是五面（外屏/内屏双屏横/内屏双屏竖/全屏横/全屏竖）；② stage1 断点
→设备可达性表「lg ✗ 双折叠不到」一刀切对阔折不成立——Pura X Max 展开横屏
原生即 lg（939vp≥840，device-matrix L53 自证），lg 断点 × foldable 的
ADAPT spec 被漏生成，Pura X Max 的 lg 面 ADAPT 侧永远漏测；③ 探针 §3 L39
M 双屏横竖标签反写（e244 A0 实证 expanded bounds=(2048,2232) orient=0=
W<H=竖 + 原生朝向 M/F 竖 o0），文档 bug 误导断点矩阵两轮。

**实现**：
- **trifold 独立成词**（form 词表 {phone, foldable, trifold, tablet}；
  foldable 词覆盖双折/阔折/小折三族，gate 分类不细分）：
  - UX-HEALTH 分形表（stage2 / case-format-guide / verification-rules
    同步）加三折 5 条行——id 后缀 FOLD-CLOSE/FOLD-LAND/FOLD-PORT/
    FULL-LAND/FULL-PORT，title 后缀 trifold-外屏/内屏双屏横屏/内屏双屏
    竖屏/全屏横屏/全屏竖屏，stepsOverride 100，`requires.trifold=true`；
    五步结构与导航形态约束五变体（外屏=折叠；M 横/竖=展开+旋转；G 横/竖=
    全屏+朝向——G 竖=竖基底 -g 直落或 full 后旋转）同步入表。
  - stage1 form 识别/词表/断点展开示例/spec 项字段 + orientation 推导补
    trifold（sm→folded / md→expanded / lg→full）；ADAPT 设备类型后缀
    词表加 TRI（stage2 三处 + SKILL）。
- **可达性表按族拆列**（stage1）：foldable（双折/小折）与 foldable（阔折）
  分列——lg 行双折/小折 ✗、阔折 ✓（Pura X Max 939vp）；trifold 列 F=sm /
  M=md / G=lg（G 竖 776×1107vp 亦 md）。口径注：targetForms 含 foldable 时
  两族列取并集，任一族可达即生成 foldable spec（lg spec 执行侧若绑定
  双折/小折设备，断点判定不达 lg 按现行口径如实处理，不静默吞）。
- **device-registry v1.8 + device_gate**：sn_registry 注册三折真机
  2SR0224906000877 / 86K0226808000032 → trifold（关键词层不可判三折——
  mate x 超串与双折同词，新三折机型须 sn_registry 显式注册，JSON notes
  记录）；VALID_CLASSES 加 trifold + requires.trifold 冗余闸门 +
  selftest +2 断言（SN 注册表 → trifold）。
- **device-matrix**：三折行补五面口径注 + 断点表后新增「旋转态断点推导」
  注（M 横 776×712vp=md|md、G 竖 776×1107vp=md|lg、Pura X Max 内屏竖
  664×939vp=md|lg——表行记原生姿态，旋转态按旋转后窗口的宽/高宽比重算）。
- **script_template**：折叠形态注释补三折五面形态链（full 用例形态内旋转
  走 motion@G，e239 双向实证不弹回；G 竖=竖基底 -g 直落或 full 后旋转——
  唯一未实证格 G 竖 try_rotate 正向，三折机回线后补）。
- **探针 §3 L39 纠错**：M 双屏（2048×2232 竖 / 2232×2048 横）——更正
  原标签反写并内联标注依据（原生朝向 M 竖 o0 + e244 A0 orient=0）。

**验证**：device_gate --selftest 20/20（+2 trifold SN 断言）；registry
JSON 解析 ✓；三折真机（XT/XT2）掉线——G 竖 try_rotate 正向与三折五面
e2e 待回线补（B4：不假数据；生成侧 lint 随下轮全流程跑）。

## v2.2.41（2026-09-28）

### app_meta.py 已装跳过预检（用户裁决：bundle 名命中即跳过）+ 复位处方 uninstall 命令修复

**动机**（用户需求）：执行过程中应用安装应幂等——已装则跳过、未装才
安装。此前 install() 无条件重装（单 HAP `hdc install -r` 顶装、多产物
每次重推 + `bm install -p`），重复环境准备浪费时长。

**实现**（app_meta.py 一处，安装本体零改动）：
- **已装跳过预检**：install() 入口 `bm dump -n <bundle>` 判存——有安装
  记录 → 跳过整个安装（含 --dep 依赖）并置 `install_skipped` 留痕；无
  记录 → 正常装。口径 = **bundle 名命中**（用户裁决简化：不做 versionCode
  比对——bm dump 的 versionCode 首匹配是嵌套模块字段（X5 dump 实证 app 级
  在后段）解析脆；坏包/异型旧包不在预检层判，由装后即验 aa start 验出走
  复位处方兜底）。`--force` 强制重装跳过预检（复位场景短路口）。跳过不跳
  过 verify——已装但坏由装后即验兜住。
- **复位处方 uninstall 命令修复（潜伏 bug）**：原 `hdc shell uninstall
  <pkg>` 非法命令（`/bin/sh: uninstall: not found`，X5 实证）→ 卸载静默
  失败 → 重装必撞同冲突（复位处方失效）。两处（single-HAP 顶装复位 +
  dir 复位重装）统一改为 `bm uninstall -n <bundle>`；复位卸载失败显式
  留痕不再静默。verify 处方文本同步更新（bm uninstall -n / --force）。

**验证**（X5 22N0223A17012182，EvalMallSvc 真工程端到端）：
- 首跑（修复验证）：设备侧为 versionCode=0 的 app 型异型旧包 → 顶装 →
  9568296 bundle type 冲突 → 复位处方（修复后有效卸载）→ `bm install -p`
  成功 → `aa start` ✓ → APP_META_OK；
- 次跑（简化口径）：已装（bm dump 命中）→ **跳过安装** → `aa start` ✓ →
  APP_META_OK（EXIT=0，零重装零推送）；
- 判存函数真机实证：已装/未装两态；86K（XT2）「未安装 → 执行安装」分支
  验证（推送因设备掉线中断——环境问题非逻辑缺陷）。

## v2.2.40（2026-09-28）

### Mate XT2 三形态模型（用户裁决）：extra_forms 语义影子 folded/expanded + confirm_aliases（half→-f）+ 面板动物园退面 + registry v1.7

**动机**（用户设计裁决）：XT2 五 extras（n/v/m_left/outer/m_right）+
四语义词表的管理面过于复杂且与 XT 词表不统一；e243 证伪「新词族粘性」
后 outer/m_right 的稳定性叙事不再成立。用户裁决：**XT2 测试面简化为
三形态——外屏（folded）/内屏双屏（expanded）/全屏（full）**，与 XT
词表零差异。

**实现**（registry v1.7 + hypium_lib 三处，**核心逻辑零改动**）：
- **语义影子**：extra_forms 条目名与语义目标同名（XT2：`folded`=
  `-m` 1140×2442、`expanded`=`-f` 2048×2232）——set('folded'/
  'expanded') 天然走 extra 分支绑显示层稳定通道（绕开物理全开设备上
  ~10s 瞬态的 -p/-y）；query_fold_state 窗口匹配层（现有机制，零改动）
  报语义名且**覆盖全部 phys 类**（FOLDED+外屏=自然 folded、HALF_FOLD/
  EXPAND/SECOND_EXPAND+M右=expanded——半折悬停物理态读 'expanded'，
  三形态口径下 M右 窗即内屏双屏）。exclude_dms_class 排除不再配置
  （expanded 覆盖全部 phys 类的 M右 窗，无需防劫持）——e243 E1 的
  m_right 不可确认死结自动消解。
- **confirm_aliases（新函数 load_confirm_aliases）**：per_device
  confirm_aliases {target: [可接受确认态]}——set_fold_state 的幂等预检
  与确认轮询按别名集接受（`state in accept`）。XT2 half 语义不可达
  （M右 窗与 expanded 共享）→ args 映射 half=`-f` + 别名 [expanded]：
  set('half') 落 M右、按 expanded 确认 True（用户选「half 也映射 -f」
  而非保留 -z 瞬态级联）。
- **面板动物园退面**：N/V/M左/outer/m_right 不再是 set/query 目标
  （e244 G0：set('n') ValueError）——直发 hidumper 可达性保留为探针
  文档底层知识（§4A）。try_rotate 不加 motion_ok 快拒（用户裁决：
  folded 外屏旋转保留 12.5s 诚实 False）。
- **registry v1.7**：XT2 per_device→args {half:-f} + confirm_aliases +
  extra_forms 语义影子；note 改写为三形态/再同步三归宿口径（修正
  v1.6 的「粘性」表述）。

**验证**：py_compile；JSON_OK v1.7（无 BOM）；离线 fold_extra_
offline_tests.py 重写全过——语义影子配置门控/args 合并（XT2 half=-f、
XT half=-z 不变）/confirm_aliases 加载/query 裁决 14 场景（G+M左=
expanded 收紧回归、G+M右/folded 自然/EXPAND+外屏/G+外屏=语义名覆盖
全部 phys 类、HALF_FOLD+M右=expanded、zoo 窗兜底、XT 词表口径不变）/
synthetic exclude 机制保留（monkeypatch v2.2.39 注册表形状 6 断言）；
fold_full_offline_tests.py 不受影响通过；selftest 18/18。
**XT2 e2e（fold_e244.py 全绿）**：folded/expanded/full 直达 3.5/3.5/
4.4s + 幂等；**half 别名 True 2.0s**（M右 落位+别名确认+幂等直通）；
60s 持续观察（本轮稳定 expanded，三归宿如实记录）；旋转矩阵 expanded
True 6.2s / full True 7.0s / folded 诚实 False 12.5s；Z 复原 full。
**e243b 回弹触发器定罪**：静默/保活 90s 双臂均稳定——**回弹非灭屏
触发**（偶发再同步事件，触发器未定罪；三归宿下 3-form query 语义
自洽，set 秒级确认不受影响）。

**已知残留**（B4 如实标注）：再同步回弹触发器未定罪（分钟级稳态无
保证——长用例 set 后按需复验）；5557 模拟器回归留待下轮 run。

## v2.2.39（2026-09-28）

### Mate XT2 瞬态发现：exclude_dms_class 排除匹配 + outer/m_right 稳定目标（后被 e243 部分证伪，演进为 v2.2.40）

**动机**（e243 前的知识状态）：XT2 物理全开设备上旧词族三目标 ~10s
瞬态（DMS 传感器再同步打回）+ 新词族 -m/-f 窗口与词表自然窗口撞车
（外屏窗=folded 自然窗、M右 窗=half/expanded 自然窗）→ 当时判新词族
「粘性稳定」（60s+ 双实测），增 outer/m_right 稳定目标。

**实现**（hypium_lib 三处 + registry v1.6）：load_extra_forms_config
透传 exclude_dms_class；query_fold_state extra 匹配排除（`dms_class in
exclude → continue`——自然态词表直报防劫持，强制 modeset 窗口优先）；
extra_forms 增 outer（-m，排 folded）/m_right（-f，排 half/expanded）。

**验证**：离线 fold_extra_offline_tests.py 扩展（5 extras+排除断言
k-o 组）双通过；selftest 18/18；**fold_e243.py e2e 产出关键反证**：
C2/C4 静默 30s m_right/outer 回弹 G（**粘性主张证伪**——显示窗寿命
变量）；E1 -f 后系统重标 phys=EXPAND+M右（一致对，query 仍 expanded）；
E2 motion@M右 True 5.4s / E4 motion@outer 诚实 False 12.6s；D 组四
目标无回归。演进结论（v2.2.40 采纳）：再同步三归宿模型（稳定/重标
一致对/回 G），exclude 机制保留但 XT2 不再使用。

## v2.2.38（2026-09-28）

### Mate XT2（三折二代）实机接入：full 语义收紧为显示层全面板 + extra_forms 设备级扩展目标（n/v/m_left）+ registry v1.5

**动机**（新真机上线触发）：Mate XT2（LAP-AL10，SN 86K0226808000032，
API 26，五内屏形态 + 外屏）接入——探针（xt2_probe.py 全矩阵）实证**两词族
架构**：旧词族 `-p`/`-y`/`-z` 全仿真（phys+Bounds 同变，落点与 XT 同族）
+ 新词族 `-m`/`-n`/`-v`/`-f`/`-lf`/`-g` 纯显示层 modeset（Bounds 变、
phys 不动）。**XT2 = XT 超集**。baseline 出现 XT 独无组合「phys=
SECOND_EXPAND + 显示窗停 M左 2128×2232」——v2.2.37 词表直报口径下 query
报 'full' → set_fold_state('full') 幂等预检**假直通**（拿 M左 窗口当全面
板），暴露 full 语义漏洞；N/V/M左 三个 XT2 特有形态无语义目标名。

**实现**（hypium_lib 五处 + registry 1.5 + 探针记录）：
- **full 语义收紧**：query_fold_state 的 full 判定统一为**显示层全面板**
  （full_form 配置 + `_is_full_panel` Bounds 无序对）——SECOND_EXPAND+
  非全面板窗口 → 窗口语义报 'expanded'；词表直报路径关闭（classify_
  fold_dms 纯函数保持词表值不变，窗口/词表分离的最终裁决收敛在 query_
  fold_state）。**XT 行为不变**（物理全开时显示恒跟随全面板，XT 无
  「全开+窗口停 M左」组合——e239/e240 历史快照复核）。
- **extra_forms 设备级扩展目标**：`load_extra_forms_config(sn)`——registry
  fold_control.per_device.\<sn\>.extra_forms（arg + bounds 无序对）；query_
  fold_state 增**窗口匹配层**（优先于 folded/half/expanded 词表——新词族
  不动 phys，测试语义=窗口；任意词表类下命中即报 extra 名）；set_fold_
  state 受理「FOLD_TARGETS ∪ 本机 extra」（校验先行，未配置设备抛
  ValueError 诚实拒绝——同 FOLD_FULL_UNSUPPORTED 口径）+ extra 分支
  （任意基底直发 arg → 轮询窗口确认，探针实证无需铺垫）；require_form
  (fold=) 自动受理；`-m`（外屏）不设目标——folded=`-p` 已覆盖且 phys
  一起对齐。bounds 互斥实证：{1136,1056,2128}×2232 vs {1140×2442,
  2048×2232,2232×3184} 无分类歧义。
- **try_rotate ② 闸门 + ③.5 易失守卫扩展**：extra 目标（n/v/m_left）
  均为易失显示窗——② 放行条件加本机 extra；③.5 守卫条件加 `cur_state
  in extra_targets`（防 require_form(fold='n') 成果被折叠往返静默销毁）。
- **registry v1.5**：per_device 增 XT2 条目（full_form `-g` [2232,3184] +
  extra_forms n/v/m_left）；note 换两词族/面板动物园/-g 任意基底直达/
  full 收紧口径；XTS「未实测沿用」归档句替换为实测接入句。
- **探针记录**：fold-control-4607-probe.md 新增 §4A（两词族/面板动物园/
  数字形式受理/motion×显示窗矩阵/full 收紧依据/e2e 全记录）+ §6/§7/§8/
  §9 同步。

**验证**（离线 23+23 断言 + XT2 live e2e 两轮）：py_compile；JSON_OK v1.5
（无 BOM）；离线 fold_extra_offline_tests.py 23 断言——extra 配置门控
（仅 XT2，XT/5557/其他 {}）/ full_form XT2 同面板 / query 裁决 12 场景
（状态层G+全面板=full、状态层G+M左=m_left **窗口优先**、状态层G+M右=
expanded **收紧**、无配置同 dump=expanded 门控、EXPAND+N=n、词表
folded/half 被 extra 窗口覆盖、常规四态不受影响、显示层 G 保持）；fold_
full_offline_tests.py 22 断言（v2.2.37 回归——仅 (c) 项按收紧语义更新：
无配置+SECOND_EXPAND+全面板 → expanded）；selftest 18/18（v1.5 下）。
**XT2 e2e（fold_e241.py 真实代码路径）**：四语义目标全 True（3.9/3.6/
3.8/4.2s BOUNDS_OK）+ 幂等 1.7s ×3（folded/full/n）+ 扩展目标 n/v/
m_left 全 True（3.6/3.6/3.4s）+ **folded→m_left 直达 True**（窗口优先
live 实证）+ bogus ValueError（零设备 I/O）+ ②闸门 folded 2.1s 快速
False + 归位。**e242 补充表征**：motion×显示窗矩阵——expanded/full/
**m_left 旋转有效**（delta=0，窗口保持）；**n 被敲漂至 v**（e241 E2 双
复现）；**v 完全 no-op**；③.5 守卫在 n/v 漂移后正确触发 ×3。

**已知残留**（B4 如实标注）：XT2 n/v 旋转死窗（motion 在 n 漂移窗口至
v、在 v no-op——需要「n/v+旋转」组合的用例如实 FormUnreachable，旋转
需求走 expanded/full/m_left）；XT2 SECOND_EXPAND 软件不可达（旧词族只写
FOLDED/HALF_FOLD/EXPAND，物理全开起跑靠幂等预检直通——query 已收紧，
「物理全开+全屏窗」幂等路径成立）；5557 模拟器回归留待下轮 run。

## v2.2.37（2026-09-28）

### fold='full' 三折 G 显示形态接入：-g 全面板 modeset + 两层 full 判定 + full_form 配置门控 + motion@G 实测

**动机**（用户 cmd 实测触发探查线）：用户本地 `hidumper -s DisplayManagerService -a -g` 可完整切换形态——推翻此前「-g 无动作」误判（错因：隔离测的 M 横屏 o1 恰是按名 -g 唯一 no-op 态）。xt_probe5/5b/6 复现 + snapshot_display 截图实证（渲染帧缓冲 3184×2232）定性：**`-g` = G 形态显示层直达命令**（显示窗 modeset 全面板，PhysicalFoldStatus 不动——与状态层 G（`-y`@M 1/5 unreliable）两层分离）。G 显示形态软件可达 → 接入管线为 fold="full" 目标。

**实现**（hypium_lib 六处 + probe_forms + registry 1.4 + 探针记录）：
- **词表**：FOLD_STATE_EXPAND_WITH_SECOND_EXPAND → **'full'**（状态层 G 词表直报，v2.2.36 时为 expanded）+ `_is_full_panel`（纯函数：逻辑 Bounds 无序对 == panel_dims——G 横 3184×2232/G 竖 2232×3184 均命中，M 2048×2232/F 1008×2232 不命中）。
- **query_fold_state 两层 full**：dms_class=='expanded' 且 full_form 配置命中全面板 Bounds → 'full'（显示层 G，`-g` 可达态）；SECOND_EXPAND 词表直报无需配置；混态（FOLDED+全面板，F 基底直发 -g 的产物）如实判 folded 不误认。
- **load_full_form_config**：registry fold_control.full_form per_device 按 SN 门控（仅 XT 2SR0224906000877 配置 arg=-g panel_dims=[2232,3184]）——双折/直板/未实测三折代（XTS）不误发 -g（未实证机型行为未知）；FOLD_FULL_UNSUPPORTED 诚实 False → FormUnreachable。
- **set_fold_state('full')**（_set_fold_full 分支）：**基底铺垫**（F/H 基底直发 -g 产生 FOLDED+全面板混态不可确认——probe6 实证；先归位 M 展开族）→ 发 -g（数字 4607 形式，任意基底直达 G）→ 轮询 DMS 严格确认 full；幂等预检复用（达 full 不重发）。**易失性**（probe5/5b 实证）留给语义层：灭屏/任何 -p/-y/-z 弹回 crop——close() 复原走 -y 弹回 M（G2 语义成立）；try_rotate ③.5 加**易失守卫**（full 时跳过折叠往返重置——防静默销毁 require_form(fold='full') 成果）。
- **try_rotate ② 门放行 full**（内屏展开族含 G 全形态）；fold_state/require_form/docstring 词表同步 folded/half/expanded/**full**。
- **probe_forms.probe_fold 增 full 探测**（仅 full_form 配置设备）：-g 直达确认 → -y 复原 M 确认，full_form/full_note 字段归档能力矩阵。

**验证**（离线 22 断言 + XT live e2e fold_e237.py 真实代码路径）：py_compile ×4；JSON v1.4 校验；离线——词表 G→full/全面板旋转不变判定/配置门控（XT 有、其他 SN None）/query_fold_state mock 两层检测 6 场景（显示层 G XT=full 未配置=expanded/状态层 G 无需配置/混态=folded/M=expanded/RS 回退）；selftest 18/18。**XT e2e**：full 直达 True 4.7s（G 竖 2232×3184 o0，status EXPAND）+ 幂等 1.5s 未发命令 + require_form(fold='full') True + **try_rotate(ROTATION_90)@full True 7.7s——motion@G 首次实测：受理且旋转 G 全面板窗（delta=3 标定、G 横 3184×2232 o1、full 保持不弹回）** + folded@full True（-p 折叠+弹回 crop）+ full@folded True 8.2s（基底铺垫 F→-y→M→-g 全链路）+ expanded@full 复原 True（-y 弹回 M）+ 终态归位 M 横屏。**双机回线补验（fold_e238.py）**：Pura X Max——fold='full' 门拒绝 0.0s 零命令零副作用（前后 DMS 快照逐字段一致）+ FormUnreachable 诚实上抛 + expanded 对照 True + 双折误报反例实证（expanded logical==物理面板不误判 full——配置门控依据）；X5——**PhysicalFoldStatus 本库实测存在**（最后一块 DMS 存在性拼图；此前仅 harmonyrun 逆向覆盖），EXPAND/FOLDED/HALF_FOLD 词表全命中 → X5 实走 DMS-first 严格确认（含 half——best-effort 假设分支对其不成立），三目标 e2e True + 幂等 1.5s + full 门一致拒绝。

**已知残留**（B4 如实标注）：状态层 G（FOLD_STATE_EXPAND_WITH_SECOND_EXPAND 物理全展开）无可靠软件直达（`-y`@M 累计 1/8）——但其上行为已全验证（e240：词表直报 'full' 主动复核 + set_fold_state('full') 幂等直通 True 1.8s 未发命令 + motion 双向 True 且 SECOND_EXPAND/全面板保持——motion 与开合完全不同轴，物理 G 起跑用例全链可用；脱离后回 G 需人工物理展开，显示层 -g 可重建全面板显示）；motion@full 方向矩阵补全（e239：正向/反向/180° 竖基全 True 且 full 保持；180° 横基宽高比语义不可测；-g 目标朝向随姿态基底——横基底→G 横/竖基底→G 竖，修正 probe6 竖基底单侧结论）；物理铰链事件实时驱动 DMS（软件 -y 覆盖后物理动作仍重写状态，轮询实证）；5557 模拟器回归留待下轮 run；XTS full_form 待该机实测后加 per_device 条目。

## v2.2.36（2026-09-28）

### 开合确认通道 DMS-first：三折/阔折叠 PhysicalFoldStatus 词表 + set_fold_state 严格确认/幂等 + probe 两机实证归档 + llm_judge max_tokens

**动机**（批次二·Pura X Max 上线 + Mate XT 四轮探针暴露 RS 双屏 powerStatus 分类的三类失效）：① **三折 XT RS 恒单屏**（foldScreenIds_ size 1，F/M/G 无变化）→ classify 恒 "expanded"——`set_fold_state('folded')` 必超时、`'half'` best-effort 假通过、try_rotate ② 折叠闸门恒放行，三个 latent bug；② **Pura X Max 内屏 POWER_STATUS_SUSPEND**（setmode 602 常亮 ~2min 过期）→ 旧法误判 screen_off（与灭屏同值域无区分度）；③ **`-y` 在三折 G 态（FOLD_STATE_EXPAND_WITH_SECOND_EXPAND）重发会弹回 M**——「展开」命令语义是"退一档"而非"到最大展开"，非幂等，会破坏人工物理展开的 G 态。DMS PhysicalFoldStatus 词表在 SUSPEND/灭屏期间仍可读（Pura X Max 实证）→ 状态主源切 DMS。

**实现**（hypium_lib 四处 + probe_forms + registry 1.3 + 探针记录补建）：
- **classify_fold_dms + _FOLD_DMS_VOCAB**（纯函数）：FOLDED/HALF_FOLD/EXPAND/FOLD_STATE_EXPAND_WITH_SECOND_EXPAND → folded/half/expanded/expanded；三折 M/G 同为 expanded——靠 DMS Bounds（2048×2232 vs 3184×2232）区分档位；词表外值/None → 调用方回退 RS。
- **query_fold_state DMS-first**：RS 先取 screens（无 foldScreenIds_ = 非折叠 → (None, [])——天然挡住手机假 expanded）；DMS 词表命中优先；否则 RS 双屏 powerStatus 回退（v2.2.28 行为，X5 保底）。
- **set_fold_state 重写**：唤醒前置（SUSPEND 屏蔽命令受理，Pura X Max 实证）→ **幂等预检**（已达目标态不发命令——保护 XT G 不被 -y 弹回）→ FOLD_CMD_EMPTY 判定保留 → dms_engaged 判定（DMS 词表可用性）→ **half best-effort 仅在 DMS 不可用设备保留**（X5 安全，其余设备 -z 也走严格确认）→ folded/half/expanded 统一轮询严格确认（screen_off → wake 续轮询）。fold_state()/require_form 消息、模块头注释同步。
- **try_rotate ② 折叠闸门**经 query_fold_state 自动修复（XT folded 态旧被误放行）；probe_forms.probe_fold docstring 口径同步（DMS 词表确认）。
- **fold-control-4607-probe.md 补建**：该文件被 hypium_lib 模块头/registry note/CHANGELOG v2.2.28 三处引用但目录换名 v2.2.33 时丢失（悬空引用）；本批补建并归档全部穿刺数据——状态机矩阵（X5/Pura X Max/XT 三机词表）、XT `-y` 切换图（-p 5/5、-z 3/3、F/H/G→M 7/7、M→G 仅 1/5）、echo 编号（1=EXPAND/2=FOLDED/3=HALF_FOLD，转换前快照）、SUSPEND 规律、-motion 受理规律（X5/XT delta=0、Pura X Max delta=3——DefaultDeviceRotationOffset 270 首台真机实证）。
- **device-registry.json v1.3**：fold_control note 换 DMS-first 口径 + 三机实测 + **Mate XTS 归档**（XT 二代未实测，同家族通道沿用 XT——用户裁决；fold_keywords "mate x" 子串本就命中 XT/XTs）；device-matrix.md 增软件开合确认通道注记。
- **llm_judge.py L344**：max_tokens 4096→8192（长判定输出截断风险）。

**验证**（离线 + 双机 live e2e）：py_compile ×2（hypium_lib/probe_forms）；离线——classify_fold_dms 词表 7 断言、parse_dms_state G/M 态（探针实录字段格式）、RS 回退三态行为不变（expanded/folded/SUSPEND→screen_off）；live e2e（fold_e236.py，真实代码路径）——**XT**：folded/half/expanded 三目标 True（4.1/3.6/3.8s——旧版 folded 必 12s 超时、half 假通过）+ 幂等 1.7s 未发命令 + 折叠态 try_rotate 正确 ROTATION_POLICY_DENY（旧版恒放行）；**Pura X Max**：初始 SUSPEND 态正确判 expanded（旧版 screen_off）+ 三目标 True + 幂等 1.6s。device_gate --selftest 18/18（registry v1.3 兼容）。

**已知残留**（B4 如实标注）：X5 离线——DMS PhysicalFoldStatus 未本库实测（harmonyrun 逆向 12 数据点覆盖 ALT-AL10；回线一次 dms_dump 收口；代码已有 RS 回退保底）；XT G 态 motion 未实测（状态层 G 仅 `-y`@M 1/5；显示层 G 经 `-g` 直达——全面板 3184×2232 截图实证、PhysicalFoldStatus 不动，xt_probe5/5b/6）；XT 设备现留 M 横屏（原 G 横屏需人工重展）；close() 在 XT 上起于 G 的用例只能复原到 M（-y 可达终点，G 需人工）；模拟器回归留待下轮 run。

## v2.2.35（2026-09-28）

### 旋转写通道重造：4607 -motion 姿态注入替代 uitest RPC 枚举遍历（harmonyrun 逆向 + Mate X5 端到端实证）

**动机**：v2.2.32 人工辅助兜底治标不治本——根因是 uitest `set_display_rotation` 为单屏语义接口，折叠屏内屏（面板横装 + 折叠态显示管线驱动朝向）静默吞掉全部四向（run-20260924-161944 / run-20260928-092849 两轮 FOLD-LAND 实证）。逆向 harmonyrun 0.4.11（site-packages）发现其折叠屏旋转走 **4607 隐藏 SA `-motion,<n>` 机身姿态注入**（与开合 -p/-y 同一服务；live 实证 HOP-AL00/ALT-AL10/GRL-AL00 三折叠 2026-06-11 12 数据点；base_agent 自认「-motion sometimes silently no-ops」故自带受控重试）。软件链路存在传感器等效注入通道——「借操作者的手」升级为「软件姿态注入，人工仅终极兜底」。

**实现**（hypium_lib 六处 + probe_forms 同源换通道 + registry 1.2）：
- **DMS 读回原语**（模块级）：`dms_dump`/`parse_dms_state`/`send_posture`/`_orientation_is_portrait`——读回通道 `hidumper -s DisplayManagerService -a -a`（按名调 SA 无数字 id 依赖）：DisplayOrientation（0/2=W<H、1/3=W>H）+ Bounds + PhysicalFoldStatus + FoldLockStatus；同名 Orientation/Rotation/ScreenRotation 为噪声字段不读（X5 实测混入屏幕物理朝向）；RenderService 渲染分辨率是面板常量不随逻辑旋转（X5 恒 2496×2224）——永不用作朝向源。
- **`_read_display_aspect()`**：DMS 枚举+Bounds 主源、`get_display_size` 宽高比交叉；两源矛盾或枚举缺失=过渡态返 None 等待落定；宽高比成功判据对 0/2 同竖、1/3 同横的倒姿免敏。
- **try_rotate ①②③④ 重写**：① 早退改用 _read_display_aspect；①→② 间 `wake_device()`（灭屏态 fold_state 双屏 OFF 无区分度→screen_off 假拒绝，X5 实证）；② 精确化——PhysicalFoldStatus 含 HALF_FOLD（含三折 SECOND_HALF_FOLDED 子串）或 FoldLockStatus=LOCKED → 系统忽略姿态注入，策略拒绝留痕；③ **-motion 标定闭环**：`enable(True)`（自动旋转开是 -motion 受理前置，X5 probe 对照实证）→ 目标姿态起步（delta 缓存命中预补偿）→ `send_posture` → settle 2.0s（KEY EVENTS 实测 ~0.9s 落定）→ 读回 → **先记标定（delta=(display-posture)%4，按折叠形态=排序 Bounds 对缓存）再判成功**（修复首发命中早退漏存 delta 的 bug，e2e 实测）→ 未中重瞄 ≤ROTATION_MAX_SENDS=4 → 终查（reached/unreached/ignored 三态留痕）；**③.5 姿态基底重置**（限 foldable）：-motion 从非自然态出发易被姿态 SA 静默忽略（X5 受理规律含物理传感器因素：3→0 三次稳定、1→* 恒 no-op，不可全逆向）→ 折叠往返 `set_fold_state("folded")→("expanded")` 重置自然竖屏（2/2 实证），重置后横屏目标用 delta 缓存补一发；仍不达才 ④ 人工辅助（v2.2.32 轮询原样保留为终极兜底）。旧 set_display_rotation 枚举遍历删除（模拟器 -motion 为 no-op → ④ 人手为模拟器唯一旋转路径；平板从有效 RPC 路径切至 -motion 无响应同样 ④ 兜底——已知回归风险留痕）；DisplayRotation 死导入清理。
- **probe_forms.py** 旋转能力探针同源换 send_posture（朴素→邻步 ≤4 发探测 + 对角姿态回转），读回/判定口径与 try_rotate ③ 一致。
- **device-registry.json v1.2**：fold_control.args 增 `"motion": "-motion,{n}"`；note 精确化（姿态空间语义 / delta 标定闭环 / Pura X Max 横屏 Bounds 2584×1828 + DisplayOrientation=3 实证 / DMS 读回通道与噪声字段警示）。

**验证**（Mate X5 SN 22N0223A17012182 五轮 live + 离线单测）：py_compile ×2 过；离线——parse_dms_state 噪声过滤/三折 HALF_FOLD 子串/空输入/_orientation_is_portrait 语义全过；live——① 前置实证：自动旋转关态 -motion 全 no-op（probe1）vs 开态生效（probe2：DisplayOrientation 0→1、Bounds 2496×2224、RPC 一致、KEY EVENTS rotation 90、~0.9s）；② 受理规律：3→0 三次稳定、1→* 恒 no-op、0→1 一次生效一次 no-op（含外部 1→3 物理重定）→ 传感器因素结论与 ③.5 设计依据；③ 折叠往返重置自然竖屏 2/2（FOLDED 1080×2504 → EXPANDED 2224×2496）；④ 端到端横竖往返双向 True（ROTATION_MOTION_OK 2496×2224 / 2224×2496 + delta=0 落缓存——标定 bug 修复实证）；⑤ 灭屏 screen_off 假拒绝复现 + 唤醒修复。已知残留：Pura X Max -motion 实测待回连（离线）；FOLD-LAND 全量重跑被设备轮换打断，用户裁示免重跑（写通道已由 e2e 等价覆盖）；模拟器回归（-motion no-op→④ 路径）留待下轮 run。

## v2.2.34（2026-09-28，口径补记）

形态不可达（form_unreachable：软旋转+人工辅助均未达）从 blocked（不进分母）重分类为 **error·计入分母**——run-20260928-092849 收口决策（两层归因实证见该 run 05-execution-analysis.md §3.2：app 前台横屏钳制 + 软旋转静默无效）。仅口径变更（run 分析产物按此标注）；v2.2.35 旋转写通道重造后该形态预期不再出现于折叠屏展开态。

## v2.2.33（2026-09-28）

### 安装链实证加固：app_meta.py 应用元数据发现 + 依赖感知安装 + 装后即验（skill 自身执行 EvalCalendar 装包时实测两条断链）

**动机**（skill 按自家流程执行安装步骤时的实证，非评测 run 缺陷）：① **入口 ability 名不可假设**——执行链 4 处默认/硬编码 EntryAbility（hypium_lib `HypiumCaseRunner.__init__` 默认值、init_device 兜底、script_template 占位符无来源指引、stage3 装后即验/故障表口径），而 eval-v2 评测集 EvalWeather/EvalExercise 的 `products/phone` module.json5 `mainElement` 实为 **PhoneAbility**——非 EntryAbility 工程 `hdc install` 成功但 `aa start -a EntryAbility` 必失败（ability not installed），修复循环诊断清单无此项，4 轮烧完标 error；② **多产物工程单装 entry HAP 必失败**——EvalMallSvc 为 `bundleType: atomicService` 多模块工程，可装产物 = entry HAP + business_home/business_mine 两个 HSP（`type: shared`），此前流程只有 `hdc install -r <signed.hap>` 单 HAP 口径，BMS 包内依赖校验不过直接 install failed。附带两个现场新坑：同名包异型冲突（先装普通 app 再装元服务报 9568296 error bundle type——评测集多工程共用 bundleName `com.joker.coolmall` 的又一型残留冲突）；hdc `file send` 目标目录不存在时不报 fail、远端静默落成单文件（推送输出不可靠）。

**实现**（新增 1 核心脚本 + 3 脚本接线 + 2 文档接线）：
- **新增 `assets/hypium/app_meta.py`**（发现/安装/装后即验三段，CLI `--project-root/--sn/--out/--dep/--mode/--install-only/--verify-only`）：JSON5 容错解析（**字符串保护的分段注释剥离**——裸正则剥 `//` 会把 URL `"https://..."` 腰斩成断串，EvalMallSvc module.json5 实证；控制字符转空格、尾逗号剥离）；发现链 AppScope/app.json5（bundleName/bundleType）→ build-profile.json5 modules → 各 module.json5（type/mainElement/abilities）→ 入口 ability = mainElement（兜底 abilities[0].name）+ 全部 `*-signed.hap/.hsp` 产物（HAR 不收集，非可装单元）；安装自动分流——多产物或 atomicService → `_push_dir`（rm -rf + **mkdir -p** + 逐文件推送 + **ls 终验**）推设备目录 `bm install -p` 整体安装，单 HAP → `hdc install -r`；**共用包名残留族自动复位**（9568267 already exist / 9568296 bundle type / 9568250 → uninstall + 重装一次，skill 处方机械化）；`--dep` 跨包依赖先装（文件或目录归一化）；装后即验 `bm dump -n` 提设备侧 ability 集 → `aa start -a <工程侧发现名>`，失败且设备侧有异名 → 用设备侧 mainAbility 改名重试一次（区分「顶包/工程侧读错名」与「真起不来」双根因，后者打印 uninstall+install 处方）；打印 APP_META_DISCOVERED/OK/FAIL 供执行器机械消费；落盘 **app-meta.json**（package/ability/ability_source/bundle_type/modules/artifacts/install_mode/install_log/device_verify）。
- **hypium_lib.py**：`HypiumCaseRunner.__init__` 的 `app_ability` 默认值删除改必填，空值抛 ValueError 指向 app-meta.json——调用方（script_template 占位符、init_device、历史生成脚本）本就全部显式传参，零行为破坏。
- **script_template.py**：占位符说明增「{{APP_PACKAGE}}/{{APP_ABILITY}} 必须取自 app-meta.json，禁止默认 EntryAbility」。
- **init_device.py**：参数化三处硬编码——Mac 绝对路径改按脚本自身位置定位 sys.path；PKG 常量与 EntryAbility 兜底改命令行必填参数（缺参打印用法指向 app-meta.json）。
- **文档接线**：stage3-test-exec.md（环境准备步骤1 包安装校验/ID补齐步骤3 重装改 app_meta.py 调用、5b 修复循环增环境态分流两行（ability not installed / install dependency 先复位再查脚本态）、eval-v2 经验 2 补 v2.2.33 三点实证（ability 名不可假设/异型冲突/多产物整体装）、常见问题表 +3 行（9568267/9568296、dependency、ability not installed）、核心资产表 +app_meta.py 行、版本注记 v3.3）；SKILL.md（阶段3 概述接线、资产表 +app_meta.py 行、script_template 行补占位值来源、version 2.2.33）。

**验证**：① py_compile 4 脚本全过；② 发现回归 eval-v2 全量 10 工程（EvalBeauty/EvalCalendar/EvalExercise/EvalFitness/EvalMallSvc/EvalNews/EvalStuffs/EvalWeather/EvalWechat + 重跑）零 fail 零 warn——两 PhoneAbility 工程发现正确、EvalMallSvc 收齐 1 HAP+2 HSP 判 dir 模式、EvalBeauty 的 `com.atomicservice.*` 长包名兼容；③ 真机（22N0223A17012182）双链路端到端——EvalWeather 单 HAP 模式：首装撞 9568267（设备残留 EvalCalendar 同 bundle）→ 自动 uninstall 复位 → 重装成功 → `aa start -a PhoneAbility` 直接命中（旧链路此处必败）；EvalMallSvc dir 模式：3 产物推 `/data/local/tmp/appmeta-*`（mkdir -p + ls 终验）→ `bm install -p` 成功 → `aa start -a EntryAbility` 命中。期间真机实证并修复两坑：`bm install -p` 对不存在的远端目录报 9568269 path invalid（file send 静默落单文件根因）；异型冲突 9568296 手动卸载复装确认根因后纳入自动复位。

## v2.2.32（2026-09-28）

### try_rotate ④ 人工辅助旋转兜底：折叠屏内屏软旋转全向静默无效不再直接 blocked（run-20260924-161944 Mate X5 实证回灌）

**动机**：EvalBeauty Mate X5 展开内屏横屏用例 UX-HEALTH-HOME-001-FOLD-LAND form_unreachable——set_display_rotation 四方向 RPC 全部受理（~0.007s 无报错）但宽高比恒竖屏（2224×2496），遍历后直接 FormUnreachable。同日操作者物理旋转有效（传感器路径：桌面横屏 2496×2224、转回 2224×2496 实测）——但横屏探针（layout_probe.json）内容命中「华为商城/设置/图库」=桌面 launcher 而非被测 app，**桌面可转 ≠ app 前台可转**。两层归因并存：① 设备层——折叠屏内屏朝向由折叠态显示管线+传感器姿态驱动（RenderService 探针：内屏即 screen 0、面板原生 2496x2224 横向而以竖屏呈现，外屏 screen 5 灭屏），单屏语义强制旋转被静默吞掉；② app 层——前台容器 portrait 钳制（v2.2.31 run-20260923-155657 实证：同类 atomicService 预转横屏再启动被拉回竖屏；同 app 平板形态横屏正常）。hdc 无传感器注入通道、B4 禁假数据——软件链路补全的唯一合法路径是借操作者的手。

**实现**（1 核心文件 + 模板/文档同步）：hypium_lib.py try_rotate 增 ④ 人工辅助轮询——软旋转全向失败后打印 ROTATION_ASSIST 显著提示（目标朝向+宽高比口径+「拉回=app 前台钳制」判读），每 2s（ROTATION_ASSIST_POLL）轮询 get_display_size 宽高比（与早退/遍历同口径，不信任枚举回读；w=h=0 兜底跳过），达成打印 ROTATION_ASSIST_OK（真实传感器路径证据），超时打印 ROTATION_ASSIST_TIMEOUT（含最后实测尺寸）维持 FormUnreachable——此时已区分「设备转不动」vs「app 不让转」，信息量优于裸遍历失败。HYPIUM_ROTATION_ASSIST 环境变量控制超时秒数（默认 ROTATION_ASSIST_TIMEOUT_DEFAULT=60，0=关闭，无人值守行为与 v2.2.31 一致；非法值回落默认）。require_form 异常消息、script_template 约定4、SKILL.md（frontmatter 2.2.30 陈旧一并修正）三处同步；try_rotate docstring 记录两层归因与实证链。

**验证**：py_compile 通过；离线桩测（object.__new__ 绕过 __init__ + FakeDriver 序列注入，7 场景）全过——A Mate X5 复现+辅助成功（4 向 set_display_rotation 顺序 90/0/180/270 全调用→轮询首次横屏→True+ROTATION_ASSIST_OK）；B 辅助超时（0.3s 恒竖屏→False+ROTATION_ASSIST_TIMEOUT）；C 关闭（=0：无 ROTATION_ASSIST 打印、4 向遍历后直接 False，无人值守原行为回归）；D 早退（已竖屏请求竖屏→True，零 set 零 enable）；E phone 策略拒绝（ROTATION_POLICY_DENY、不进辅助）；F tablet 软旋转首向命中（回归保护，不进辅助）；G require_form 异常消息含「人工辅助」新口径。

## v2.2.31（2026-09-23）

### 弹窗治理注册表补 HarmonyOS 三键竖排位置权限变体（run-20260923-155657 实证）

**动机**：EvalBeauty（atomicService 美业模板）Mate X5 首例 ADAPT-SIZE-001-FOLD 导航失败——首启拦截链第二环漏接。链路：`Paf.Permission` 隐私弹窗（清掉，round=1 kind=permission via=key ✓）→ **系统位置权限弹窗**（标题「允许"美业模板"访问你的位置？」，三键竖排：本次使用允许 / 仅使用期间允许 / 不允许，按钮 key `permission_dialog_vertical_button_0/1/2`）→ `scan_popup_actions` 文本精确匹配 `PERMISSION_CONFIRM_TEXTS=("同意并继续","使用期间允许","仅本次允许","同意","允许")` **不含**「本次使用允许」「仅使用期间允许」（注意「使用期间允许」是子串但匹配是整串相等）→ 弹窗卡屏 → banner_id 锚点等待耗尽 → navigate 断言失败（rc=1）。清障函数的链式循环设计本身正确，缺的只是注册表词条。

**实现**（1 文件 1 行）：hypium_lib.py `PERMISSION_CONFIRM_TEXTS` 增补 `"仅使用期间允许"、"本次使用允许"`（注释注明 run-20260923 实证来源与三键变体形态）。拒绝键「不允许」天然不命中（精确匹配语义），无过匹配风险；面积护栏与优先级机制不变。

**验证**：① 用失败现场抓取的真实布局树（layout_probe.json，含完整 Dialog 子树）离线回归 `scan_popup_actions(tree, 2224, 2496)` → 2 个授权动作命中（priority=1 via=text）、拒绝键不命中；② 真机重跑 ADAPT-SIZE-001-FOLD → `POPUP_DISMISSED: round=1 kind=permission via=text text='本次使用允许'` + CASE_DONE，随后 3 例零弹窗卡屏。附带修正 v2.2.30 的一个口径不完备：**display 旋转可达性依赖前台 app 自身横屏能力**（华为商城前台旋转 ✓ vs 美业模板 atomicService 前台旋转被钳制、预转横屏再启动会被拉回竖屏——容器级 portrait 锁定，module.json5 无声明）。两观察合并口径：不支持横屏的 app 走 FormUnreachable → blocked（诚实留痕，不进分母），见 run-20260923-155657/execution-result-summary.md。

### report_builder 修复 issues[] 证据截图断链（同 run 实证）

**动机**：04-ux-report.html 的「查看大图」shot-link 7 处 404——judgment `issues[].screenshot` 是**裸文件名**（如 `05_scroll_2.jpeg`），render_issue 直接拼 `rel_dir/裸名` 得 `cases/<id>/05_scroll_2.jpeg`，丢 `screenshots/` 段；gallery 缩略图用的是 captures.json 的 `screenshot`（已含 `screenshots/` 前缀）所以正常，两数据源口径不一致只有 shot-link 断。

**实现**（1 文件）：render_issue 裸名（无路径分隔符）补 `screenshots/` 前缀，已含路径的原样拼接（向后兼容）。

**验证**：py_compile 通过；重生成 04-ux-report.html → 7 条图片链接（href+src 全量正则）缺失 0。

## v2.2.31（2026-09-23）

### detectionItems 缺失防呆：ADAPT 用例字段缺失不再静默降级 UX-HEALTH 全库判定（跨任务实证回灌）

**动机**（跨任务实证 + 本库审计对齐）：其他任务报告「生成的 case.json 中 detectionItems 字段缺失 → llm_judge 缺失时默认走 ux-health 模式」。审计本库确认同源风险存在：`llm_judge.py` 的 `detection = case.get("detectionItems") or []` + `if detection else 全库 fallback`——ADAPT 用例字段缺失时**静默换 UX-HEALTH 六项判定**（执行 rc=0、result.json 照常产出、ADAPT checkpoints 一条没判、报告假通过）。现有护栏恰好有盲区：v2.2 的「配置缺失显式 fail」只覆盖 itemId 引用不存在 / 对象带 itemId 无 checkpoints·prompt 两种形态，**唯独字段整体缺失走 fallback**；`scenario_coverage_lint.py` 对空 detectionItems 显式容忍（FUNC 时代「纯代码断言路径」遗留——v2.2 已移除 FUNC，现行两类用例均走捕获+LLM，合法空字段用例已不存在）。UX-HEALTH 缺失走全库为良性（对其恰为正确判定集），行为保持。另一任务给的「对象内联 + checkpoints 透传」建议是生成侧契约——本库已实现（stage3 契约 + 转换器硬编码），但它依赖字段存在才生效，类型路由在 fallback 之后，堵不住「字段整个没有」，需本条判定侧兜底补全。

**实现**（2 文件，毫秒级静态检查：正常路径零改动零延迟；故障路径省 6 次 LLM 假判定）：
- **llm_judge.py**：`judge_case` 判定入口（E3 断言后、组包前）识别 ADAPT 用例（`category=ux-adapt` 或 caseId `ADAPT-` 前缀，caseId 缺失回退目录名）且 detectionItems 缺失/为空 → 构造无判据占位条目走既有 `_missing` 显式 fail 通道（零 LLM、verdict=fail、进修复循环；reason 指明修复动作=阶段3转换内联 checkpoints/expected 后重判）；`normalize_detection_items` 的 `_missing` 构造透传 `name`/`_missing_reason`（占位条目携带定制失败原因）；`_judge_one` 的 `_missing` 分支优先取 `_missing_reason`；文件头 docstring 补「字段缺失防呆」节。
- **scenario_coverage_lint.py**：空 detectionItems 分支分流——ADAPT 用例记硬违规 `missing_detection_items`（生成期拦截，与 judge 侧显性 fail 互为防线）；UX-HEALTH 保持容忍计 cases_skipped；docstring 设计约束同步。

**验证**（零真实 LLM——`judge_item` 打桩 + FakeJudge）：py_compile ×2 通过；A 负例（复制 run-20260923-155657 的 ADAPT-SIZE-001-FOLD 剥离 detectionItems）judge_case → total=1、verdict=fail、reason 含「detectionItems 缺失…已拦截静默降级」、judge_item 零调用、tokens 全 0；B 负例（UX-HEALTH-HOME-001-FOLD-CLOSE 剥离字段）→ 全库 6 项 fallback 行为不变（良性保留实证）；C 正例（ADAPT 字段完好）→ 内联路径正常 1 项判定；lint 负例 run rc=1（硬违规 missing_detection_items，UX 剥字段例计 cases_skipped 不违规）；lint 正例（run-20260923-155657 全部 9 用例 case.json+脚本）rc=0 无新增违规。

## v2.2.30（2026-09-23）

### try_rotate 锁定删除 + 设备形态旋转策略（tablet/phone/折叠屏×开合态三段式闸门）

**动机**（用户报告 + 用户决策）：① 设备设置的「自动旋转」为开，跑完一轮后变锁定——try_rotate 达成后 `set_display_rotation_enabled(False)` 防传感器漂移的锁定设计把开关留在关态无人归还；用户裁决**删除锁定**（真机静止无传感器重评估触发源；模拟器漂移已由判定侧 E3 形态断言兜底为显性 blocked，非当年假 FAIL）；② 顺用户口径确立**设备形态旋转策略**：tablet 支持 / phone 不支持 / 折叠屏折叠态（外屏）不支持 / 折叠屏展开态（内屏）支持。

**实现**（3 文件 + 文档）：
- **hypium_lib.py try_rotate 三段式重构**：① **已在目标朝向早退**（读宽高比即返回——竖屏用例全程零旋转、零开关触碰，比删锁定更彻底：连「开」侧借用也免了）；② **策略闸门**——`_device_class()`（懒探测一次，本 runner 缓存）判 phone → 打印 `ROTATION_POLICY_DENY` 拒绝；foldable 且 `fold_state() != 'expanded'`（折叠/灭屏/unknown；半折悬停双屏信号无区分度近似放行）→ 拒绝；拒绝即 False → require_form 抛 FormUnreachable 留痕（B4 不静默续跑不变）；③ tablet / 展开 foldable / unknown（保守放行=现状）→ 旋转循环。**成功路径与 finally 失败路径的锁定一并删除**（失败路径锁定最无据：形态没达成还顺手关用户开关）；入口 `enable(True)` 保留（锁定态强制旋转被部分系统拒绝，eval-v2 经验）——开关「开」进「开」出。require_form 先开合后旋转契约（v2.2.28）保证展开用例到旋转步必为 expanded、折叠用例多为外屏竖屏在早退步即达成。
- **device_gate.py**：抽出 `_probe_one(sn, reg)` 单台探测+分类（probe_devices 改为其循环，探测内容零改动）；新增公开 `probe_device(sn)`（注册表缺省加载 references JSON + 内置兜底）供 hypium_lib 旋转策略复用——与阶段3调度闸门同一条分类链。
- **script_template.py 约定 4**：补策略（phone 用例不得声明旋转形态；折叠旋转仅展开态）与不再锁定说明。require_form/FormUnreachable 消息同步策略口径。

**已知取舍**：hypium 6.0.7 无「读旋转使能状态」API——需要旋转时开关以「开」进「开」出（跑前手动锁定方向的设备会被翻回开，与设备出厂默认/常用态一致）；模拟器宿主横置跑竖屏用例的漂移回归由 E3 判定断言显性化（blocked、零 LLM、附补采建议），代价为浪费执行可重跑，非假数据。phone 拒绝路径无在线 phone 真机，逻辑 + 分类链 selftest 覆盖（如实注明）。

**验证**（Mate X5 真机 SN 22N0223A17012182，app 前台——华为商城 EntranceAbility）：py_compile ×2 通过；device_gate --selftest 18/18；真机四项全过——A 展开态内屏 try_rotate(ROTATION_90)=True（2224×2496 竖→2496×2224 横）；B try_rotate(ROTATION_0)=True 转回竖；C 折叠态 try_rotate(ROTATION_90) 打印 `ROTATION_POLICY_DENY: 折叠屏 folded 态不支持旋转` 返回 False、屏幕保持竖屏 1080×2504 不变；E 全程 `set_display_rotation_enabled` 调用 False 计数=0（开进开出实证）。close() FOLD_RESTORED 复原展开态正常。

**附带发现**（run 阻塞项，待用户处理）：待跑 run-20260923-113359 的目标 app `com.atomicservice.6917616998199900797`（EvalBeauty）**未安装**于 Mate X5（bm dump -n 报错、bm dump -a 全列表无此包）——阶段 3 执行会卡在 start_app，需先安装或核对 bundleName；同因还澄清了此前「内屏旋转不动」的误判：验证脚本未起 app 跑在桌面上下文（桌面不跟随旋转），app 前台时内屏旋转正常（eval-v2 口径复证）。

## v2.2.29（2026-09-23）

### FUNC/UX-H-07 示例与生成指令残留清零：两个模板 + 生成器指令层 +「8 步」计数系（审计遗留销项，删除范围经用户逐项确认）

**动机**（用户点名）：func 类别移除（v2.2）与 UX-H-07 截断清除（v2.2.15，16 处）都宣布过，但**示例层与指令层漏网**——`assets/test-cases-template.json`/`assets/test-spec-template.json` 停在「FUNC + 7 项 + 截断 3 步」时代（v2.2.25 遗留清单记录在案：「模板停在 7 项时代」「FUNC 双口径」「8 步×5 处」）。模板是阶段 2 LLM 生成器的**示例源**、stage2 分形清单是**生成指令**——两层都还在教生成器产出已删除的检测：**今日 run-20260923 的 02 产物实证泄漏**（TAB/FOLD 5 用例各带 3 步截断元素清单交叉比对 + expected_result 含截断，正是旧模板+旧指令的复刻）。

**实现**（7 文件，纯文档/示例零代码；用户确认「全部清理」口径）：
- **test-cases-template.json**：删 `funcTestCases` 内容（键保留空数组——与今日产物实况同构）；suite name 去「L0功能」；summary 修正 totalCases 6/funcL0 0/uxHealth 3（旧 5/1/1 与文件内 6 条用例自相矛盾）；TAB-LAND/FOLD-CLOSE 各删 3 步截断步骤 + expected_result 去「截断」（步数 8→5）。
- **test-spec-template.json**：删 TP-FUNC-HOME-001；TP-UXHEALTH 标题「7 项·v5.0 按设备类型分形」→「6 项·按 targetForms 分形」；detectionItems 中文名数组 → `UX-H-01..06` ID 数组（对齐 stage1 示例与实产物）；增 `targetForms`；standardIsolation v4.0→v4.3 + 分形说明（镜像今日 01 实产物措辞）；summary totalPoints 4→3、删 funcL0、deviceTypeCoverage 补 UXHEALTH。
- **case-format-guide.md v1.6.0**：FUNC 用例节/前置表 FUNC 行/FUNC id 规范全删（「FUNC 双口径」销项）；L5 标准基线 v4.0→v4.3；分形步数 8→5（「8 步」即截断 3 步的计数残留）；「三类」→「两类」。
- **stage2-test-case-gen.md**（生成指令层——**泄漏主源**）：分形清单删「截断检测拆为3步」整句与「phone 不生成遮挡/截断 action」的截断半句、8步→5步、stepsOverride 40/100/120→40/80/100（对齐分形规则表与实产物——旧值为 harmonyrun 时代残留）；L134/L207 同步去「和截断」。
- **stage1-test-spec-gen.md L140**：标准隔离 v4.0→v4.3、8步→5步；**SKILL.md**：用例类型表 8步→5步（L61）、L97 字号阈值 50/75px→统一 100px（v2.2.20 口径，审计遗留「SKILL:97」销项）；**verification-rules.md L139**：8步→5步。

**不动项**（误伤防护，沿用 v2.2.15 界定）：agent_ux_health/agent_verification/UX-base/域分册中「弹窗边缘裁切/文字截断」为 UX-H-05/06 检测内容语义；CHANGELOG 历史条目、references/archives/ 按惯例保留；phone 无遮挡步骤为**设计口径**（case-format-guide 分形规则「直板机不生成遮挡 action」，非残留，未加步骤）。

**验证**：两模板 json.load 通过；模板内截断步骤计数 0、UX 用例步数 4/5/5、detectionItems 6 项 ID 格式、TP 清单无 FUNC；全库 grep FUNC/func-l0/截断/8步——当前文档命中均为口径声明（「v2.2 起 FUNC 不再生成」）、历史叙述、产物计数，「8 步」仅存 archives/已生成产物/CHANGELOG 历史。

**遗留**：run-20260923-113359 的 02-test-cases（TAB/FOLD 5 用例×3 截断步）为阶段 2 已签收产物——执行阶段 3 时这些步骤会产出元素清单截图但不进 6 项判定集（浪费执行、不致误判）；是否重生成 02 由用户决策（重生成即自动收敛 5 步口径）。

## v2.2.28（2026-09-23，销项补录——接线当日完成验证，CHANGELOG/文档同步随 v2.2.29 批次补记）

### 折叠屏软件开合接入执行链路：4607 隐藏 SA 开合 + RenderService 双屏状态确认 + require_form(fold=) 扩展

**动机**：阶段 2 的 FOLD 用例此前依赖物理开合（B4 以「try_rotate 全败」为折叠态信号、FOLD-CLOSE 需人工折叠后跑）；Mate X5 穿刺实证 hidumper 4607 隐藏 SA 可软件控制折叠/展开/半折（完整记录见 skill 根 fold-control-4607-probe.md），接线后折叠形态切换可确定性软件执行。

**实现**（4 文件 + 注册表）：
- **hypium_lib.py**：模块级公开 `hdc_shell`/`parse_fold_screens`（RenderService `foldScreenIds_`+双屏 powerStatus → 屏幕清单）/`classify_fold_state`（expanded/folded/screen_off/unknown——inner 取最大面积屏）/`query_fold_state`（非折叠优雅 (None, [])）/`load_fold_cmd_config`（读 `references/device-registry.json` `fold_control` 节，`per_device` 按 SN 覆盖 service_id/args，缺省内置 4607 + -p/-y/-z）；Runner 增 `fold_state()`/`set_fold_state(target, timeout=12)`——先唤醒（**灭屏态双屏均无区分度**，实测启动即 screen_off）、发命令（**回显空=本机不支持**，无效 id 对照法）、轮询至目标态（中途灭屏再唤醒）；`half` best-effort（-z 有 DMS banner 但无双屏信号变化，实证）；`_fold_switched` 标记 → `close()` 先复原展开态（G2 形态泄漏对策折叠版）；`require_form(rotation=None, fold=None)` 先开合后旋转（B4 语义扩展，失败仍抛 FormUnreachable）；`device_state()` 增 `fold_state`；`capture()` 改单次 device_state 复用（旧实现每捕获点隐式调两次，含 hidumper 开销）。
- **device-registry.json v1.1**：增 `fold_control` 节（service_id/args/per_device 覆盖口 + note 存证：4607 为隐藏 SA，`hidumper -ls` 不列出）。
- **probe_forms.py**：增 `probe_fold(sn)`（折叠→确认→展开复原→确认；fold_state/fold_controllable/fold_note 入能力表）+ argv 化（`python probe_forms.py <sn,...> <out.json>`，移除旧硬编码路径）；parse 纯函数复用 hypium_lib。
- **script_template.py**：约定 4 扩展——折叠形态写法 `require_form(fold="folded"/"expanded"/"half")`（可与旋转组合，先开合后旋转）。

**验证**（真机 Mate X5 ALT-AL10 SN 22N0223A17012182，2026-09-23；脚本 opencode\foldtest\verify_fold.py）：纯函数回归 4 断言（parse/classify/registry 加载含未知 SN 回退/非折叠查询）；`set_fold_state("folded"/"expanded")` 往返 True——device_state 随开合切外屏 1080×2504/内屏、fold_state 字段正确；启动恰逢灭屏（screen_off）→ 唤醒防护实战生效；`close()` FOLD_RESTORED；`device_gate --selftest` 18/18 无回归。4 条 FOLD 用例自此可软件执行。

**文档**：fold-control-4607-probe.md（接线状态节，当日已写）；SKILL.md + stage3-test-exec.md 资产行（本批次补齐）；本条目补录。

## v2.2.27（2026-09-23）

### 设备闸门分类体系重构：单一事实源 + 三方法探测 + unknown 不猜测（跨机真机事故根因修复）

**动机**（用户跨机执行事故实证）：折叠屏真机被判直板机 → 手机用例错绑折叠屏执行。旧 `classify_device` 三重缺陷：① 折叠关键词表与 device-matrix.md 家族脱钩（漏 nova Flip/Pocket/Pura X 小折叠阔折叠家族）；② 只探 model+devicetype——真机 model 返回内部代号（实测 MatePad Pro=XYAO-W00），营销名在 `const.product.name`（stage2 方法 C 载体根本没探测）；③ 兜底静默 `return "phone"`（不确定时猜测，配合闸门就是错绑事故）。定性为**类问题**：分类规则硬编码与文档事实源漂移、探测信号不全、失败静默猜测、无防回归——逐个补丁治不了，需体系化四层。

**实现**（`device_gate.py` 重构 + 新增 `references/device-registry.json`；plan_cases/write_case_skip/apply_plan 匹配与落盘语义零改动）：
- **① 单一事实源**：新增 `references/device-registry.json`（折叠家族关键词来自 device-matrix「设备表述对齐」表、SN 映射来自「模拟器条目」表、vp 阈值来自 stage2 L224 口径；与 device-matrix.md 互指防漂移；新增设备/家族只改 JSON 一处；缺失/损坏时内置副本兜底，`--registry` 可指定路径）。
- **② 探测对齐 stage2 三方法**：`probe_devices` 增探 `const.product.name`（真机营销名所在）、`hidumper -s 3301` 姿态（特征词保守匹配，**非空≠命中**——本机平板实测该命令回 PowerManager 帮助文本为负例）、`RenderService -a screen` 分辨率+density（density 正则与 probe_forms.read_density 同口径）；param 报错回显（`Get parameter ... fail!`，实测格式）视为空。
- **③ 新分类链（优先级 + evidence 每台打印可审计）**：SN注册表 → 姿态命中 → devicetype 平板词（2in1 优先于 fold 词——MateBook Fold 归平板）→ 折叠关键词×name\|model（mate x 覆盖 Mate X5/X6/X7/XT、pura x 覆盖 Pura X/Max、flip/pocket 补齐小折叠）→ devicetype 折叠词 → 竖屏 vp 宽（min(w,h)/(dpi/160)<600→phone，density 不可读该规则不启用——device-matrix 红线：不凭分辨率硬推 vp）→ devicetype phone 兜底（evidence 明示「建议人工核设备」）→ **unknown 不猜测不绑用例**（宁可显式 skip 留痕也不静默猜 phone——闸门的存在意义就是防错绑；`--devices-json` 显式 class=人工裁决出口）。
- **④ 防回归**：`--selftest` 18 断言（device-matrix 全家族代表 + 边界：Pura 70 不被 pura x 误伤、MateBook Fold 平板词优先、姿态命中、model 关键词、全信号缺失→unknown），改注册表/规则后必跑。
- **顺带**（沿用旧代码的计数失真）：skip 汇总数改为实际写入数——[KEEP] 防覆写不计入（`write_case_skip` 返回 `(summary, wrote)`，`apply_plan` 返回实际写入数，main 打「已写 N 个（其中 M 个 [KEEP] 未覆写）」）。

**验证**（零 LLM、零历史数据改动）：
- py_compile PASS；`--selftest` 18/18。
- **事故场景离线重放**（devices-json 喂 Mate X7 真机字段格式 model=代号/name=营销名/devicetype=phone）：class=foldable（依据=关键词「mate x」命中 name）、FOLD 用例 RUN、PHONE 用例 SKIP——旧代码此场景判 phone 错绑，实测复现差异。
- unknown 场景：无信号设备（未知端口模拟器 model=emulator）→ class=unknown + WARN + 全用例 skip 不绑定。
- 历史 run-20260922-224221 重放：9 个 result.json MD5 前后全一致（防覆写护栏实证），计数口径「已写 0 个（其中 5 个 [KEEP] 未覆写）」。
- 本机真机在线探测：2PR6R23C02001240 → class=tablet（devicetype 平板词），新探测字段 name=HUAWEI MatePad Pro 取回成功，TAB 用例 RUN / FOLD+PHONE 用例 SKIP。

**文档**：device-matrix.md（「设备表述对齐」节增机器可读对应物互指注记）；SKILL.md version 2.2.27 + device_gate 资产行 v2.2.27 段；stage3-test-exec.md（资产表行 + 流程步骤1分类链描述）；本文件。

## v2.2.26（2026-09-23）

### reason 量化契约 + 执行/判定流水线并行（run-224221 执行分析两项落地）

**动机**（run-20260922-224221 执行分析 7 项问题中用户选定的两项）：① reason 泛化仍在首判出口——TAB-PORT UX-H-01 判 pass 但 reason 零数字（audit 警告 1 项），A6 兜底重判是双倍 token 的事后补救（本 run 2 项重判烧 62,825 tok 才换来补强 reason）：量化要求前移写进 SYSTEM_PROMPT 让首判就带数字，泛化警告与 A6 触发率自然下降；② 执行与判定完全串行——本 run 判定纯时延 435s / 执行 464s，判定不占设备却整段干等执行，3 用例重叠可省 ~3-4 min，9 用例满编省 8-10 min。

**实现**（`llm_judge.py` 单文件，判定核心路径零改动）：
- **reason 量化契约（#2）**：SYSTEM_PROMPT 输出契约新增一条——pass/fail 的 reason 必含像素/占比/列数/字号/阈值对比等具体数字（附示例句式「瀑布流 4 列 < 预期 5 列」「左右各 72px 未贴边，占比 0.944 < 0.99」）；skip 不强制（短 reason 合法——audit/A6 本就只查 pass/fail）。纯 prompt 契约前移，A6 机制保留作契约失守时的兜底。
- **流水线并行（#4）**：`--no-refresh`（--case-dir 判后不刷新 run 级 03——后台判定进程用，防执行侧/多个后台判定并发写）；`--refresh-only`（与 --run-dir 连用，零 LLM 只走 collect_run_report——不进 --run-dir 判定路径，避免 resume 语义把已判项误标 resumed 污染计数）；`collect_run_report` 落盘原子写（tmp + os.replace——读端永远见完整 JSON，Windows/Linux 语义一致）。编排模式与实测收益口径见 llm_judge.py 文件头「流水线并行」节。
- 用户弃选项存档：#1 UX-H-01 双阈值口径（跨轮漂移修复）、#3 A6 重判降本、#5 自适应等待、#6 config 明文 key 卫生——见本次会话执行分析，待后续决策。

**验证**（零新增真实 LLM 调用）：
- py_compile PASS；`--help` 两新 flag 输出正常。
- `--refresh-only` 重放 run-20260922-224221：`[refresh-only] 生成 9 / 门禁跳过 6 / 实执行 3，通过率 84.6%，audit 1`，03 重生成 **FC 逐字节一致**（聚合确定性无漂移）。
- `--no-refresh` temp 骨架（复制 ADAPT-SIZE-001-TAB 的 case/captures/judgments）：resumed=1 零 LLM、无「[run 报告已刷新]」行、temp run 根 **无 03 落盘**；正对照（去掉 flag）03 正常生成、JSON 可解析（原子替换路径实测）。

**文档**：SKILL.md（v2.2.26 + 阶段3 流程「流水线并行模式」括注 + llm_judge 资产行 v2.2.26 段）；stage3-test-exec.md（资产表行 + CLI 两例 + 判定消息结构 reason 量化句）；本文件。

## v2.2.25（2026-09-22）

### 判定正确性五件：续判输入指纹 + 重跑清理全量 + 命名前缀契约 + Web 盲区防护 + 落盘规范化（全 skill 深度审计第一批）

**动机**（全 skill 深度审计，判定正确性 P0/P1 五项）：① 修复循环重捕后旧判定被 A2 断点续判复用——v2.2.24 只看判定合法性不看输入版本，「测空页面」修复重捕后旧判定零漂移复用（与 stage3「修复后重捕规则」直接矛盾）；② 执行侧重跑清理只清捕获物不清 judgments/result.json——重跑成功后 5c 判定续判旧判定（新证据配旧结论）；③ UX-H-02（滑动区域）capture_tags 精确匹配吃不到 `05_scroll_{n}` 滚动序列——生成器对滚动页面产 `05_scroll_*` 捕获时滑动区域检测退化为 `01_initial` 单图判定（无前后对比）；④ A3 确定性 skip 对 Web 容器页面假 skip——无障碍树不透出 Web 内部输入节点，零输入节点 ≠ 页面无输入能力（假 skip 虚增通过率）；⑤ LLM 返回 issues/checks 非法结构（字符串/null/非 dict 元素）→ aggregate_checks 与 report_builder 渲染 KeyError 崩溃（合成 run 增量刷新路径全链崩）。

**实现**（5 文件代码 + 3 文件文档）：
- **A2 输入指纹**（`llm_judge.py`）：`load_valid_judgment(jf, captures_file)`——判定文件 mtime 早于 captures.json mtime → None（作废重判）；captures.json 缺失跳过指纹校验仅查合法性；`_judge_one` 续判传 `case_dir/captures.json`；`--run-dir` 历史重放不受影响（judgments 落盘晚于证据）。语义：**判定有效性绑定其输入版本**。
- **重跑清理全量**（`hypium_lib.py`）：`HypiumCaseRunner.__init__` 增 `judgments_dir` + `_clear_previous_round()`——清空范围从捕获物（screenshots/layout_trees/popups）扩展到 judgments/ + result.json + captures.json/popup_events.json（isdir 防护），重跑即全新证据链，与 A2 指纹互为防线。
- **命名前缀契约**（`llm_judge.py` + `ux_judge_prompts.json` + `scenario_coverage_lint.py` + `script_template.py`）：`_capture_matches`（name 等于 tag 或以 `tag_`/`tag-` 前缀开头）+ `_select_captures` 单一实现（judge_item 判定输入与 deterministic_skip 共用——消除 v2.2.24 两处选择逻辑漂移）；UX-H-02 capture_tags = `01_initial`/`01_after_swipe`/`05_scroll`；lint scroll_action 接受双前缀；模板 L9-10 捕获命名硬约束示例。**定案**：前缀而非任意子串——防 `05_scroll` 误吃 `05_screen_top`（遮挡检测捕获）。
- **Web 盲区防护**（`llm_judge.py`）：deterministic_skip 树含 Web 组件（type 含 `web`）→ 返回 None 回退 LLM 判定。
- **落盘规范化**（`llm_judge.py` + `report_builder.py`）：judge_item 内 issues/checks 落盘前归一 list[dict]（非法值/非 dict 元素剔除，在 aggregate_checks 之前）；report_builder asserts/meta/rows/judge_ms/model 全 null 防御（rows 循环 `if r:` 包裹 + issues 元素 dict 过滤 + model fallback 遍历取首个非空）。
- **顺带**（模板审计项）：script_template L8 start_app 幂等措辞（禁 force-stop/stop_app，窗口栈损坏风险见 stage3 3d）；L16-17 清理语义全量披露。

**验证**（全离线，零真实 LLM 调用；mock 端口 8765 落 Windows 保留段换 18923）：
- py_compile 4 文件 PASS；单测 `unit_v2225.py` **37/37**：mtime 指纹 8 分支（含 --run-dir 重放不受影响）、前缀匹配 8 断言（`05_screen_top` 不被 `05_scroll` 误吃等边界）、_select_captures 3、Web/静态/输入/退化树/tags 无命中 5、_clear_previous_round 3、judge_item 规范化+前缀选图 3、report_builder 合成 run 8。
- 全链路 `run_chain_tests.py` **35/35**（v2.2.24 28 项回归 + 新 7 项）：R5 修复轮语义——captures.json 定稿晚于判定 → 全量重判 6 请求（det-skip 项重走确定性 skip 零 LLM），证据未变 → 5 项续判 0 请求；R6 UX-H-02 喂图——`01_initial`+`05_scroll_1/2` 三图全进判定（n_img=3，旧精确匹配只 1 图）。
- 期间工程教训：edit 工具对多行块做空白宽松匹配会破坏缩进/吞行（report_builder rows 循环、stage3 目录树两例实证）——多行编辑后必须 py_compile + 行数/缩进核对。

**文档**：stage3-test-exec.md（5b 重跑清理全量语义、捕获点命名节前缀契约、意图映射表滑动行、CLI 续判注释、判定调度节 v2.2.25 修订块）；SKILL.md version 2.2.25 + hypium_lib/llm_judge/lint 三资产行；本文件。

**遗留**：审计第二/三批未动（FUNC 双口径、verdict XSS、pass_rate=0 被 or 吞、total fallback 混口径、v2.2.24 字段零渲染、interrupted 假失败渲染、UX-H-04/05/06 无 tags 互串、compact_layout_tree 无 origBounds、基准图虚假声明、模板/test-cases-template.json 停在 7 项时代、「8 步」×5 处、SKILL:97 50/75px 残留、9 .pyc 残留、avoid-area.md 死链等——见审计报告，待用户决策批次推进）。

## v2.2.24（2026-09-22）

### 判定调度四件：断点续判 + 动态超时 + 前置确定性 skip + audit 泛化重判（清单 A2/A4/A3/A6）

**动机**（`02-问题解决方案清单.xlsx` 四项，run 实战数据实证）：① 判定中断后重跑 = 全量重判作废已有合法判定（A2——捕获物在本地、judgments 在本地，中断重跑却烧全量 token）；② 固定 300s 超时杀长尾项（A4——实测单项 352s，8 图判定链合理耗时被当故障）；③ 泛化判定占 23%（32/135，A6——「页面整体正常」类 reason 每项仍花全价 LLM，人工不可复核）；④ UX-H-04 在无输入页面 30/30 全判 skip（A3——LLM 花钱确认「页面没输入框」，树侧可机械确证）。

**实现**（1 文件代码 + 3 文件文档，全部在 `llm_judge.py`，四件逐项独立、与并发正交、与 v2.2.23 blocked 前置断言正交——调度顺序：_missing 检查 → A2 续判 → A3 确定性 skip → LLM 判定 → A6 重判）：
- **A2 断点续判**：`load_valid_judgment()`——judgments/<item>.json 存在且 verdict ∈ {pass,fail,skip} 且无 interrupted 标记 → 复用（`resumed: true`）零 LLM；`--rejudge` 强制全量重判。**interrupted 语义**：调用失败的 fail 占位（网络/超时路径）写 `interrupted: true`——网络错误不是判定结论，重跑必重判；`_missing`/blocked 不落 judgments 不受影响。历史 run 默认重跑 = 全续判零 token（兼容验证见下）。
- **A4 动态超时**：`LLMJudge.timeout_for(n_images)` = timeout_base(90) + timeout_per_image(45)×图数，clamp [120, 900]（2 图 180s/4 图 270s/8 图 450s 覆盖 352s 长尾）；`judge_item` 按本请求实际图像数（截图+基准图）计算并传 `chat(timeout=…)`，judgments 逐项记 `timeout_used` 可审计；`--timeout` 固定值逃生（兼容旧行为）。
- **A3 前置确定性 skip（仅 UX-H-04）**：`deterministic_skip()` + `DET_SKIP_RULES`——captures 引用的全部布局树（选择逻辑与判定输入严格一致：capture_tags/image_policy=latest）零输入类节点（type 含 textinput/textfield/searchfield/richeditor/textarea/editor、key 命中、或**非空 hint 占位符**——实测 SearchField+「搜索关键词」形态，仅存在于 _probe/_sig 探针树）→ skip（`deterministic: true`、confidence 0.95、零 LLM）。**护栏**：树缺失/不可读/退化（总可见节点 <10）不触发（dump 失败不是「无输入」证据，假 skip 虚增通过率）；`--no-det-skip` 逃生。语料验证：9 run 全部 UX-H-04 实判 30/30 skip 与规则 100% 一致。
- **A6 audit 泛化重判**：`needs_rejudge()`（verdict ∈ pass/fail 且 audit_warning 且 reason 零数字）→ 附 `REJUDGE_DIRECTIVE`（补证据指令：元素名+位置+数值）重判一次。**三分支不否决原判**：同判且不再泛化 → 采纳（`rejudged: true`，采纳的是补强后判定）；verdict 翻转 → 保原判标 `rejudge_conflict`（单次重判采样噪声不能改结论，人工复核）；重判失败 → 保原判。skip 不触发（短 reason 合法）。
- **summary/控制台**：summary 增 `resumed`/`det_skipped`/`rejudged` 计数；逐项行带 `⟨断点续判⟩/⟨确定性skip⟩/⟨重判⟩/⟨重判冲突⟩` 标记；`--run-dir` 逐用例行带三项计数。

**偏离清单原案**（两处，数据驱动定案）：
1. **A3 范围收缩：UX-H-05（弹出框遮挡）确定性规则实证放弃**。清单原案「树侧判无弹窗→skip」：322 树全语料扫描后弹窗指示词无法收敛——ContainerModal/AtomicServiceMenu 是原子化服务容器常驻节点（195809 几乎每树都有、LLM 判「无弹窗」）；自定义弹窗（182826 DialogCall 04_popup_open）无统一类型指示；171840 **自发权限弹窗**（非场景触发）是场景侧规则反例。收紧规则 → 假 skip 虚增通过率（skip 计入通过率，v2.2.23 口径）。真弹窗指示（Paf.Permission.*/ModalPage）仅出现在 LLM 判 pass 的 run，规则只会漏判不会收紧——维持 LLM 判定。
2. **A6 触发条件收紧：字面条件（audit 或 reason<50 字或无数字）→ 实测 80% 触发率（135 判定 108 触发，重判风暴）否决**；audit_warning 单独 37%；定案「audit_warning 且 reason 零数字」= 32/135 = 23%（样本全部为「整体正常/布局正常」真泛化）——中文 reason 30-45 字含数值即达标，<50 字条款属误伤；「无数字」保留但以 audit_warning 前置过滤（regex 黑名单对含数值 reason 的命中是误伤，不作为独立触发）。

**验证**（全离线，零真实 LLM 调用；mock = 本地 8765 端口脚本化 OpenAI 兼容端点，按请求文本归因条目、区分首判/重判并落请求日志）：
1. py_compile PASS；纯函数单测 **29/29**：timeout_for（固定模式/动态 0-4-8-20 图：120-270-450-900 clamp 边界）、deterministic_skip（真实 213100 FOLD-CLOSE 7 树→skip；合成树 TextInput/SearchField/非空 hint→不触发；退化树 <10 节点→不触发；全不可见树 0 可见→不触发；无树记录→不触发；非注册 id/uses_layout_tree=False→不触发；image_policy=latest 与判定输入一致性）、load_valid_judgment（合法/interrupted/blocked verdict/损坏 JSON/缺失 5 分支）、needs_rejudge（6 分支：pass+audit+零数字触发、含数字豁免、无 audit 不触发、skip 不触发、fail+no-checks 触发、fail 含数字豁免）。
2. 全链路 **28/28**（mock LLM + 合成用例 + 213100 真实树/截图）：R1 默认调度——请求分布精确（UX-H-01×1、UX-H-03×2 含重判、UX-H-07×2 含重判、UX-H-04/UX-H-06 **零请求**）、UX-H-03 泛化→重判采纳（rejudged + reason 含 480px 量化证据）、UX-H-07 重判翻转为 pass→**保原判 fail**+rejudge_conflict、UX-H-04 deterministic skip（model=None/confidence 0.95）、UX-H-06 种子判定续判（resumed + 原 reason 保留）、timeout_used=180 落盘、tokens 落盘、控制台三类标记、通过率口径（skip 计入）不变；R2 默认重跑——全 5 项续判零请求、结论零漂移、冲突标记随续判保留；R3 `--rejudge --no-det-skip`——7 请求全量重判（UX-H-04 走 LLM 得 pass）、resumed/det_skipped=0；R4 interrupted 标记——仅该项重判（1 请求）其余 4 续判；**213100 整 run 复制件兼容重放**——`--run-dir` 默认全续判（FOLD-CLOSE/PORT 断点续判 6/6、FOLD-LAND blocked 短路）、零 LLM 请求、**双跑 verdict 集合逐用例一致（零漂移）**。
3. 验证脚手架：`%TEMP%\opencode\v2224\`（unit_v2224.py / mock_llm.py / run_chain_tests.py；debug 脚本 2 个）。期间顺手实证一条 mock 工程经验：prompt 正文交叉引用其它检测项 id（UX-H-03 检测标准提及 UX-H-01），mock 归因必须用全角括号包裹的「（UX-H-0X）」形式。
- 文档：stage3-test-exec.md 新增「断点续判与判定调度（v2.2.24）」节（四件设计/护栏/UX-H-05 放弃实证/触发率校准）、CLI 示例增 --rejudge、audit_warning 条目增重判语义、资产表 llm_judge 行同步；SKILL.md version 2.2.24 + llm_judge 资产行同步；本文件。

**遗留**：A3 词表覆盖面靠 `--no-det-skip` 人工兜底（新输入组件类型进词表需改 `_INPUT_TYPE_TOKENS`）；A6 重判率 23% 待下次全量 run 实测校准（若仍高提 `--no-rejudge`… 当前无需开关：重判只影响泛化项自身 token，不否决结论）；xlsx 状态列回灌待用户决策。SKILL.md/stage3-test-exec.md/CHANGELOG 同版本 2.2.24。

## v2.2.23（2026-09-22）

### blocked 态 + 通过率口径重构：环境受阻显性化，假失败清零（清单 E3/E4/B4/A9/B5 + F5 验证场景）

**动机**（`02-问题解决方案清单.xlsx` 五项 P0/P2，三 run 假数据实证）：verdict 只有 pass/fail/skip 三态，「证据本身无效」的用例被迫二选一——run-195809 形态错配假 FAIL×2；run-213100 FOLD-LAND 声明横屏 4 捕获点实测全 portrait 仍判出结论、3 用例 App 意外退出后桌面截图照常判 84.2% 通过率；run-220220 旋转失败脚本 WARN 后继续（实战脚本 25-27 行反模式），竖屏截图判「横屏检测」假 FAIL + 18s/例空探测。

**实现**（5 文件代码 + 3 文件文档）：
- **B4 形态硬门禁**（`hypium_lib.py` + `script_template.py`）：`require_form(rotation)`——try_rotate 全方向失败抛新异常 `FormUnreachable`；模板规则 4 重写（禁「WARN 后继续」），主流程 `except FormUnreachable → runner.skip_case("form_unreachable", …)` 落盘 blocked result + 打印 `CASE_SKIPPED`（执行器见协议不调判定）。**偏离清单原案**（两处，已定案）：①「探测前判物理折叠态」无通用 hdc API → 以「try_rotate 全败」为信号 + stage3 坑清单记档；②防覆写护栏同 device_gate（已有判定产物 total 键拒绝覆写）。
- **E3/A9 判定入口前置断言**（`llm_judge.py`）：`_env_block_reasons(case, captures)`——① 形态：声明 form 标签（land/port 关键词）与 device_state 实测 orientation **全量**不符 → form_mismatch（**部分不符放行**：旋转/RESIZE 用例合法中间态）；② 前台：capture 的 foreground_package ≠ case.app_package → app_not_foreground（**历史数据无该字段软放行**——无从校验不引入新失败模式）；③ captures 空 → no_evidence。命中 → 全项 blocked 短路（单条 `__env_block__` 合成行、execution_status=env_mismatch、零 LLM 调用、附补采建议 BLOCK_ADVICE）。
- **B5 捕获点存活**（`hypium_lib.py`）：`capture()` 入口 `_ensure_app_alive()`（`auto_ensure_app_alive=True` 可关）——aa dump 前台包名（解析下沉 `foreground_package() -> (ok, bundle)`，B11 app_foreground 改为其包装、六分支语义不变）；非目标 → 幂等 aa start 重拉一次（不 force-stop）→ 成功记 `app_re_pulled`，仍非目标如实记 `foreground_package`。**偏离清单原案**：「树根包名校验」实证不可行——UiTree dump 根节点 attributes 无 package/bundleName 字段（run-213100 存档佐证），改 aa dump 前台包名。captures record 新字段 foreground_package/app_re_pulled。
- **E4 execution_status 口径**（`llm_judge.py` + `device_gate.py` + `report_builder.py`）：result.json 增 `execution_status` 枚举（executed / not_executed_gated / env_mismatch / error），与 verdict 解耦；`collect_run_report` 聚合按状态分类（旧数据兼容：无 execution_status 带 device_gate 键 → gated、其余 → executed），**通过率分母只含实执行**，报告头强制列「生成 N / 门禁跳过 K / 环境受阻 B / 实执行 J」+ blocked_items；report_builder 头部指标重排、blocked 紫徽章（VERDICT_LABEL + b-blocked CSS）、门禁跳过/环境受阻用例分类渲染与导航着色（st-gated/st-blocked）、n_fail_cases/judge 耗时/token 只统计实执行；device_gate skip 产物增 execution_status=not_executed_gated（旧字段保留兼容）。
- **顺带修复（验证中发现）**：`llm_judge --items` 过滤的是 prompt 库而非判定集——库被过滤后未列出的 detectionItems 引用全部落 `_missing` 假 fail（与帮助文本「仅判定指定检测项」不符；生产不传 --items 不受影响）。修正为过滤 normalize 后的判定对。`--run-dir` 循环打印区分 BLOCKED/GATED/ERROR。
- 文档：stage3-test-exec.md 新增「环境受阻（blocked）与通过率口径」节（blocked 两处落点/坑清单/E4 状态表/「读报告先看分母」）、5a 流程增 CASE_SKIPPED 协议、失败分类表增环境受阻行、结论模板改 E4 口径、资产表 5 行同步；SKILL.md version 2.2.23 + 6 行同步；本文件。

**验证**（全离线，零真实 LLM 调用）：
1. py_compile 5/5（hypium_lib/llm_judge/device_gate/report_builder/script_template）。
2. 单元 15/15：require_form（False→FormUnreachable/True→放行）、skip_case（blocked 格式/护栏不覆写/损坏文件可覆盖）、_ensure_app_alive 四分支（目标快路径 (pkg,False)/重拉成功 (pkg,True)/仍非目标如实返回/探测不可用 (None,False)）、B11 回归六分支（真机 1240 解析 ok=True + mock FOREGROUND→True/全 BACKGROUND→False/他应用前台→False/不可解析→None/hdc 失败→None）。
3. **F5 离线重放**（213100 复制到 temp，原件不动；假 config 指端口 9 无监听）：FOLD-LAND → blocked(form_mismatch)「声明 landscape 的 7 个捕获点实测全部 portrait」、零 token ✓；FOLD-PORT（注入 foreground_package=com.ohos.launcher 模拟 App 退出）→ blocked(app_not_foreground) ✓；EMPTY-CAP → blocked(no_evidence) ✓；FOLD-CLOSE（历史数据无新字段、形态不涉 land/port）→ 不阻断进 LLM（连接拒绝实证已触达）✓；GATED-OLD（旧 device_gate 产物）→ 自动归 gated ✓。E4 聚合：生成 6/门禁 1/受阻 3/实执行 2、pass_rate 分母仅实执行、blocked_items=3、tokens_total=0。
4. report_builder HTML：新头部指标/blocked 徽章 ×3/st-blocked·st-gated 导航着色全部命中；**213100 真数据只读回归**（--out 重定向）：4/4 全 executed、门禁 0/受阻 0、零 blocked 徽章——旧数据渲染与旧版一致（向后兼容）。
5. F5 真机补采可行性：在线 1240 未装 `com.atomicservice.6917617018788965646`（bm dump 全列表 0 命中；目标装在离线设备 2LT0123615000133）——**真机补采推迟到下次全量 run**（本次离线重放已证明判定层正确拦截，栅格 8列 vs 4列的真缺陷确认待补采后转工程）。

**遗留**：B4 真机折叠态端到端（物理折叠下 require_form 全败→CASE_SKIPPED）与 F5 补采均随下次折叠设备全量 run 验证；SKILL.md/stage3-test-exec.md/CHANGELOG 同版本 2.2.23。

## v2.2.22（2026-09-22）

### 稳定性小包：config 回退链 + GBK 控制台自愈 + lint 双规则 + start_app 布尔自检（清单 D1/D2/B13/A7②/B11）

**动机**（`02-问题解决方案清单.xlsx` 对账 + 实战中断实证）：run-215804 孤 run 缺 config.yaml 判定环节中断 43 分钟才发现（D1）；GBK 控制台管道下 print 中文/⚠ 直接 UnicodeEncodeError 崩断执行链（D2，防御性修复）；同 run 生成脚本 3 例直连 `UiDriver` 绕过 runner 需返工（B13）；detectionItems 写了库外 itemId 到判定层才发现无判据可用、被静默吞成 skip（A7②）；start_app 失败无法区分「加载慢重试可救」vs「前台被占重试无用」（B11）。

**实现**（10 文件代码 + 3 文件文档）：
- **D1 config 回退链**（`llm_judge.py`）：`--config` required → 可选——显式指定且不存在立即报错（防 typo 静默换源）> case 目录 config.yaml > run 根 config.yaml（--case-dir/--run-dir 推导）> skill 根 `multi-form-test-pipeline/config.yaml`（复制一次后孤 run 全局免疫）> 全缺失 sys.exit 列出已查路径。实测 run-215804 目录结构与回退链完全对上。
- **D2 GBK 自愈**（`assets/hypium` 全部 9 个 py + script_template 生成脚本头部）：`sys.stdout/stderr.reconfigure(encoding="utf-8", errors="replace")`（hasattr 守卫）——代码级自愈，不依赖调用方记得 `python -X utf8`。顺手修复模板潜伏 NameError（line 34 用 `os.path` 但从未 import os）。
- **B13 raw UiDriver 硬拦截**（`scenario_coverage_lint.py`）：非注释行命中 `from hypium import …UiDriver` 或 `UiDriver(` 调用 → 硬违规「必须经 HypiumCaseRunner」（窗口栈治理/弹窗清理/调试轮覆盖全在 lib）；**对全部用例检查，不依赖 detectionItems**——纯代码断言路径用例同样拦。`script_template.py` docstring 增第 7 条约定同步（措辞刻意规避 lint 自身正则，不自噬）。
- **A7② 引用型 itemId 存在性**（同文件）：detectionItems 引用型条目（纯字符串 / 无 prompt+checkpoints 的裸对象）的 itemId 必须存在于 `ux_judge_prompts.json` 的 items——判定期才能取到判据；带内联判据的 ADAPT 对象（如 ADAPT-CP）是合法内联检测项不查；`--prompts` 参数可覆盖库路径（默认 lint 同目录）；库缺失/结构异常降级软告警不阻断执行。
- **B11 start_app 布尔自检**（`hypium_lib.py`）：`start_app() -> bool`——锚点命中即 True（快路径零开销）；无锚点/超时路径新增 `app_foreground()`（`hdc -t <sn> shell aa dump -l` 按 AbilityRecord 块解析 bundle name+state 配对，格式实证于 2PR6R23C02001240）确认：前台被占/未起 → 幂等 aa start 重拉一次（`_confirm_foreground`）；hdc 失败/格式不识 → None → 保守放行（维持旧语义，探测不可用不引入新失败模式）。**偏离清单原案**：原案「前台被占 → force-stop 再 start」——不采纳（force-stop 破坏窗口栈+无障碍焦点脱钩，v2.2.15 特意移除过；幂等 aa start 已覆盖「切前台」语义且无副作用），与用户确认后定案。
- **B3/B8/B14 核查结论（零改动闭环）**：scroll_to_edge 已是新版签名（`on_screen=`/page_guard 锚点守恒+PAGE_DRIFT BACK 回页 = 更强回顶兜底）、步长=容器高 70% 非小步快跑、模板全走 runner——三项在 v2.2.15–21 期间已顺带回灌，本版不改码仅记档。
- **D3/D4（requirements.txt + 启动预检）：暂不修改**（用户决策 2026-09-22，设计仅对话留档）。

**验证**（全离线，无 LLM 调用）：
1. py_compile 10/10 过（9 资产 py + 模板）。
2. D1 三路径：缺 config 的假 run → 报错并列出 4 个候选路径+建议（rc=1）；显式错路径 → 立即报错不回退（rc=1）；run 根放 config → 打印「回退命中」后正常进入判定流（走到缺 captures 才停，符合预期）。
3. B13/A7② 正反例：坏脚本（import UiDriver + `UiDriver(` 调用，且 detectionItems 为空=代码断言路径）→ 2 处命中 rc=1；`{"itemId":"UX-H-99"}` → 硬违规；清掉后干净 run → rc=0（GOOD 的 UX-H-01 合法引用 + 模板风格文本零误报）。
4. B11 六分支：真机 2PR6R23C02001240 实测（目标 BACKGROUND → False）+ mock（FOREGROUND → True / 不在 mission 列表 → False / 格式不可解析 → None / hdc 失败 → None）。
5. D2：本机 Python 3.12.10 管道 stdout 实测已默认 utf-8（chcp 936 + 清 PYTHONUTF8/PYTHONIOENCODING 也不崩）——原崩溃场景本机不可复现，reconfigure 定位为**旧版 Python / UTF-8 mode 关闭环境的防御性兜底**，本机执行无害（对照组/实验组输出一致，零回归）。

**遗留**：B11 真机端到端（前台被占场景实测重拉）随下次全量 run 观察；SKILL.md/stage3-test-exec.md/CHANGELOG 同版本 2.2.22。

## v2.2.21（2026-09-22）

### 新增：hypium 执行层弹窗自动治理——权限类点同意、广告/营销类点关闭或跳过

**动机**（用户需求 + EvalBeauty run-20260921-171840 实证）：`ADAPT-SIZE-001-FOLD` 冷启动后「美业模板」原子化服务隐私弹窗（DOM key 前缀 `Paf.Permission.*`，取消/同意按钮）常驻遮挡超值次卡列表，ADAPT-CP 误判「弹出框遮挡」fail。执行层此前完全没有弹窗处理能力。

**实现**（`assets/hypium/hypium_lib.py` 为主，4 文件）：
- `clear_popups()`（≤5 轮：dump 树 → 分类 → 点击 → 重扫，处理链式弹窗）+ `start_app()` 薄包装收尾自动调用（原逻辑抽为 `_start_app()`，语义不变）——模板与全部存量脚本统一入口都是 start_app()，**对存量脚本追溯生效**；`auto_clear_popups=False` 构造参数可关。
- 分类纯函数 `scan_popup_actions()`（离线可测，模块级）：权限类=key 正则 `Paf.Permission.button_confirm`（实证精准）+ 按钮文本{同意/允许/仅本次允许/使用期间允许/同意并继续}；广告类=跳过(Ns/秒)/跳过广告/关闭广告/以后再说/稍后再说/知道了/关闭 + 无文本 × 图标 close/skip/jump 语义 key 兜底，跳过优先。
- **实测抓到并修复的关键误命中**：`AtomicServiceCloseId/CloseIconId` 是原子化服务容器系统 chrome 的「关整个 app」×（run-171840 01_initial 树实证）——`^AtomicService` 前缀 key 黑名单排除，永不点击。
- 防误点护栏：非 Paf 精准匹配要求按钮面积 <10% 屏面积；点击链 key → text → bounds 中心坐标兜底（driver.click 支持坐标元组）；点击未生效（隐私长文未滚到底解锁「同意」）弹窗内上滑一次自愈，同一弹窗只自愈一次；残留只告警 `POPUP_REMAINING` 不抛错。
- `__init__` 新增 `popups/` 归档目录与 `popup_events.json`，与 screenshots/layout_trees/captures.json 同步走「调试轮覆盖语义」清理（重跑轮只反映最新一轮）。
- `stage3-test-exec.md` 新增「弹窗治理」节（机制 + 三条防误清边界）；SKILL.md hypium_lib 资产行同步；版本 2.2.21。

**防误清检测目标的三条边界**（用户问「弹窗检测会不会被误去除」触发的设计补强）：
1. 触发入口仅两处（start_app 收尾 + 脚本显式调用），**绝不挂 capture()**——UX-H-05 需故意触发并捕获弹窗，截屏前自动清会销毁判定证据；
2. 每轮清理前证据归档 `popups/round_N.jpeg` + `popup_events.json`（不注册 captures.json，判定主输入/报告不消费，被清弹窗仍可事后审计）；
3. stage3 生成脚本硬规则：以弹窗为捕获目标的步骤（UX-H-05 全部、ADAPT 弹窗适配类）之前禁止调用 clear_popups()，清理只允许发生在「导航被弹窗阻挡」时。

**验证**（离线回归 `scan_popup_actions` 纯函数，10/10 PASS）：实证树 `06_form_fold_md.json` 命中权限弹窗 button_confirm（key 精准、bounds 吻合）且不点取消；`01_initial.json` 只命中隐私弹窗、chrome × 被黑名单排除；合成广告树（跳过 3 优先于以后再说）；干净页面零命中；大 CTA「同意」面积护栏拦截；有文本时 key 兜底不触发（关闭订单不误点）。真机重跑本用例不可行（app 装在原设备 1347，当前在线 1240 未装）——下次 EvalBeauty 全量跑自然生效，届时预期 POPUP_DISMISSED 审计日志 + 截图无弹窗、ADAPT-CP 不再因弹窗误判。

## v2.2.20（2026-09-22）

### 变更：大图大字字号阈值统一 100px——不再区分设备形态与屏幕形态（基线 v4.3，两套标准同步）

**动机**（用户决策）：原双阈值（外屏/直板机 50px、内屏/平板 75px）按形态区分，判定路径多一步「先确认形态选阈值」；统一 100px 简化口径。影响：灵敏度放宽——phone 侧宽松 2 倍、tablet 侧 1.33 倍（90px 大字今后 pass），属预期。

**阈值换算**（保留原方法学校准比例）：字号 100px（原 50/75）；W/N 阈值 = 字号+5px = 105px（原 55/80）；A+B 联用 H 阈值 = 1.4× = 140px（原 70/105）；B 单独极端 H 阈值 = 2.4× = 240px（原 120/180）。

**实现**（10 文件，两套隔离标准同步改）：
- **UX-HEALTH 侧（基线 v4.2→v4.3）**：`agent_ux_health.md` 检测项 3——判断标准 4 条形态 bullets → 1 条统一阈值行（背景图豁免保留）、阈值表 4 行 → 1 行、示例流程改「任一形态，阈值 100px」并同比放大示例数值（W/N 110/H 150/>105px）维持超标演示、尾注补 v4.3 演进；`ux_judge_prompts.json` UX-H-03——判定标准 1 去形态列举、阈值表 2 行 → 1 行；`test-cases-template.json` 3 处 checkpoint 示例 → 100px；`stage2-test-case-gen.md`/`case-format-guide.md` 分形表阈值列 3 格 + 预填规则 → 100px。
- **ADAPT 侧（同步，标准隔离但口径对齐）**：`agent_verification.md` §3.4 阈值表 2 行 → 1 行、删「先确认形态选阈值再判」；`verification-rules.md` 索引行/action 示例/预填规则/阈值差异表 4 处；`UX-base/agent_datudazi.md`（域分册）bullets+表+示例同步。
- 版本引用修正：stage2/case-format-guide/verification-rules/SKILL.md 中 4 处滞后的「v4.0 基线/工程化标准」→ v4.3。
- SKILL.md version 2.2.20 + 基线行标注 v4.3。

**验证**：
1. 断言：两 JSON 合法；7 个规范文件活性 50px/75px 词边界清零（agent_datudazi 阈值表+示例的 105px×2 属新值）；基线仅尾注历史「v3.0 单一 50px 标准」1 处保留、75px 归零。
2. 真实 LLM 重判（WeChat TAB-PORT，qwen3.7-plus）：**6/6 pass、2 skip**——UX-H-03 证据显式引用新阈值「'微信(5)' H=50px…均远小于 **140px 阈值**」（原判定引用 105px 旧阈值，证明新口径生效）；UX-H-01/UX-H-06 仍 pass 且 v4.1 留白豁免、v4.2 悬浮豁免规则引用完好——无回归。

## v2.2.19（2026-09-22）

### 修复：UX-H-06 悬浮元素豁免——悬浮按钮/悬浮窗压盖滚动内容不再误判遮挡（基线 v4.2）

**动机**（run-20260921-220220-EvalNews 实证）：`UX-HEALTH-HOME-001-FOLD-LAND` 的 UX-H-06（页面重叠&遮挡）fail——滚动截图 05_scroll_3 中右下角**回到顶部悬浮按钮**压盖新闻缩略图右下角，被规则 2「页面内遮挡：控件互相压盖…像素边界有交集即重叠」（0 容忍）直接命中。悬浮元素固定定位、浮于滚动内容之上是行业标准设计意图，非缺陷。全库 9 run 扫描：UX-H-06 fail 仅此 1 条且正是悬浮元素类——标准缺口明确。

**实现**（用户决策：悬浮压滚动内容豁免；压固定交互控件/自身被裁切仍判）：
- `agent_ux_health.md`（基线 v4.2）：检测项 6 判定标准新增规则 6（悬浮元素豁免）——悬浮按钮（FAB/回到顶部/客服悬浮球）与常驻悬浮窗（mini 播放器）对**滚动内容**的压盖不算遮挡，识别判据=多张滚动截图中该元素位置固定不动、底层内容滚动；**仍判遮挡**：① 悬浮元素遮挡**固定交互控件**（底部 TabBar/常驻按钮/输入框等不随滚动移动的元素）致不可点——滚动内容会动、固定控件不动，跨截图对照区分；② 悬浮元素自身被边缘裁切/越界/与固定 UI 重叠。术语定义补「悬浮元素」；检测项 5 前置规则加**范畴界定**——常驻悬浮窗/悬浮球不属于弹出框范畴（非 modal），不适用六步检查。
- `ux_judge_prompts.json`（同源同步）：UX-H-06 检查规则加第 6 条豁免；UX-H-05 前置规则加范畴界定一句。
- SKILL.md version 2.2.19 + 基线行标注 v4.2。

**验证**：EvalNews 误判用例离线重判（复制 case 目录、清判定产物、真实 LLM qwen3.7-plus 重跑）——**UX-H-06 fail→pass 翻案**：checks 新增「悬浮元素检测 - FAB按钮」条目并显式引用豁免（「回到顶部按钮[1974,2072][2124,2222]在滚动截图中位置固定，符合悬浮元素豁免规则，未遮挡TabBar等固定控件，自身无裁切」）——识别判据（跨截图位置固定）与两个保留 fail 条件（压固定控件/自身裁切）均被执行；UX-H-01/02/03 pass、UX-H-04/05 skip 与原 run 一致。另：该 case 为 7 项时代产物，detectionItems 仍引用 UX-H-07（现行库已无）→ 重判按设计显式报「检测项配置缺失」fail 提示修正，属时代断代产物非本次变更回归。

## v2.2.18（2026-09-22）

### 修复：留白检测口径收紧——只测左右，上下留白不检测（基线 v4.1）

**动机**（run-20260921-215804-EvalWechat 实证）：`UX-HEALTH-HOME-001-TAB-PORT` 的 UX-H-03（大图大字）fail，但字号（50px≪105px 阈值）与图片高度两项均 pass——fail 落在 LLM 自造的第三条 check「页面布局留白异常」：微信聊天列表 6 项自然结束于 y=1299、TabBar 起于 y=2350，中间 1051px 空白被判「占屏高 42% → 未适配平板竖屏双栏布局」。三重根因：① UX-H-03 判定标准第 3 条「排版等异常」是无排除项的口袋条款；② 留白项 scope 全库一直是「左右两侧」但从未明文排除上下方向；③「应为双栏」属产品形态设计判断，不在任何判定标准内。

**实现**（用户决策：不测上下留白，只测左右；排版条款保持开放式不枚举）：
- `agent_ux_health.md`（基线，唯一事实来源，v4.1）：检测项 1 新增「检测范围」条——仅左右两侧（水平方向），上下方向留白（列表自然结束/空态/无内容/内容量不足）一律不检测；检测项 3 保持原开放式排版条款，仅新增两条排除——上下方向留白（留白类只按检测项 1 左右口径）、产品形态设计（单栏/双栏/信息密度），附 EvalWechat 误判实证。
- `ux_judge_prompts.json`（同源同步）：UX-H-01 prompt 加【检测范围（v4.1）】节；UX-H-03 判定标准 3 保持原文，追加双排除（① 上下留白不属任何检测项问题；② 产品形态设计不属判定依据）。
- SKILL.md version 2.2.18 + agent_ux_health 行标注 v4.1。

**已知取舍**：不可滚动页面的大面积下方空白（内容区被限高类真缺陷）从此不报——视觉回归检查不审信息密度，缺区块类问题归 ADAPT checkpoint/基线对照管；排版异常其余判定（压缩/错乱/重叠等）不受影响，保持开放式。

**验证**：微信误判用例离线重判（复制 case 目录、清判定产物、真实 LLM qwen3.7-plus 重跑 6 项）——**UX-H-03 fail→pass 翻案**：checks 第三条按开放式排版口径执行且显式引用排除规则（「底部留白属于列表自然结束，符合豁免规则，无布局异常」）；其余 5 项判定与原 run 完全一致（5 pass 1 fail + 2 skip → 6 pass + 2 skip，差异仅 UX-H-03）。中途曾试枚举式（五类白名单）版本同样翻案，按用户决策回退为开放式条款+双排除并复验通过——排除条款独立起效，不依赖枚举。

## v2.2.17（2026-09-22）

### 修复：设备-用例类型闸门——形态错配用例不再全量跑上单台设备（清单 A8，方案 A+B）

**动机**（run-20260921-195809-EvalCalendar 实证）：9 条用例（含 2 phone + 4 foldable）全量跑在唯一连接的平板上（SN 2PR6R23C02001347），UX-HEALTH-PHONE 甚至以平板横屏态执行——形态错配只能靠判定层 SYSTEM_PROMPT 规则 5（I1）兜底，症状缓解根源未堵。双重缺陷：① 阶段 3 执行无类型闸门（`device_sn` 无差别取当前设备，「requires 校准」只有文档口径无实现）；② 阶段 2 生成违反自家规范（stage2 L128「requires 与 form 一致」）——9 条用例 `requires.models` 全填平板型号（含 FOLD/PHONE 用例）。

**实现**：
- **A（新资产 `assets/hypium/device_gate.py`，纯 stdlib 调度层）**：① `classify_device()` 设备类型分类（SN 注册表〔本机模拟器实测 5555=tablet/5557=foldable/5559=phone〕→ `const.product.devicetype` → model 折叠关键词 → 分辨率兜底，与 device-matrix.md 同源）；② `plan_cases()` 两级闸门——一级 `case.form`×连接设备类型硬匹配（匹配用例 `device_sn` 写回对应设备，不再无差别取第一台），二级 requires 细筛（models 子串匹配、占位符 `<...>` 视为空、phone|foldable 布尔门禁冗余校验）；③ 不匹配 → `write_case_skip()` 写 result.json（llm_judge summary 格式，03-report 可聚合，verdict=skip 不进失败分母，reason 写明 form 与当前连接设备）；④ **防覆写护栏**：已有判定结果的用例不被闸门 skip 覆写（重放/补跑不丢数据）；⑤ CLI：`--run-dir` + 在线 hdc 探测 / `--devices-json` 离线复盘 + `--apply`。
- **B（stage2-test-case-gen.md 自检清单硬项）**：requires 与 form 一致（phone→`requires.phone=true`、foldable→`requires.foldable=true`、tablet→只含平板型号），注明错填后果（FOLD 绑平板型号 → 折叠屏在场仍全 skip）。
- 文档：stage3 步骤 1 设备探测补类型分类、步骤 2 requires 校准标注由闸门接管、新增步骤 **4b 设备-用例类型闸门**（CLI + 语义 + 195809 场景量化）、资产表登记；SKILL.md 资产表 + version 2.2.17。

**语义**：生成侧仍全量（设计完整性），执行侧按连接设备裁剪——单台平板场景 9 条→3 条 TAB，墙钟 -60% 以上，skip 不占设备不调 LLM；三类设备全连时全量可跑且各归其机。

**验证**（离线，Calendar 9 用例复制到临时目录 + 平板档案）：21/21 通过——分类单测 8 项（SN 注册表/devicetype/fold 关键词/分辨率兜底/占位判定）；单台平板场景 3 TAB 可跑+device_sn 写回+6 skip（summary 格式、reason 可追溯）+03-report 聚合兼容（6 用例 100%、未执行用例不在场）；requires 型号细筛；防覆写护栏（二轮闸门不覆写首轮 skip）；**B 必要性实证**（错填 requires.models → 折叠屏在场 FOLD 仍 0 可跑；按 B 修正后三类设备全连 9/9 且各归其机）。`py_compile` 通过。

## v2.2.16（2026-09-22）

### 优化：llm_judge 分组并发判定——判定段墙钟 ~减半（清单 A1 串行瓶颈）

**动机**（eval-v2 实测）：`judge_case` 逐项串行调 LLM 是阶段 3 第一瓶颈——判定段占全程 53-83%，UX-HEALTH 6 项 15-44s/项、一轮 ~2min，9 个用例判定累计 ~29min。串行纯属客户端实现问题：各检测项判定相互独立，无共享状态。

**实现**（`llm_judge.py`）：
- `judge_case` 逐项 for 循环改为**分组并发**：`--concurrency N`（默认 3）个检测项一组 `ThreadPoolExecutor` 并发、组间串行——judgments 归档与 results 顺序恒等于 detectionItems 顺序；`concurrency=1` 退化为原逐项串行。判定质量零变化：每项仍独立请求/独立 JSON/独立审计链/独立重试/单项失败不阻断。
- **并发正确性修复**（随并发引入的必改项）：① `chat()` 返回值从 content 改为 `(content, 本次 usage)`——旧代码 per-item tokens 读全局 `recent_usage`，并发下线程 A 会读到线程 B 的用量（归属串号）；usage 随返回值走，天然线程私有。② `total_usage` 累计与快照读写加 `threading.Lock`（`snapshot_usage()` 锁内快照，per-case tokens 差值基准）。③ judgments/{id}.json 各项写独立文件，天然无竞态。
- `main()` 新增 `--concurrency`（CLI 两个入口均透传）；模块 docstring 用法与并发语义说明。

**文档**：SKILL.md 资产表 llm_judge 行补并发语义（version 2.2.16）；stage3-test-exec.md 资产表行 + CLI 示例补 `--concurrency` 说明。

**验证**：离线干跑（monkeypatch `session.post` 层——真实 `chat()` 锁/累计/返回值全程跑通，171840 的 UX-HEALTH-HOME-001-PHONE 7 项样本复制到临时目录）：14/14 通过——并发 3 时 6 次调用组内时间窗重叠=3、墙钟 0.65s vs 串行 1.93s（<60%）、results/judgments 顺序与 detectionItems 一致、per-item tokens 归属正确（假用量按项编码可区分）、summary/实例级 tokens 汇总正确、UX-H-07 缺失引用仍显式 fail 且不消耗调用、concurrency=1 无重叠且判定结果与并发完全一致。`py_compile` 通过。

## v2.2.15（2026-09-22）

### 修复：UX-H-07（页面截断检测）模板残留彻底清除——生成/判定两端口径统一为 6 项

**动机**（eval-v2 跨 run 实证）：判定 prompt 库 v2.0.0 仅有 6 项（UX-H-01～06），但阶段 1/2 生成模板示例仍列 `UX-H-07`——生成的 case.json 引用库中不存在的 itemId 且无内联判据，llm_judge 落「检测项配置缺失」**假 FAIL**（run-20260921-171840 六用例、run-20260921-211500 两用例实证；News 220220 项目内嵌旧实例则判 skip——多实例漂移的另一面）。模板-库失配即跨 run 复盘问题 A7。

**实现**（16 处）：SKILL.md——description 与 UX-HEALTH 用例表「7 项/截断检测」→「6 项」、去「无遮挡截断」、version → 2.2.15；stage1-test-spec-gen.md——测试点公式、步骤 4 标题/正文、detectionItems 字段说明、分形步数括注、直板机 action 说明、自检清单、JSON 示例共 8 处口径 + 示例数组删 `"UX-H-07"`；stage2-test-case-gen.md——JSON 示例数组删 `"UX-H-07"`（同例 expected_result「6 项检测」口径随之自洽，消除原 327/329 行自相矛盾）；stage3-test-exec.md——prompt 库表行、场景编排顺序「→截断多形态」、捕获点命名 `06_form_{tag}` 整行、场景生成顺序截断段、多形态截图原则截断句、UX-HEALTH 判定路径行、baseline「extract 模式（截断提取）」句、混合栈适用性行；llm_judge.py——detectionItems 归一化注释「默认7项」→「默认6项」。

**不动项**：判定库 `ux_judge_prompts.json` 本就 6 项（零改动）；本 CHANGELOG 历史条目（检测项 6→7 演进史）按历史记录保留；「遮挡/截断/留白/重叠」checkpoint 分类语义（verification-rules/agent_ux_health 的弹窗内部边缘截断、页面边缘裁切）属 UX-H-05/06 内容，未误伤。

**验证**：全库 grep——references/SKILL.md/assets（md+py+json）中 `UX-H-07`、「7 项/7项」、截断检测专项口径清零，仅 CHANGELOG 历史条目按惯例保留。

## v2.2.14（2026-09-20）

### 变更：设计基准对照判定（baseline_image）——高保真 HTML 接入判定链

**动机**（用户提议 + 实验实证）：ADAPT 判据是文字（verificationPlan.check + xlsx 阈值），「lg 下多列自适应」无法表达具体预期——判定 LLM 只能凭阈值猜。对照实验（Calendar C1/C2，纯文字判据 0 命中的结构性缺陷）：给一张**设计基准图**（高保真渲染/正常态截图）+ 实机缺陷态截图，3 意图全命中、证据为「基准 vs 实机」双向描述——判定范式从「阈值猜预期」升级为「对照设计基准」。

**实现**（llm_judge.py）：case.json 新增可选 `baseline_image` 字段（单基准 str / 形态级 dict 按 orientation 解析）→ `resolve_baseline` 解析 → 基准图作为**第 1 张**视觉输入 + `BASELINE_COMPARE_DIRECTIVE`（结构性对照：列数/铺展/导航/留白一致 pass，显著偏离 fail 写双向差异；工程微差不计；形态错配走规则 5 双重职责）；文件缺失降级纯阈值路径不阻断；extract 模式不适用。未声明时现行路径**完全不变**（增量非破坏）。

**契约**（stage3 新节）：上游高保真产物约定 `.onemulti/output/hifi/{form}.png`（建议上游生成 HTML 时无头浏览器顺手截图落盘）；转换时写入 case.json。

**端到端验证**：迷你 case（baseline_image=GT 正常态图 + 5559 实拍缺陷态）走 `--case-dir` 全链路——FAIL 命中 C1+C2，证据坐标级（「卡片固定 1592px 未随 3184 宽自适应」「右区 x:1592-3184 大片留白」），token 17,977/用例。

## v2.2.13（2026-09-20）

### 修复：截断检测 extract 提取召回不对称——纯图形小图标单侧遗漏被语义比对放大成「功能截断」假阳性

**发现**（v2.2.12 语义比对的下一层缺口）：HOME-001-TAB-PORT 复测重判后 UX-H-07 收敛出的 2 项「真实缺失」（店铺电话图标、导航图标，缺失形态 tablet-portrait）经三重证据交叉验证为**假阳性**——① 布局树：竖屏店铺卡片右缘存在与横屏完全同构的两个 48×48 无文本 Image 节点（竖屏 [1416,773]+[1484,773]，横屏 [2216,877]+[2284,877]，同位于店名/订单数行右侧）；② 像素渲染：图标区域内容像素占比与颜色分布横竖屏一致（15% vs 17-19%，浅灰底+深色线条），竖屏真实渲染了图形；③ 横屏提取准确识别该两图标。**根因**：extract 模式纯视觉提取（`uses_layout_tree: false`），无文本的 48px 小图形按钮在 1920×2880 截图中过小，竖屏一轮 LLM 提取漏掉——语义比对再聪明也只能比对它拿到的两份清单，**单侧提取遗漏必然被放大成截断**（比对输入的有效性 = 两份清单各自的召回质量）。

**修复**（llm_judge.py 新增 `_icon_hints`）：extract 分支逐形态提取时，从该形态捕获的布局树收集**无文本 Image/Button 近似方形控件**（24-128px）的坐标清单附进提取消息——树是无障碍层的运行时事实，无文本节点也有 bounds；LLM 据此回看截图对应区域，纯图形控件不再依赖"恰好看见"。冒烟验证：本用例竖屏树的两个漏检图标（[1416,773]/[1484,773]）正确进入提示清单。

**判定修正纪律**（本次执行）：假阳性不改数据——judgment 文件 `revision` 字段保留初判 verdict/reason/issues 与完整证据链（树节点坐标、像素比对数据、树文件路径），修正后的 verdict 可审计。本用例 UX-H-07 fail → pass（pass 3→4/fail 4→3）。

## v2.2.12（2026-09-20）

### 修复：判定输入的「场景态漂移」与截断比对的两处机制缺口（HOME-001-TAB-PORT 复测连环暴露）

复测 v2.2.9 修复版 try_rotate 首跑成功（横竖屏双形态真实达成），但判定输入审计连环暴露三处缺口，全部修复：

1. **滚动误触导航 → 后续捕获整组离题**（hypium_lib.scroll_to_edge + page_guard）：首页第 5 次上滑被应用解释为点击、导航进「添加车辆」页（05_scroll_4→5 之间，树指纹实证），后续 9 张滚动捕获 + 整组竖屏捕获全部离题成无效判定输入——「场景编排完备」不等于「场景执行受控」。修复：scroll_to_edge 新增 `page_guard` 参数（**页面守恒锚点，每轮滑动后校验**，锚点消失自动 BACK 自愈一次、未恢复即停且离题帧不进 on_screen 捕获）。**锚点必须选常驻框架控件**（底部 Tab/侧导航）——内容区控件会被列表虚拟化回收（实测 areaPicker 第 4 屏从树中消失而 tab_home 全程常驻），误报离页。
2. **UX-H-07 form_tags 空 → 截断检测全量假性 skip**（llm_judge extract 分支）：库条目 `form_tags: []` 空列表使形态筛选循环空转，直接落「无多形态截图」skip——run-20260918 全 24 条 UX-H-07 skip 此前被归因「直板机单形态合规」，实际平板双形态用例也从未真正比对过（skip 的合规性本身也需要证据）。修复：形态集合从 captures.json 实际捕获**动态推导**（库条目显式非空时优先——设备可达形态是运行时事实，库无法预知）；同时补「单一形态 → skip」中间语义（原代码单形态会误判 pass：union 全 True）。
3. **截断比对字符串精确匹配 → 机制性假阳性**（cross_compare_truncation）：两次独立提取的元素命名天然不可对应（「城市选择器」vs「城市选择北京」——一多形态间布局重构 + LLM 自由命名无词典约束），代码精确匹配实测 53 元素 49「缺失」几乎全为命名错位；基线 agent_ux_health.md 检测项 7 原设计即 agent 语义级比对，v2.0 工程化为代码比对时丢失该能力。修复：judge 可用时走 **LLM 语义比对**（同一功能不同命名视为对应；布局容器形式差异/滚动覆盖深度差异/系统级元素不计截断），代码精确匹配保留为无 LLM 兜底。

**执行编排配套**（run-20260918 用例级，防漂移版脚本模板）：形态预设前置（首个捕获前 try_rotate 达成目标形态——G2「用例间泄漏」防御的用例内对称；设备「碰巧的形态」+ 传感器漂移会让 05_scroll 组拍在错误形态）；滚动调用传 page_guard。

**验证**：HOME-001-TAB-PORT 防漂移版重跑 RC=0，34 张捕获形态标签与 device_state 100% 一致（竖屏 32 + 横屏 2），页面指纹全程首页零漂移；语义比对重判后 UX-H-07 假阳性收敛。

## v2.2.11（2026-09-20）

### 修复：hypium 脚本生成未对照 device-matrix——probe_forms 凭分辨率硬推 vp 违反矩阵红线

**审计发现**（用户质询「生成 hypium 脚本有没有参考 device-matrix.md」触发）：eval-v2 全部 gen_cases/probe_forms 生成时**未打开过 device-matrix.md**——① `probe_forms.breakpoint_vp` 以 `/2.5` 系数从分辨率硬推 vp，**直接违反矩阵开篇红线**「不要凭硬件分辨率推 vp：受 densityDPI 与系统策略影响」（各机 density 2-3 不等，误差可达 ±50%，能力表 bp 标注失真）；② `requires.models=["emulator"]` 为现场发明（矩阵只列真机型号，模拟器条目缺失）；③ verifyStates 断点用的是 stage1 内嵌的同源规则（间接合规）。**根因是加载指派缺口**：SKILL.md 把 device-matrix 指派给「阶段 1/2」，而阶段 3 的形态路由/能力探测恰恰最需要它，无指引兜底。

**修复**：① probe_forms 的 vp 换算改为 **densityDpi 实测**（hidumper/param/hypium API 在本模拟器环境均无 density 读取渠道 → 断点诚实标 `unknown(density 不可读)`，判定层以截图视觉证据为准——症状判定本不依赖断点数值）；② **device-matrix.md 补「模拟器条目」**（eval-v2 实测回填：三台模拟器的分辨率/旋转行为/枚举错位/宿主姿态钳制，requires.models 用 "emulator"）；③ stage3 步骤 4 与 SKILL.md 加载表补「阶段 3 形态/断点标注须对照 device-matrix（含模拟器条目）」。

## v2.2.10（2026-09-20）

### 修复：try_rotate 达成形态后不锁定——传感器自动旋转在场景动作中把形态拉回宿主姿态

**复测实证**（run-20260918 UX-HEALTH-HOME-001-TAB-PORT 重跑，v2.2.9 修复版首跑）：01_initial 竖屏捕获后 **6 秒内**（仅一次 swipe，无任何旋转命令）屏幕变横屏，滚动逐屏组 12 张整体形态漂移（device_state 诚实记录 2880×1920，form 标签仍是写死的 tablet-portrait）；此后 try_rotate 枚举遍历达成竖屏，竖屏/横屏组拍摄期间形态稳定。

**根因**：try_rotate 成功路径 `return True` 时自动旋转保持开启（旧版仅全败路径才复位）——模拟器宿主窗口横置姿态下虚拟重力传感器持续读「横放」，遗留开启的自动旋转在首次 swipe 触发重评估时把屏幕拉回横屏。**返回 True 的语义承诺是「形态已达成」，不锁定则承诺可被传感器随时撕毁**。

**修复**（hypium_lib.try_rotate）：达成目标朝向后先 `set_display_rotation_enabled(False)` 锁定再返回 True；`finally` 兜底确保全路径自动旋转复位。下次 try_rotate 进入时重新开启，组间切换不受影响。

**配套数据卫生**：本次 run 的 captures.json 中 05_scroll×12 的 form 标签按 device_state 实际形态修正为 tablet-landscape 并在 purpose 注记漂移原因——form 标签是脚本预期值，device_state 的实际宽高才是判定输入的真相源（记忆 data-precondition 既有结论的再次实证）。**编排缺口注记**：本 run 的 gen_cases.py（9-18 生成）在 01_initial 前无形态预设步（apply_form 前置是 eval-v2 G2 经验之后才接线的）——「用例内漂移」与 G2 的「用例间泄漏」同族，新 run 生成器已具备防御。

## v2.2.9（2026-09-20）

### 修复：try_rotate 的旋转校验被枚举错位误导——横竖屏实际可达却被误判 skip

**复测动机**：run-20260918 的 UX-HEALTH-HOME-001-TAB-PORT 竖屏捕获整组 skip，用户要求复测确认归因。

**像素级复测**（CoolMall 原工程、orientation=auto_rotation、5555 平板）三项实锤：
1. **get_display_rotation 与 set 的枚举基准系统性错位**：set(ROTATION_90) → 实际竖屏（截图 1920×2880）但 get 读回 ROTATION_0——旧 try_rotate 的字符串相等校验**把实际成功的旋转误判为失败**，触发 `set_display_rotation_enabled(False)` 复位与 FORM_SKIP；
2. **枚举→物理朝向映射本身错位**（该设备 set 90 产生竖屏）——不可按枚举预设候选分类；
3. **竖屏/横屏均真实可达**（历史 case 的「竖屏不可达」结论不成立——竖屏证据当年拿得到，被校验 bug 葬送）。

**修复**（hypium_lib.try_rotate 重写）：校验改用**宽高比**（w<h=竖屏，像素不会错位）判定朝向达成；从目标枚举起步**遍历全部四个枚举**、任一朝向达成即成功；全败才关自动旋转复位返回 False。验证：CoolMall 上竖屏/横屏双向 ✓。

**衍生结论修正**：eval-v2 的 H3「应用无 orientation 配置时旋转失效」与 J2「旋转能力随应用变化」**部分案例实为本枚举错位误判**——真实约束是「特定枚举值被传感器钳制」（如 0/270 不可达但 90 可达），修复后的遍历策略天然兼容。I2 形态重映射与能力探测（probe_forms 的 rotatable 判定同样改用宽高比）逻辑价值不变。

## v2.2.8（2026-09-20）

### 变更：混合栈（H5/Flutter/RN）适用性验证与执行纪律

**实测（H5/ArkWeb）**：EvalCalendar SettingH5 页实证——点击原生「设置」入口成功进入 H5 页（截图证实页面完整渲染：通用设置/隐私政策/清除缓存/版本 1.0.3），但 **dumpLayout 407 节点全部是 Web 组件下方的原生首页内容，H5 内容 0 节点暴露**——ArkWeb 不向无障碍树穿透。结论三分层：原生入口操作 ✓ / H5 页内操作 ✗（BY 定位不可用，裸坐标被禁）/ 截图+LLM 视觉判定 ✓（7 项检测路径天然适配，不依赖 DOM）。Flutter/RN 无本地样本，官方 FAQ「仅支持 Stage 模型」——机制推断同类，待实证。

**回灌**：stage3 新增「混合栈工程适用性」节（三分层可行性表 + 三条执行判定纪律：H5 用例只编排原生入口+截图、不附 Web 下层布局树、ADAPT 判据聚焦视觉层不依赖 DOM 数值）。

## v2.2.7（2026-09-19）

### 变更：eval-v2 全量收官（9 工程 21 案例）+ I2 形态重映射资产化

**终局战报**：可执行 9 工程 21 注入案例命中 **13（62%）**。第一批 5 工程（I1 规则 5 重判后）：Weather 3/3（对照）、Wechat 3/3、Calendar 1/3、News 1/2、Fitness 0/3。第二批 3 工程（I2 形态重路由，TAB 用例直接路由横屏 lg 设备）：**Beauty 3/3、Stuffs 1/2、Exercise 1/2——第二批平均召回 71% 显著高于第一批 57%**，横屏路由对召回的正向贡献得到实证。MallSvc 工程不可执行（元服务）。

**新发现**：
- **I3 判定方差**：temperature=0 仍无法锁定多模态判定的确定性——Fitness 同输入两轮判定 F2/F3 命中翻转（±2）。判定稳定性是多模态判定的固有约束，聚合层需多次判定投票或方差标注（待建）。
- **I1 规则 5 生效验证**：重判证据中出现规则措辞原文（「形态判定 skip；但当前横屏形态下……」照常报告异常）。
- **J1 原子服务不支持**：installationFree 元服务 HAP 装不上（签名链不同）+ aa start 不可用——skill 需前置识别元服务工程并标注不可执行。
- **J2 能力表应用相关**：形态旋转能力随当前安装应用变化（Wechat 可转、Beauty 不可转）——forms-capability 必须每工程装包后重探。
- **K1 多 HAP 分步安装**：entry+HSP 合装静默部分失败（entry 缺失但报成功），必须先 HSP 依赖后 entry 分步装。

**资产化**（assets/hypium/ 新增）：`probe_forms.py`（I2 形态能力探测 → forms-capability.json，每工程装包后跑）；`init_device.py`（C3 拦截链通用处理器：隐私同意→广告跳过→权限不允许→引导问卷跳过）。执行编排参考 eval-v2-run/derive_gen_i2.py（能力表驱动的用例-设备重映射派生）。

## v2.2.6（2026-09-19）

### 变更：eval-v2 五工程批量实战回灌（总召回 9/14=64%）

**战报**：5 工程（Weather/Calendar/Fitness/News/Wechat）14 注入案例命中 9。Weather 3/3、Wechat 3/3、Fitness 2/3、Calendar 1/3、News 0/2。163 项判定 147 通过、audit 警告 30、判定 token 3,735,775。命中证据全部为 checks 审计链的 bounds+数值级描述。

**召回波动的两个主因（本次最重要发现）**：
- **I1 形态错配判定语义未定义**：同一「横屏跑竖屏用例」情形，LLM 有时报异常（命中）有时全 skip（漏检）——不可复现。**已回灌**：SYSTEM_PROMPT 全局规则 5「双重职责」——形态不符的意图判 skip，但当前形态的视觉异常必须照常检查报告。
- **I2 形态能力→用例重映射缺失**：平板旋转失效（应用无 orientation 配置时 set_display_rotation 不生效）导致 lg 形态系统性缺失，宽屏症状整体漏检。症状暴露强度与形态宽度正相关（3184px 横屏最强）。编排层「形态能力探测→用例重路由」为待建项。

**资产修复**：script_template CASE_DIR 自解析（H2——跨工程执行时相对 cwd 造成整套脚本串目录）；hypium_lib 构造时同步清理 captures.json（H1——幽灵截图引用）；生成器形态约束接线 + FORM_UNREACHABLE skip 语义（G1）；用例间形态泄漏对策（G2——每用例显式设置形态）。全部经验固化进 stage3「eval-v2 实战经验」节（11-17 条）。

## v2.2.5（2026-09-19）

### 变更：eval-v2 评测集首工程（EvalWeather）实战回灌

**评测背景**：TestDemo/evalset-v2 缺陷注入基准（9 工程 22 注入案例，症状仅宽屏暴露），跑全流水线后对照 GT 判分。EvalWeather 战果：**GT 召回 3/3（100%）**——W1 断点失效（手机布局拉满）/ W2 定位栏压窄 / W3 留白过多全部命中，命中证据全部为 checks 审计链的 bounds+数值级描述（判定输出契约 v2 实战验证通过）。44 项判定通过率 84.1%、audit 警告 3、判定 token 756,129、判定耗时 1413s。

**资产修复（eval-v2 实测暴露）**：
1. `hypium_lib.py`：+`find_component`（find 代理——生成脚本的天然需求，库 API 面缺口）；+`wake_device`（设备锁屏下 aa start 全灭 Error 10106102，Mac caffeinate 管不到设备；start_app 已前置唤醒）
2. `report_builder.py`：device 字段 str/dict 双形态崩溃（v2.2.1 只归一了 page——同类问题应一次扫全）
3. `ux_judge_prompts.json` + `agent_ux_health.md`：**UX-H-03 背景图豁免**——全屏主题背景图（bounds 全屏、z 序下层、无交互）不计入「图片高度 ≤50% 屏高」，仅宽高比失真计问题（实测天气 app 背景 1919px 被误报 fail）

**流程规范回灌（stage3-test-exec.md 新增「eval-v2 实战经验」节，10 条）**：设备侧 power-shell setmode 602 常亮；装后即验 ability（镜像顶包机械前置）；设备真实形态探测（模拟器可天生横屏且 API 旋转被传感器覆盖）；症状暴露强度与形态宽度正相关（形态覆盖广度直接影响召回）；构建链 SDK 版本不匹配时 BY.text 降级 + 锚点树中预校验（「今天」类自定义渲染文本不在无障碍树）；try_rotate 参数必须为枚举名（ROTATION_90 等）；首启拦截链模板（隐私页「同意」→权限弹窗「不允许」→锚点轮询）；复合命令 tee|tail 吞退出码。

## v2.2.4（2026-09-18）

### 变更：启动/收尾温和化——force-stop 在模拟器上导致无障碍焦点脱钩

**动机**：run-20260918-093000 补救执行（ADAPT-AVOID-001-TAB 重捕）暴露设备级病灶：`HypiumCaseRunner.start_app` 每次前置 `aa force-stop`，而模拟器上 force-stop 的窗口注销路径会留下**损坏的窗口栈**——此后 `aa start` 应用视觉渲染正常（截图是首页），但无障碍树焦点滞留 launcher 或已关闭的系统窗口（privacycenter 权限详情页僵尸树反复出现），`find_component`/`dumpLayout` 全空。HOME/BACK 补偿、重启 uitest daemon、force-stop 残留窗进程、电源键循环、甚至重启模拟器宿主均不能稳定恢复；**唯一可靠路径是应用自然退出（BACK 导航到桌面）后的 aa start**。排查中还确认两点：① 重装后首启权限弹窗的「允许」按钮点击会穿透打开权限详情页（僵尸树源头），权限档位应设「不允许」——被测应用定位缺失不影响 UI 用例（城市默认北京）；② 冷启动镜像可能带回旧版应用（内容级翻转），复位必须 uninstall + install 而非只看包名健康检查（v2.2.x 三连坑重演）。

**变更**（assets/hypium/hypium_lib.py）：
1. `start_app` 温和拉起：去掉 force-stop 前置，改为幂等 `aa start`（已运行则切前台，已退出则真冷启动——VM 内存态每轮重置的语义由「收尾自然退出」保真，见 2）。「上轮残留中间态污染导航」的原有担忧改由**锚点驱动回首页**兜底：锚点不在时应用内 BACK 逐级退出（限 4 次防退穿），锚点出现即停；退到桌面则下一次 aa start 恰好走「桌面冷启动」干净路径
2. `close` 温和收尾：应用内 BACK×5 退到桌面（自然退出）替代 force-stop——进程自然消亡，窗口栈干净，下用例 aa start 即真冷启动
3. BMS 瞬态错误重试保留（`_aa_start` 抽出）

**验证**：ADAPT-AVOID-001-TAB 修改前 3 连挂（force-stop+start 后 areaPicker/tab_mine 轮询全空，跨模拟器宿主重启复现）；修改后一次通过 rc=0，6 张捕获齐全（含 4 输入框键盘逐张），llm_judge 判定 PASS（RESIZE 避让逐项有结论）。

## v2.2.3（2026-09-18）

### 变更：意图覆盖完整性——判据意图 → 场景编排的显式契约 + 机械拦截 + 判定消息上下文强化

**动机**：run-20260918 产物审计暴露「判据要求键盘但脚本没编排」族缺口。ADAPT-AVOID-001-TAB/-PHONE 判据明确要求「调起键盘检查 RESIZE 避让」，但场景模板的关键词触发器只认滚动/旋转，键盘意图在 02-test-cases.json（IR）→ gen_cases.py（codegen）的编译中被**静默丢弃**——脚本只拍 1 张静态图，执行 rc=0，到判定层才以「缺少键盘交互截图无法判定」暴露，整轮执行+判定成本已付出。lint 开发中还实证第三条同族缺口（ADAPT-GLOB-001-PHONE：判据「逐屏滑动无断点误判」无 05_scroll 逐屏捕获，连人工统计都漏了，机械扫描没漏）。本质：**执行 rc=0 只证明脚本走通，不证明判定输入有效；判定输入有效性 = 数据态正确 ∧ 场景编排完备**（前半句即 v2.2.x 已固化的空状态遮蔽问题，后半句是本版补的对称缺口）。

**变更**：
1. **意图—编排映射表显式化**（stage3-test-exec.md「脚本生成」节）：判据意图关键词族 → 必需编排/捕获点的通用契约表（静态/键盘/滚动/弹窗/旋转多形态），ADAPT 与 UX-HEALTH 通用；新增意图类型时表中加一行，生成器与 lint 同步获得能力。ADAPT 场景生成的判据文本源扩展为 test_steps + detectionItems 全量（GLOB-001 教训：判据只写在 detectionItems.prompt 时 test_steps 扫描漏触发）
2. **新增 `assets/hypium/scenario_coverage_lint.py`**（生成后、执行前的机械拦截）：静态比对「判据意图 ↔ 生成脚本 capture() 清单」——键盘/弹窗/动作性滚动短语（「逐屏滑动」等）硬违规 rc=1；泛滚动词软告警（「滑动区域」类静态描述防误报）；「滚动条」样式描述剔除；旋转/多形态不纳入（形态可达性需运行时判断，try_rotate 合法 skip，静态检查会误报）；纯代码断言用例（detectionItems 空）跳过。报告落盘 scenario-coverage-lint-report.json
3. **修复循环新增 3c 行**：判定理由含「缺少XX截图/未展示XX/无法判定」类证据缺失 → 先回查生成器意图映射（是否压根没编排该场景），确属数据/渲染问题才走重捕——防止把编译层缺口误当数据态问题反复重跑
4. **判定消息上下文强化**（llm_judge.py，用户要求"LLM 交互有上下文、单用例支持多图"）：① 截图清单每行附 purpose 语义说明（如「02_keyboard_before — 键盘弹出前基线」），LLM 据此理解每张图在场景中的位置——多图对比判定的前提；② 判定消息带用例上下文（title/页面，page 字段 str/dict 双形态兼容），judgment 可追溯到用例而非孤立图片判定。多图机制本已完备（image_policy=all 默认送全部关联截图）——本 run 单图是执行层没拍到，非判定层限制

**涉及文件**：SKILL.md（资产表 +2 行、llm_judge 描述更新）、references/stage3-test-exec.md（v3.2.0：资产表/流程步骤 2 与 4/意图映射表/修复循环 3c/多模态判定多图与上下文约定/版本注记）、assets/hypium/scenario_coverage_lint.py（新增）、assets/hypium/llm_judge.py（shot_list 带 purpose、case_ctx 入包）

**验证**：对 run-20260918-093000 全量 57 条实跑——3 硬违规（ADAPT-AVOID-001-TAB/-PHONE 缺 keyboard、ADAPT-GLOB-001-PHONE 缺 scroll_action）与人工审计结论精确一致，其余 46 条零误报、FUNC 8 条正确跳过；py_compile 通过；shot_list 拼装冒烟通过。

## v2.2.2（2026-09-18）

### 变更：结构瘦身——移除零引用归档文件，skill 本体与运行产物分离

**清理**（全部经全量引用扫描确认零引用后移除，归档于 workspace/removed-files/ 可恢复）：
- `assets/agent_ux_health-old.md`：历史基线归档（现行基线 agent_ux_health.md）
- `assets/harmonyrun-suite-template.json` / `harmonyrun-ux-health-suite-template.json` / `harmonyrun-suite-v1-archive.json`：harmonyrun 引擎时代 suite 模板（v2.0 已切换 python-hypium，流程文档归档于 references/archives/）
- `assets/test-spec-v1-archive.json` / `test-cases-v1-archive.json`：v1 产物格式归档
- `references/UX-base/*-test-template.json` ×7：harmonyrun per-symptom suite 模板（判定基线变体 agent_*.md 保留——它们是 ux_judge_prompts.json 的上游来源）
- `__pycache__/`、`.DS_Store`：缓存与系统文件

**保留**：`references/domain-checkpoints/SOURCE.md`（域分册主副本同步纪律文档）；运行产物目录（output/ 64M、reports/、result/、tmp_hypium/）本地保留但**不进分发包**——分发包经 staging 干净副本组装（排除运行产物），skill 本体 ~788K。

**自验证**（打包前全过）：Python 语法编译、JSON 合法性、SKILL.md+references 全量引用完整性（相对 skill 根可解析）、llm_judge 判定链路端到端 mock（字符串/内联/缺失/审计/聚合）、report_builder 对存量混合格式 run 的报告生成回归。

## v2.2.1（2026-09-18）

### 修复：report_builder.py v2.2 双格式兼容（首个全量 run 暴露）

**现象**：run-20260918-093000（57 用例全量）生成 04-ux-report.html 时两处崩溃——
① `KeyError: 'total'`：FUNC 类 result.json 为执行格式（`{"id","result","asserts"}`，无判定 summary 字段），v2.2.0 移除 FUNC 用例时 report_builder 的统计/渲染路径未同步兼容存量执行格式；
② `AttributeError: 'str' object has no attribute 'get'`：case.json 的 `page` 字段按 script_template 契约是路由字符串，旧渲染期望 `{name,route}` dict。

**修复**（collect_case 单点归一，下游零改动）：
1. 执行格式 result 折算为等价 summary 形态——每条 assert 转「CODE-ASSERT」检测项行（verdict=pass/fail、reason 标注代码断言不调 LLM），error 用例 success=False；token/latency 留空安全渲染
2. `page` 字段双形态归一为 dict（字符串时取 pageName/routeId）

**教训（通用）**：流水线某层移除一类用例时，下游所有消费方（本例：报告层）对**该类历史格式**的兼容要显式核对——「双格式归一在唯一入口做」比每个消费点各自防御更稳。

## v2.2.0（2026-09-18）

### 变更：判定链路重构——FUNC 移除、执行→判定流式、判定输出契约 v2

**动机**：run-20260918-093000 与 run-20260917-223000 的产物审计暴露三类问题。① **ADAPT 判定静默假通过**：case.json 的 detectionItems 内联 `ADAPT-CP` 不在 prompt 库，llm_judge 直接 skip 且 skip 计入通过率——24 条 ADAPT 用例将显示"全部通过"而实际零判定；UX-HEALTH 的字符串数组形态也不被解析（代码只认 dict），fallback 全集碰巧结果相同，属"两个错误互相抵消"。② **pass 判定不可审计**：实战 judgments 中 UX-H-06 返回"所有截图页面布局正常……"——恰是 prompt 明令禁止的笼统话术，且无机制发现，通过率分子无法人工复核。③ **ADAPT 复合判据不可定位**：一条内联 prompt 塞 7+ 判定意图（限宽/列数/displayCount/双列/滚动条/留白/无重叠），单一 verdict 无法定位失败意图。

**变更**：

1. **FUNC 用例类别移除**（用户决策）：L0 功能冒烟回归由上游功能测试体系承担，本流水线聚焦一多 UX 适配效果与视觉健康——两类用例判定路径统一（捕获 + 多模态 LLM）。涉及 SKILL.md（两类用例表/原则/质量要求/流水线图）、stage1（步骤4 L0 功能测试点删除，4b→4）、stage2（FUNC 分型/前置后置表/title 规范/质量门禁/schema 示例删除）、stage3（FUNC 判定路径删除）
2. **逐用例「执行→判定」流式**（用户决策）：原"全量执行完再批量判定"改为每个用例 CASE_DONE 后立即 `llm_judge --case-dir`，自动刷新 run 级 03-ux-health-report.json（已判定计入、未判定计 pending_judgment）。价值：单用例的 prompt/截图质量问题在第 2、3 个用例就能暴露并修正，不必等全量执行完才发现整批报废。--run-dir 保留为补判/重判入口
3. **调试轮截图覆盖语义**（用户决策）：HypiumCaseRunner 构造时自动清空 screenshots/layout_trees 上一轮文件——首轮成功即定稿，修复循环重跑整轮覆盖历史截图，判定输入与报告画廊只含最终成功轮（旧实现同名覆盖但改名/多拍文件残留）
4. **判定输出契约 v2**：checks 审计链（逐意图/逐区域 verdict + 具体证据，**pass 也必须有**）；输出合规 lint（笼统话术黑名单 + 缺审计链 → judgment 标 audit_warning，不否决，run 级汇总计数）；checks 含 fail 而总体声明非 fail 时自动校正为 fail（只升不降——漏报代价大于多报）
5. **detectionItems 两形态统一解析**：字符串引用 prompt 库 / 对象内联（ADAPT 用例级判据）。**ADAPT 检测意图 = 用例 checkpoints**：02 用例 test_steps 每步 checkpoint 逐条透传为 detectionItems 的 checkpoints 数组（每条单一意图，不拼接压缩）+ expected + note，llm_judge 组包时**确定性渲染为编号意图清单**合并进判定 prompt，LLM 按清单逐意图出 checks（intent/verdict/evidence），总体 = 最差意图——意图边界在转换侧固定，两次判定的 checks 可 diff、可回归；仅带整段 prompt 的旧 case.json 走 LLM 现场拆分兼容路径。引用不存在且未内联判据 → **显式记 fail**（配置缺失），绝不静默 skip
6. **ux_judge_prompts.json v2.0 结构化重写**：每项按【目标】【判定标准】【检查步骤】【跳过条件】【输出要求】统一分节；UX-H-03 字号阈值改表格呈现；判定标准数值与 v1.x 完全一致（同源 agent_ux_health.md v4.0，仅呈现结构化）
7. **result.json 双写兼容**：执行侧先写 hypium 执行结果（{"id","result","asserts"}）时，判定侧覆盖为 summary 前保留进 exec_result 字段，审计链不断；run 级聚合跳过未判定（执行格式）用例

8. **reference 路径基准统一 + 引用完整性修复**：全量审计发现 references 内部互引用 `../checkpoint-rules.md` 等 16 处相对路径从 references/ 目录出发解析到 skill 根（文件实际在 references/ 内，**全部失效**）。统一规则：**skill 内文件路径一律相对 skill 根目录**（skill 触发时的 base directory 是唯一可靠锚点），SKILL.md 加载逻辑节显式声明该基准；裸名引用（`ux-detection-items.json`、`checkpoint_source_lint.py`、`agent_ux_health.md` 等）全部升级为全路径。加载表补 `references/UX-base/`（per-item 判定基线变体，改标准时的上游）与 `references/archives/`。同步清除 harmonyrun 时代残留描述（stage2 产物顺序约束的 03-harmonyrun-suite、verification-rules 双 suite 隔离、case-format-guide/checkpoint-rules 的 agent_prompt 语境、「三类用例」计数）。审计脚本验证：SKILL.md + references 全部 skill 文件引用可解析、无过时概念残留。

**涉及文件**：SKILL.md（v2.2.0，frontmatter description 瘦身——v5.3 分形细节移出触发描述）、references/stage1-test-spec-gen.md（工作流 5→4 步）、references/stage2-test-case-gen.md、references/stage3-test-exec.md（v3.1.0，流程 7→6 步）、references/checkpoint-rules.md、references/case-format-guide.md、references/verification-rules.md（路径基准统一 + harmonyrun 残留清除）、assets/hypium/llm_judge.py（normalize_detection_items / render_inline_criteria / audit_judgment / aggregate_checks / collect_run_report / INTENT_LIST_DIRECTIVE）、assets/hypium/ux_judge_prompts.json（v2.0.0）、assets/hypium/hypium_lib.py（构造时清空捕获目录）、assets/hypium/script_template.py（生成约定第 5/6 条）

**验证**：normalize/audit/aggregate 五场景单元验证通过（字符串/内联/缺失/笼统话术/checks 校正）；JSON 合法性检查通过；判定端到端待下次真机 run 验证。

## v2.1.0（2026-09-17）

### 改进：CoolMallArkTS demo 首轮实战经验回灌（通用化提炼）

- **ID 补齐规范新增两条实战约束**（stage3-test-exec.md）：⑥ 条件渲染检查——状态驱动控件的 ID 随分支消失，导航链不得以其为唯一锚点；⑦ ArkTS 尾闭包约束——自定义组件带尾随闭包后不可链 `.id()`，ID 挂内部可链节点或改构造参数形式
- **修复循环新增 3b 数据类失败行**：时间边界类数据字段必须面向消费时刻（未来值）；数据源修复后需清客户端磁盘缓存（`bm clean -d`）再重跑
- **判定收敛**：llm_judge.py 请求显式 `temperature: 0`（消除两次全量判定间边缘案例 flip）
- **可视化报告资产化**：`report_builder.py` + `04-ux-report.html` 固定产物（用例/轮次耗时/判定/token/问题明细/截图画廊），llm_judge.py 逐项记录 latency_ms 与 token 用量、截图降采样最长边 1200
- 同步：SKILL.md 产物契约/流程链/reference 表、stage3-test-exec.md 流程与资产表

**验证基线**：5 用例 demo run——35 项判定 91.4%、317,959 tokens、hypium 执行 3.3 分钟（对比 harmonyrun 预估 15-50 分钟）；3 项 fail 均为 demo 应用真实问题（带 bounds/阈值数值证据）。

## v2.0.0（2026-09-17）

### 变更：阶段 3 执行引擎切换 harmonyrun → python-hypium + 多模态 LLM 判定

**动机**：harmonyrun 由 LLM agent 逐步操作并判定，单用例 3-10 分钟，整个 run 执行时间过长。操作（导航/滑动/键盘/弹窗/旋转）本质是确定性动作，判定（视觉异常识别）才是需要智能的环节——两者分离后各取所长。

**变更**：
- **执行引擎**：python-hypium（pip ≥6.0.7）确定性脚本执行——毫秒级完成导航/滑动/键盘/弹窗/旋转，`agent_ux_health.md` 全局规则 4（滑动坐标公式）/规则 5（滚动停滞判定）已代码化进共享执行库
- **判定引擎**：多模态大模型（qwen3.7-plus，配置复用 HarmonyAgenticTesting config.yaml 的 execute_model 节）——每检测项把「prompt + 截图（可多张）+ 压缩布局树」组包提交，输出结构化 verdict/issues/confidence
- **产物契约**：`output/run-{ts}/cases/{case_id}/` 每用例独立归档目录（hypium_script.py + run*.log + screenshots/ + layout_trees/ + captures.json + judgments/ + result.json）；UX-HEALTH 汇总为 03-ux-health-report.json（不再有 harmonyrun suite 与 trajectories）
- **新增 ID 补齐步骤**：导航链与场景控件优先 `BY.key` 定位；涉及页面缺 `.id()` 的按鸿蒙编码规范补语义 ID（全局唯一、缩写合理、有业务语义，禁止随机数），仅改涉及页面、零行为影响，重建 HAP 安装，diff 摘要归档 id-supplement.md
- **新增 4 轮修复循环**：每用例脚本最多重试 4 轮（locator 未命中→查树补 ID；未加载完→加等待；场景不可达→改 skip），仍失败标记用例级 error 不进分母
- **多形态截图原则**：旋转/折叠场景输出多张截图，LLM 按 prompt 要求多图联合比对（遮挡/键盘前后对比）或逐形态提取+代码交叉比对（截断检测）；直板机单形态截断 skip

**新增资产**（`assets/hypium/`）：
- `hypium_lib.py`：共享执行库（连接/截图+布局树成对捕获归档/滑动/scroll_to_edge 停滞判定/try_rotate 形态可达性检测）
- `llm_judge.py`：多模态判定客户端（config.yaml 解析、prompt+截图+压缩树组包、3 次重试、judgments/ 归档、run 级聚合；逐项记录 latency_ms 与 token 用量，截图降采样最长边 1200 控请求体）
- `ux_judge_prompts.json`：7 项检测判定 prompt 库（UX-H-01 留白 ~ UX-H-07 截断，从 agent_ux_health.md v4.0 基线提炼）
- `script_template.py`：脚本生成骨架
- `report_builder.py`：可视化 HTML 报告生成器（判定后固定执行）——汇总用例定义/执行轮次与各轮耗时/捕获截图/判定明细/问题证据/token 消耗，产出 run 目录 `04-ux-report.html`（自包含单文件，截图相对路径引用）

**判定基线不变**：`assets/agent_ux_health.md`（v4.0）仍是 7 项检测判定标准的唯一事实来源，`ux_judge_prompts.json` 是其发给 LLM 的 prompt 出口（改标准先改基线再同步出口）。ADAPT 用例走同一捕获+LLM 路径（prompt=checkpoint+域判据），FUNC 用例走 hypium 代码断言不调 LLM。

**归档**：旧 harmonyrun 执行流程移至 `references/archives/stage3-harmonyrun-exec-v2.8.0.md`；`stage3-test-exec.md` 重写为 v3.0.0；SKILL.md 同步至 2.0.0（frontmatter/流水线图/三类用例表/产物契约/reference 加载表/版本注记）。

**验证**：CoolMallArkTS demo——5 个页面（goods/detail、auth/login、common/settings、goods/search、market/coupon）ID 补齐 + 用例生成 + hypium 执行 + qwen3.7-plus 判定全链路跑通，35 项判定 91.4% 通过、317,959 tokens（见对应 run 目录、04-ux-report.html 与 execution-result-summary.md）。

## v5.4（2026-09-14）

### 变更：遮挡"顶部是否入侵状态栏"改为仅视觉判定，不再依赖 origBounds

**变更**：原遮挡规范中"元素 origBounds 上边缘 < 107px 且主 bounds 上边缘 ≥ 107px → 直接判定顶部遮挡、无需视觉确认"的硬判规则废除。"顶部是否入侵状态栏"改为**仅依据截图视觉分析判定**（元素背景/边框/圆角在视觉上是否延伸进入状态栏区域、是否与状态栏图标重叠），不得以 DOM 中的 `origBounds`（含 <107px 经验判据）作为该判定依据；截图不清晰时重新截图复核，不以 origBounds 替代视觉判定。

**涉及文件**：
- `references/UX-base/agent_zhedang.md`：全局规则2 删除 origBounds<107px 例外、改为仅视觉判定；步骤A-顶部"强制判定规则"改为"仅视觉判定"；顶部遮挡检测"截图不清晰时参考 origBounds 辅助"改为"重新截图确认、不得以 origBounds 替代"；"同步检查DOM辅助"改为"顶部入侵复核"（重新截图视觉复核）
- `references/UX-base/agent_Popup.md`：全局规则2 同步删除 origBounds<107px 例外
- `assets/agent_ux_health.md`：全局规则2、步骤A-顶部、顶部遮挡检测的 origBounds 辅助条款同步更新；标准隔离声明的内联方法描述移除"origBounds<107px"
- `assets/agent_verification.md`：视觉异常判定节 `<ui_tree>` 使用限制的"例外"条款改为仅视觉判定
- `references/verification-rules.md`：第二层 bounds 使用限制"例外"条款改为仅视觉判定；第四层阈值差异表"origBounds<107px 硬判"同步更新

**不改的部分**：
- 弹窗内部控件 origBounds 超出弹窗可见区域判定（裁切判定，非状态栏入侵判定）
- 弹窗滑动触发条件"origBounds 超出可见区域"
- 历史归档 `assets/agent_ux_health-old.md`

**影响**：遮挡顶部判定完全依赖截图视觉分析，顶部遮挡判定质量取决于截图清晰度（视觉分析前置检查已强制确认截图真实像素）。

## v5.3（2026-09-08）

### 修复：UX-HEALTH 用例分形逻辑与 ADAPT 不一致

**问题**：v5.0 UX-HEALTH 用例分形规则描述为"按声明的设备类型数生成"，但实际执行时依赖在线设备探测结果——无在线设备的类型不生成用例。而 ADAPT 用例是按 issue 的 targetForms 声明生成，不管有没有在线设备都生成（执行时 skip）。两者不一致，导致 targetForms 声明了 phone/foldable/tablet 但只链接平板时，UX-HEALTH 只生成 tablet 用例，phone 和 foldable 的用例缺失。

**修复**：
- `stage2-test-case-gen.md`：UX-HEALTH 分形规则从"按声明的设备类型数"改为"按 issue 的 targetForms 声明生成（同 ADAPT），不依赖在线设备探测结果，无在线设备的类型生成用例后在阶段3执行时 skip"
- `stage1-test-spec-gen.md`：步骤4b 从"v5.0 按设备类型分形"改为"v5.3 按 targetForms 声明分形（同 ADAPT）"；自检清单同步
- `case-format-guide.md`：UX-HEALTH 分形说明从"v5.0 按设备类型分形"改为"v5.3 按 targetForms 声明分形（同 ADAPT）"；隔离声明同步
- `verification-rules.md`：第四层标题和描述从"v5.0 按设备类型分形"改为"v5.3 按 targetForms 声明分形"
- `stage3-test-exec.md`：UX-HEALTH 执行路由说明补充"按 issue 的 targetForms 声明生成（v5.3 变更，同 ADAPT，不依赖在线设备探测结果）"
- `SKILL.md`：description、三类用例表、阶段说明、质量要求、agent_prompt机制说明全部同步

**影响**：UX-HEALTH 用例的设备类型生成逻辑与 ADAPT 完全一致——按 targetForms 声明生成，不管有没有在线设备。无在线设备的类型生成用例后在阶段3执行时 skip（不进通过率分母）。

## v5.2（2026-09-08）

### 强化：ADAPT checkpoint 来源强制 xlsx 命中优先

**问题**：v2.7 已定义两级来源（xlsx 第一来源 + verificationPlan.check 第二来源），但优先级不够高——描述为"v3.0 命中逻辑"（版本说明），不是强制规则。执行时可能跳过 xlsx 遍历直接使用 verificationPlan.check，导致 checkpoint 缺少 xlsx 标准化数值（如 span/offset/TH 编号）。

**修复**：
- `stage1-test-spec-gen.md`：check 字段描述从"v3.0 命中逻辑"提升为**【强制规则】**，明确遍历流程（逐条遍历不可跳过）、命中后取 xlsx 判定标准（强制不可改写）、未命中必须记录遍历过的检测项 ID 列表和未命中原因
- `stage1-test-spec-gen.md`：verificationPoints 的 A/B 二选一强化为**强制门禁**，新增禁止态说明（uxItemIds 为空且未标 compliance=unknown）
- `stage1-test-spec-gen.md`：自检清单新增"xlsx 命中遍历完整"条目
- `stage2-test-case-gen.md`：自检清单新增"ADAPT checkpoint 来源门禁"条目——uxItemIds 为空且未标 compliance=unknown → 阻断生成，回退阶段1补做 xlsx 命中
- `checkpoint-rules.md`：命中逻辑从"v2.7 修订"强化为"v2.7 修订，v5.2 强制化"，新增遍历强制要求和禁止态说明
- `SKILL.md`：质量要求新增"ADAPT checkpoint 来源强制"条目

## v5.1（2026-09-08）

### 修复：阶段3执行命令使用不支持的 -r 参数 + 报告路径描述错误

**问题**：stage3-test-exec.md 中执行命令使用了 `-r`（`--report-file`）参数，但 harmonyrun v0.4.11 不支持该参数，报错 `No such option '-r'` 导致用例无法执行。同时产物契约表中执行结果路径写的是 `reports/` 目录，实际 harmonyrun 将结果写入 `trajectories/{suite_id}/test_{timestamp}_{uuid}/` 目录。

**修复**：
- 删除所有执行命令中的 `-r` 参数
- 删除参数表中的 `-r/--report-file` 和 `--format` 说明
- 新增注意说明：harmonyrun v0.4.11 不支持 `-r` 和 `--format`，结果自动写入 trajectory 目录
- 执行结果路径从 `reports/` 改为 `trajectories/{suite_id}/test_{timestamp}_{uuid}/report.json`
- report.json 结构描述更新为实际输出格式（含 schema_version/timing/results 等真实字段）
- 新增 meta.json case_trajectories 映射说明（用于从 results 反查 case_id）
- 验证结论模板路径从 `reports/verification-summary.md` 改为 `execution-result-summary.md`
- SKILL.md 产物契约表执行结果路径同步更新

### 修复：阶段3转换缺少 app_card.md 生成步骤

**问题**：阶段3从 02-test-cases.json 转换为 03-harmonyrun-suite.json 时，suite JSON 中引用了 `file:./app_card.md` 和 `file:./agent_verification.md`，但没有同步生成/拷贝这些文件到 run 目录下。harmonyrun 执行时报错 `file not found for 'file:./app_card.md'`，导致用例无法执行。

**根因**：`stage3-test-exec.md` 的转换流程只说了"suite 级 agent_prompt/app_card"，没有明确说明 app_card.md 需要从工程信息生成、agent 文件需要从 assets 拷贝到 run 目录。

**修复**：
- `stage3-test-exec.md` 新增「文件准备（转换时必须完成，否则执行报错）」节：明确 app_card.md 从 route-map.json + decisions.json 按工程信息生成（含生成模板和导航路径压缩规则），agent_verification.md/agent_ux_health.md 从 assets 拷贝。转换完成后强制校验三个文件存在
- `SKILL.md` 阶段3概述补充文件准备步骤说明
- `app_card.md` 从"可选"升级为"强烈推荐"（无 app_card 会显著增加 agent 导航失败率）

## v5.0（2026-09-07）

### UX-HEALTH 按设备类型分形生成用例

**问题**：v4.0 为 1 页 1 条通用用例不声明 requires，每台设备各跑一遍，agent 运行时动态选阈值和检测流程。无法在生成时预填设备形态约束和字号阈值，直板机也跑遮挡和截断（遮挡可跑但截断无跨态比对基准）。

**改动**：
- **按设备类型分形**：1 页 → N 条设备专用用例（phone 1条4步、tablet 2条6步、foldable 3条6步），每条声明 requires 门禁，链接什么设备执行什么设备的用例
- **直板机不生成遮挡和截断 action**：phone 用例仅 4 步（导航+静态+键盘+弹窗），stepsOverride=40
- **导航 action 约束设备形态**：进入页面前先确保设备形态（旋转/折叠/展开），先读 `<device_state>` 判断当前形态，已是目标态则跳过切换
- **字号阈值 X 按设备类型预填**：phone/foldphone-折叠态=50px，tablet/foldphone-展开态=75px，生成时替换为具体数值
- **静态检测 action 修正**：action = "查看页面标题、功能卡片、图片文字，检查所有字体大小和所有图片高度；在页面不同位置上下滑动；查看页面左右两侧"；checkpoint 含留白+滑动区域+大图大字三项合并判定
- **id 加设备后缀**：`-PHONE` / `-TAB-LAND` / `-TAB-PORT` / `-FOLD-CLOSE` / `-FOLD-LAND` / `-FOLD-PORT`
- **requires 声明**：phone `requires.phone=true`、tablet `requires.models=[...]`、foldable `requires.foldable=true`（同 ADAPT，v5.0 变更）

**影响文件**：
- `references/stage2-test-case-gen.md`（UX-HEALTH 分型：按设备类型生成不同步数用例）
- `references/case-format-guide.md`（模板表拆为3种设备类型，静态检测 action/checkpoint 修正，导航 action 形态约束模板）
- `references/stage1-test-spec-gen.md`（步骤4b：分形展开说明）
- `references/stage3-test-exec.md`（UX-HEALTH 改为按 requires 门禁路由）
- `references/verification-rules.md`（第四层：按设备类型差异化编排）
- `assets/harmonyrun-ux-health-suite-template.json`（改为按设备类型分形示例）
- `assets/test-spec-template.json`（UX-HEALTH 测试点分形说明）
- `assets/test-cases-template.json`（UX-HEALTH 用例改为按设备类型分形示例）
- `SKILL.md`（三类用例表/阶段说明/质量要求更新）

## v4.0（2026-09-07）

### UX-HEALTH 检测标准升级：7条工程化 + 双阈值 + 截断检测

**问题**：v3.0/v3.1 的 UX-HEALTH 用例仅 6 条检测，字号阈值为单一 50px 不分形态，且不启用工程化方法（与 agent_verification.md §3 标准隔离时丢失了滑动坐标公式、四指标交叉验证等能力），缺少截断检测。

**改动**：
- **检测项 6→7 条**：新增第 7 条"页面截断检测"（折叠屏三态比对、平板二态比对，直板机单形态跳过不算失败）
- **字号阈值升级**：从单一 50px 升级为双阈值——直板机/外屏 50px、平板/内屏 75px（与 agent_verification.md §3 双阈值对齐但独立维护）
- **内联工程化方法**：agent_ux_health.md 内联全局通用强制规则（滑动坐标公式+6设备y坐标上限、兜底规则、停滞判定、origBounds<107px 顶部遮挡硬判、四指标交叉验证、弹窗6步等），不再依赖 agent_verification.md §3
- **标准隔离保留**：两套标准各自自包含、各自演进、互不同步。UX-HEALTH 不启用 agent_verification.md §3 的任何判据
- **步数上限 64→80**：覆盖截断跨态比对额外步数（遮挡逐行 50 步 + 截断 20 步 + 导航 + 静态 + 交互）
- **编排规则 v4.0**：7 条全量执行，轻→重排序（静态→键盘→弹窗→遮挡→截断），截断放最后
- **test_steps 5步→6步**：新增截断检测 action

**影响文件**：
- `assets/agent_ux_health.md`（v4.0 全量重写，内联 7 项工程化检测标准 + 全局通用规则 + 编排规则）
- `assets/harmonyrun-ux-health-suite-template.json`（6→7条，v3.1→v4.0，steps 64→80，加截断action，双阈值）
- `assets/test-spec-template.json`（detectionItems 6→7项加截断，standardIsolation 更新）
- `assets/test-cases-template.json`（6→7条，加截断action，双阈值，expected_result 更新）
- `references/verification-rules.md`（第四层 6→7条，阈值差异表更新）
- `references/stage1-test-spec-gen.md`（步骤4b 6项→7项，v3.0→v4.0，步数64→80）
- `references/stage2-test-case-gen.md`（UX-HEALTH用例 5步→6步，6条→7条，stepsOverride 64→80，v3.1→v4.0）
- `references/stage3-test-exec.md`（6条→7条，steps 64→80，agent.md原文→v4.0）
- `references/case-format-guide.md`（5步→6步加截断，6条→7条，双阈值，v3.1→v4.0）
- `SKILL.md`（description/三类用例表/阶段说明/质量要求/reference加载表 全部 6→7、v3.0→v4.0）

## v2.5.5（2026-09-07）

### ADAPT 模板：形态切换+验证合并为 1 步 + title 断点范围

**问题**：v3.1 模板化后形态切换和验证分两步，同一断点下步骤冗余；多断点用例 title 只写了一个断点。

**改动**：
- 同一断点下形态切换 action + 验证 action 合并为 1 步（action 写"形态切换操作，检查XX布局"，checkpoint 写断点+布局判据）
- 典型步数从 3-5 步降到 2-3 步（1 导航 + 1-2 形态切换+验证合并）
- title 格式改为 `{设备类型}{断点范围}下{页面名}验证{验证意图}`，断点范围=验证涉及的断点（单断点写"lg 断点"，多断点写"sm→md"/"sm→lg"），验证意图=核心适配意图不写具体数值

**涉及文件**：
- `references/stage2-test-case-gen.md`：test_steps 结构更新 + title 格式更新
- `references/case-format-guide.md`：ADAPT 步骤结构更新
- `assets/harmonyrun-suite-template.json`：模板用例更新

## v2.5.4（2026-09-07）

### ADAPT 用例模板化（v3.1）

**问题**：v3.0 ADAPT 用例导航按 route-map 逐 step 展开（多步），验证 action 含冗长检测方法描述（"查看页面 UI 结构判定滑动：区分水平/垂直滚动组件..."），title 不含设备类型/断点信息。

**改动**：
- **导航压缩为 1 步**：route-map steps 压缩为 1 个 action（逗号串联），checkpoint 固定写"{页面名}进入成功"（同 UX-HEALTH v3.1）
- **验证 action 精简**：从冗长检测方法描述精简为"检查XX布局"（如"检查导航栏位置与布局"），检测方法由 agent_verification.md（agent_prompt）承担
- **title 含设备类型+断点+页面名**：格式 `{设备类型}{方向} {断点}下{页面名}验证{验证内容}`（如"平板横屏 lg 断点下积分明细页验证内容区居中限宽 span 8 offset 2"）
- **典型步数 3-5 步**：1 导航 + 1-2 形态切换 + 1-2 验证

**涉及文件**：
- `references/stage2-test-case-gen.md`：ADAPT 用例生成规则改为 v3.1 模板化 + title 格式规则 + 质量门禁更新
- `references/case-format-guide.md`：ADAPT 用例步骤结构更新
- `assets/harmonyrun-suite-template.json`：模板更新为 v3.1 格式

**不改的部分**：
- expected_result 生成规则不变（两级来源：xlsx 判定标准 + verificationPlan.check）
- requires 门禁机制不变
- 视觉异常类 checkpoint 内嵌规则不变

## v2.5.3（2026-09-07）

### UX-HEALTH 用例模板化（v3.1）

**问题**：v3.0 合并形态下 UX-HEALTH 用例导航步骤按 route-map 逐 step 展开（多步），action 含冗长检测方法描述，title 用组件名（MainEntry）。实际执行 3/7 agent 卡住，精简后通过的用例验证了精简方向。

**改动**：
- **导航压缩为 1 步**：route-map steps 压缩为 1 个 action（逗号串联："启动应用，进入首页，点击「XX」，点击「XX」"），checkpoint 固定写"{页面名}进入成功"
- **4 个检测 action 固定文本**：所有页面通用，action 精简为操作指令（检测方法由 agent_ux_health.md agent_prompt 承担，不在 action 重复）
- **title/expected_result 用页面名**：从 route-map 最后一步 expectPage 或 app_card.md 取用户可见名（如"首页"/"查快递页"），不用组件名（MainEntry/HomePage）
- **MainEntry+HomePage 合并**：同一屏幕（Tab 容器+首页 Tab 内容），合并为 1 条"首页"用例
- **固定 5 步**：1 导航 + 4 检测，所有页面步数一致

**涉及文件**：
- `references/stage2-test-case-gen.md`：UX-HEALTH 用例生成规则改为 v3.1 模板化 + 质量门禁更新
- `references/case-format-guide.md`：UX-HEALTH 步骤结构 + 模板表更新（5 步固定模板）
- `assets/harmonyrun-ux-health-suite-template.json`：模板更新为 v3.1 格式

**不改的部分**：
- agent_ux_health.md 不变（检测方法学仍由 agent_prompt 注入）
- steps=64 不变（遮挡逐行扫描仍需足够步数）
- 标准隔离机制不变

## v2.5.2（2026-09-07）

### preconditions/postconditions 设为 null（跳过前置/后置阶段）

**问题**：v2.5 执行 CaseExpressTemplate 工程时，3 条 tablet 用例因 preconditions 写"竖屏 sm 断点（<600vp）"导致前置条件失败（平板物理上无法到达 sm），应 skip 却被 fail。根因：preconditions 文本由生成器写，容易写错设备默认态。

**改动**：
- 所有用例的 `preconditions` 和 `postconditions` 字段设为 `null`
- harmonyrun 的 `_has_phase_instructions` 对 null 返回 False，跳过 preconditions/postconditions 阶段，直接进入 test execution
- 起始态处理移入 test_steps 首步（按 form 从设备默认态表推导：phone→竖屏 sm、foldable→折叠态 sm、tablet→竖屏 md）
- 执行流程从 5 阶段简化为 3 阶段：`setup(kill+start) → test_steps+expected_result → teardown(kill)`

**涉及文件**：
- `assets/harmonyrun-suite-template.json`：所有用例 preconditions/postconditions 改为 null
- `assets/harmonyrun-ux-health-suite-template.json`：同上
- `references/stage2-test-case-gen.md`：ADAPT/FUNC/UX-HEALTH 三类用例字段说明更新 + 新增"起始态处理"规则 + 质量门禁清单加 null 检查项
- `references/case-format-guide.md`：ADAPT 用例 steps 结构更新（加起始态处理首步）
- `references/stage3-test-exec.md`：执行器说明更新 + 字段映射表更新 + 执行阶段从 5 简化为 3

**不改的部分**：
- test_steps 结构不变（首步起始态处理逻辑已有，只是从 preconditions 移入 test_steps 首步）
- harmonyrun schema 不变（preconditions/postconditions 本就支持 null）
- requires 门禁机制不变

## v2.5.1（2026-09-04）

### 模板文件名与 $schema URL 清理

**问题**：v2.5 将执行器切回 harmonyrun 时，文档已更新但模板文件名和 `$schema` URL 仍保留 droidrun 命名（当时标注"文件名不变，文档引用更新"）。

**改动**：
- `assets/droidrun-suite-template.json` → `assets/harmonyrun-suite-template.json`（文件重命名）
- `assets/droidrun-ux-health-suite-template.json` → `assets/harmonyrun-ux-health-suite-template.json`（文件重命名）
- 两个模板的 `$schema` URL 路径 `.../droidrun/test_suite.schema.json` → `.../harmonyrun/test_suite.schema.json`

**不改的部分**：
- 模板内部结构不变（v2.5 已确认结构与 harmonyrun schema 吻合）
- 文档不变（SKILL.md / references/*.md 已使用 glob `assets/*-template.json` 引用，无具体文件名依赖）
- v1 归档 `harmonyrun-suite-v1-archive.json` 不变（历史归档）

## v2.5（2026-09-04）

### 执行器切回 harmonyrun

**问题**：v2.1 将执行器从 harmonyrun 迁移到 droidrun，用户要求切回 harmonyrun，保留当前执行逻辑不变。

**改动**：
- 执行器从 droidrun v0.5.29 切回 **harmonyrun v0.4.11**
- 产物文件 `03-droidrun-suite.json` → `03-harmonyrun-suite.json`（含 ux-health 变体）
- CLI 命令 `droidrun test/connect/devices` → `harmonyrun test/connect/devices`
- config 路径 `~/.config/droidrun/` → `~/.config/harmonyrun/`
- 遥测变量 `DROIDRUN_TELEMETRY_ENABLED=false` → `DO_NOT_TRACK=1`
- 模板引用 `droidrun-suite-template.json` → `harmonyrun-suite-template.json`（文件名不变，文档引用更新）

**不改的部分**：
- suite JSON schema 不变（harmonyrun 能直接解析 droidrun 格式：`$schema`、`agent_prompt`、`app_card`、无 `requires`）
- 双 suite 隔离机制不变（ADAPT/FUNC + UX-HEALTH 独立 suite + agent_prompt 注入）
- 按设备分别单发执行模型不变（harmonyrun CLI 参数与 droidrun 一致）
- 字段映射规则不变（02→03 转换逻辑相同）
- 阶段 1-2 生成逻辑不变

**涉及文件**：
- `SKILL.md`：14 处 droidrun → harmonyrun
- `references/stage3-test-exec.md`：全文 droidrun → harmonyrun + 产物名 + config 路径 + 遥测变量
- `references/stage2-test-case-gen.md`：6 处 droidrun → harmonyrun

## v2.4（2026-09-02）

### expected_result 判据来源防护加固（建议 1+2+3）

**问题**：v2.3 的 ③ 检查只比对 verificationPlan.check，阈值 0.6 对"改写式复制"漏检（v1 归档 4/5 expected_result 抄自 verificationIntent，③ 只拦住 1 条）；且 expected_result 无显式源头纪律，LLM 可自由抄 decisions.json 任意字段。

**建议 1：补 expected_result 源头纪律（文档层）**
- `references/checkpoint-rules.md`：禁止来源节显式声明 expected_result 同等适用；禁止来源新增 rootCause；→ v2.4.0
- `references/stage2-test-case-gen.md`：ADAPT 用例生成规则新增 expected_result 生成规则（必须从域分册+verificationPoints 提炼，扩展而非抄写，与 check 相似度 <0.5；禁止直接取 verificationPlan.check/proposal/rootCause/afterParams/changeSummary）；→ v2.2.0

**建议 2：③ 扩展比对源 + expected_result 专属阈值/硬违规**
- `assets/checkpoint_source_lint.py` v1.1：
  - 2a. ③ 比对源扩展：新增 chainSource.rootCause（已在 spec 中，零额外读取）
  - 2b. expected_result ③ 阈值从 0.6 降到 **0.5**（一行摘要更易逐字复制，更严合理）
  - 2c. expected_result ③ 改为**始终硬违规**（不再因 ② 通过而降软——最终判据自证，有数值也不行）
  - ③ 改为逐字段比对（checkpoint 阈值 0.6 软/硬，expected_result 阈值 0.5 始终硬）
  - 实测：v1 归档 5/5 ADAPT 全 compliance=unknown（SIZE-001 0.58/002 0.79/004 0.56 新增硬拦截）；properly translated expected_result（加 span8/12+600vp）相似度 ~0.13 不误报

**建议 3：读 decisions.json 全量比对源**
- `assets/checkpoint_source_lint.py` v1.1：
  - 新增 `--project-root` 参数，通过 `spec.source.decisions` 路径读 decisions.json
  - proposal / afterParams / changeSummary 加入 ③ 比对源（此前仅在 LLM 上下文中，lint 无法查）
  - 向后兼容：--project-root 未提供或 decisions.json 不存在时，回退到仅 spec 比对源
  - 报告新增 `decisionsAvailable` 字段，stdout 显示加载状态

**其他文档同步**
- `references/stage3-test-exec.md`：lint 节更新 ③ 逐字段/expected_result 硬违规/decisions.json 说明 + 命令加 --project-root 示例；→ v2.2.0
- `SKILL.md`：reference 加载表更新脚本描述 + 质量要求更新；→ v1.2.0

## v2.3（2026-09-02）

### checkpoint 判据来源机械拦截（4 层：源头纪律 + 质量门禁 + 脚本拦截 + 降级兜底）

**问题**：判据来源纪律（checkpoint-rules.md:99-114）只写在文档里，LLM 生成时仍偷懒抄 `verificationPlan.check` + 用笼统话术（比例协调/宽度合理），无人拦。把"规定"变成"强制拦截"。

**第 1 层：源头生成纪律强化**
- `references/checkpoint-rules.md`：扩展禁止话术清单（新增比例协调/宽度合理/内容密度合理/布局协调/视觉协调/不变形）；新增「域分册数值硬约束」节（ADAPT checkpoint 必须含域分册数值或标 compliance=unknown，二选一）；compliance=unknown 降级从可选改强制
- `references/stage1-test-spec-gen.md`：步骤 3 verificationPoints 生成加域分册数值硬约束（A 含数值 / B 标 unknown 二选一）；步骤 5 自检加 compliance 项

**第 2 层：阶段 2 质量门禁强化**
- `references/stage2-test-case-gen.md`：质量门禁清单新增「判据可观测性」门禁（ADAPT checkpoint 必须含 ≥1 数值模式）+「反自证」门禁（与 verificationPlan.check 相似度 <0.6）；扩展禁止话术引用；写盘后 lint 兜底声明

**第 3 层：机械脚本拦截（确定性，最可靠）**
- 新增 `assets/checkpoint_source_lint.py`：阶段 2 写盘后、阶段 3 前运行，机械扫描 02-test-cases.json 的 ADAPT 用例
  - ① 笼统话术：正则匹配禁止话术清单 → 硬违规
  - ② 缺官方数值：检查数值模式（列数/span/offset/vp/TH/%）→ 无则硬违规
  - ③ 疑似复制：逐字段与 spec verificationPlan.check 词级 Jaccard 相似度 → >0.6 报告，② 同时失败时升硬
  - ④ 域数值脱节：checkpoint 数值与域分册 token 比对 → 软告警（因 ruleId 无数值映射，此检查有局限）
  - 输出 `checkpoint-lint-report.json`，违规用例标 compliance=unknown
- 已用 v1 归档产物测试：好样本（含 span8/12 offset2、3列）不误报；构造违规样本（比例协调话术/纯复制 check）全部拦住

**第 4 层：compliance 诚实降级（兜底）**
- `references/stage3-test-exec.md`：执行前检查集成 lint（运行脚本 → 读报告 → 按 compliance 分流）；compliance=unknown 的用例降级为功能冒烟（不进适配通过率分母，单独统计判据合规率）；验证结论模板加判据合规率行 + 判据不合规用例清单；判定规则加「判据不合规」态

**其他**
- `SKILL.md`：reference 加载表加 checkpoint_source_lint.py；质量要求加判据来源合规项 + 扩展禁止话术
- 不中断流水线：违规用例被识别 + 降级 + 报告，人工决定补判据还是接受降级

## v2.2（2026-09-02）

### 新增第三类用例：UX 健康检查（UX-HEALTH-*，标准隔离）
- 新增 `assets/agent_ux_health.md`：誊 agent.md 6 条 UX 检测原文 + 标准隔离声明 + 编排规则（6 条顺序/全量跑/不适用跳过/综合判定），作为 UX-HEALTH suite 的 agent_prompt
- 新增 `assets/droidrun-ux-health-suite-template.json`：UX-HEALTH 独立 suite 模板（agent_prompt=agent_ux_health.md，steps=40）
- **标准物理隔离**：UX-HEALTH 用例独立 droidrun suite（`03-droidrun-ux-health-suite.json`），agent_prompt=agent_ux_health.md（agent.md 原文），与 ADAPT/FUNC suite（agent_prompt=agent_verification.md）隔离；agent 不启用 §3 工程化判据
- `references/verification-rules.md`：新增第四层「页面级 UX 健康检查编排」+ 标准隔离机制 + 阈值差异表
- `references/stage1-test-spec-gen.md`：新增步骤 4b（UX-HEALTH 测试点生成，按页面去重，标准隔离）+ 自检项
- `references/stage2-test-case-gen.md`：两类→三类用例分型，新增 UX-HEALTH 分型规则（字段/结构/标准隔离）
- `references/case-format-guide.md`：三类用例步骤结构，新增 UX-HEALTH 用例节（不复用 §3 内嵌模板）
- `references/stage3-test-exec.md`：合并顺序改双 suite + UX-HEALTH suite 独立执行 + 结果合并
- `assets/test-spec-template.json` + `test-cases-template.json`：加 UX-HEALTH 测试点/用例示例
- `SKILL.md`：两类→三类用例（概述/原则/阶段/产物契约/reference 加载/质量要求）

## v2.1（2026-09-02）

### 执行器迁移
- 执行器从 harmonyrun 改为 droidrun v0.5.29
- 产物文件 `03-harmonyrun-suite.json` 重命名为 `03-droidrun-suite.json`
- `assets/harmonyrun-suite-template.json` 重命名为 `assets/droidrun-suite-template.json`
- 删除套件 JSON 中的 requires 字段（droidrun schema `additionalProperties:false` 不支持）
- requires 门禁改为按设备分别单发（`droidrun test <suite> -d <设备> --case <id>`）
- config 路径从 `~/.config/harmonyrun/` 改为 `~/.config/droidrun/`
- 遥测禁用从 `DO_NOT_TRACK` 改为 `DROIDRUN_TELEMETRY_ENABLED=false`

### 产物路径迁移
- 产物路径从 `.onemulti/test/` 改为 `output/run-{YYYYMMDD-HHMMSS}/`
- 每次运行新建目录，相对于 skill 目录
- 输入路径（`.onemulti/decisions.json` / `.onemulti/output/route-map.json`）保持不变

### 域分册合并源规范
- 合并源规范 `harmony-multi-device-test`（v1.5.0，87 检测项 / 83 阈值）到 6 个域分册
- size-layout.md：补栅格列数 4/8/12 + 导航切换阈值矩阵 + Tab 尺寸 + 图片占比
- fold-form.md：补三折叠四段态 + 小折叠外屏 + 阔折叠专项 + 悬停数值
- orientation.md：补平板横竖屏差异表 + 状态保持 + 方向枚举
- window-form.md：补平行视界 + 分屏映射 + 悬浮窗尺寸 + PC 最小尺寸
- avoid-area.md：补智慧屏安全边距 + 折痕避让表 + 浮层判据
- global-adaptation.md：新增交互触控节 + 视觉呈现节 + 元服务节

### 机制建设
- 新增 `references/domain-checkpoints/SOURCE.md`（主副本声明 + 同步纪律）
- 新增 `CHANGELOG.md`（本文件）
- 补 `checkpoint-rules.md` 判据来源纪律 + 范围外处理
- 6 个域分册补「数值来源」表

## v2.0

- 删开发施工指导，只留测试判定判据
- 对齐执行 agent 能力边界（agent 无 hdc shell，靠 harness 注入信号）
- 折叠态判定靠 harness 注入 foldStatus

## 2.2.128

- issue-driven 实验分支仅支持 Adapt：移除 Health 编排及 Runner 依赖，计划入口拒绝 Health case，兼容索引的 uxHealthTestCases 固定为空。

## 2.2.133

- 只读设备探测按产品名/硬件型号精确映射断点表，直接输出兼容 coverage-devices.json 的 states，不再由 AI 填写能力。
- 按实际 SN 生成运行时控制注册表，保留三折全面板配置；能力声明与切换成功分开。
- 探测输出统一 deviceType 与兼容 form 为 phone/foldable/tablet，三折叠以 foldFamily=trifold 区分，保持分配优先级。
- 支持 --forms 自动分配各断点到在线设备，优先集中覆盖并保持家族优先级，输出进入候选及未覆盖原因；--covered-breakpoints 支持仅分配新增断点。

## 2.2.134

- verificationPlan.form 未指定断点时确定性展开全断点，指定时仅测试指定断点；保留检查点、路由和状态约束，缺能力不静默缩减。
- 新增 verification_plan.py 生成兼容覆盖目标，与设备探测共用形态断点表。
- verificationPlan 缺失/null/空数组时支持 targetForms 回退，保留 Issue 显式断点/状态要求，并记录检查来源；非空错误计划不静默回退。

## 2.2.135

- Health 完成及复核收尾时同步每例生命周期，修复结果已完成但回执仍显示判定中；有效复核可解除相同结果指纹的状态冻结。

## 2.2.136
- Health 提升为独立阶段，批处理脚本自动提交 Adapt/Health 完成边界，保留关闭及平台外独立使用。
