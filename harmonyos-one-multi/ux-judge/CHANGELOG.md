# 变更记录

## 2.2.4（2026-10-27）——subagent 判定改造：config 体系退役，判定模型 = 平台当前模型（emit-jobs + subagent 答题 + ingest-answers）

> 用户裁决 2026-10-27 六点（方案存 `D:\hypium\切换subagent方案.md`）：①config 模式**彻底退役**（删 example/链/占位桩体系，判定路径唯一，非双轨）；②判定引擎**方案甲**——脚本组装（--emit-jobs）+ subagent 答题 + 脚本校验落盘（--ingest-answers），模型调用层替换、其余全留代码；③判定编排（页面组闭环/组内闭环/fail 轻量复核/生命周期自动维护）不变，仅模型调用层换 subagent，subagent 逐 case 串行；④UX-Health 同走 subagent（配套 pipeline v2.2.148 health_batch 两段式）；⑤tokens 填 0 + result 增 `method: "subagent"` 标记（平台 subagent 真实用量不回流，报告不误读）；⑥探针图放 pipeline 仓 `assets/verification/`。背景：三 skill 合入平台集成（D:\harmonyos-one-multi），**平台没有 config 输入口**。

**机器层（assets/hypium/llm_judge.py，1913 → 1573 行，模型调用层整体退役）**：
- **删除**：config 三级解析链（load_model_config/resolve_config_path/_config_problems_text/_config_is_placeholder/validate_config_file）、HTTP 客户端（LLMJudge 类、requests/base64/mimetypes/threading/yaml 依赖、encode_image 系、A4 动态超时）、请求/响应证据链（write_request_evidence/write_response_evidence——API 审计产物由 judgment-jobs.json + subagent-answers.json 承接）、judge_item/judge_case/judge_cases（跨 case ThreadPoolExecutor 并发随之退役——subagent 由宿主 Agent 逐 case 串行编排）、--config/--concurrency/--timeout*/--check-config/--no-refresh 及 --run-dir 批量判定模式
- **新增 --emit-jobs（零模型）**：组包 `judgment-jobs.json`（ux-judge.jobs/v1）——system_prompt + 逐项 prompt 文本（与 API 模式 user_parts[0] **逐字同构**：检测项/判据/vp-px 换算/单位口径/截图清单/用例上下文）、图片相对路径引用清单（role: baseline|screenshot、capture_id、purpose）、压缩布局树文本（UX-H-03 bg_candidate 标记保留）、回答契约（answers/v1 结构 + 总体 verdict=最差者等五规则）；确定性预判（UX-H-04 det-skip/配置缺失 fail/无截图 skip → `prejudged`）、断点续判过滤（合法判定 → `resumable` 不发作业）、E3/A9 环境受阻直接写 blocked result.json（零判定作业）；**零作业项时同步落盘最终 result.json**（语义同 API 模式全续判重跑）
- **新增 --ingest-answers（零模型）**：校验回答（schema_version/case_id 身份一致、作业全覆盖——缺答/多答/重复即拒、verdict 合法、作业晚于 captures——**组包后证据被替换整体作废拒绝落盘**）→ 审计链后处理（aggregate_checks/audit_judgment/audit_capture_references/UX-H-01 屏宽/UX-H-03 豁免审计，与 API 模式逐项同构——**质量闸全部留在脚本，subagent 责任面最薄**）→ judgments/{id}.json + result.json（`method: "subagent"`、tokens 全 0）+ run 布局自动刷新 03；needs_rejudge 项不自动重判，打印 `--items <id> --rejudge` 重发指引
- **A6 适配**：--rejudge = emit 强制全量作业 + 逐项附加补证据重判指令（UX-H-03 豁免类警告自动附四项条件复核）；重判翻转且原判带 audit 警告 → 保原判标 `rejudge_conflict`（单次采样噪声不否决原判定），无 audit 警告的强制重判（标准更新）直接采纳新判；interrupted 占位 fail 不再产生——infra 失败 = 不 ingest（result.json 缺席即待判定）
- **parse_json_answer 移为模块级函数**（逻辑逐字保留，v2.2.59 战伤修复链原样）：ingest 对回答文件的容错兜底（markdown 包裹/杂文场景）
- **--check-input/--refresh-only 保留**；--run-dir 收窄为仅 --refresh-only（判定按 case 逐例）

**配置**：`config.example.yaml` 删除（出厂模板不再随仓分发；本地未跟踪的 `config.yaml` 含真实密钥，随本版本可删）；`tests/valid_config.yaml` fixture 删除

**契约（references/result.schema.json）**：增 optional `method` 字段（string；v2.2.4+ subagent 模式固定 `"subagent"`，缺省 = 历史直调 API 产物）——schema_version 不改版（additive 兼容）

**SKILL.md**：判定模型节重写（subagent 三步编排 + 回答契约 + 零作业/env_block 直接入库路径）、Configuration lookup order 节删除、命令/公共输出契约/重判语义同步；frontmatter description 更新

**回归**：
- `tests/test_minimal_migration.py` 重写（16 项）：emit/ingest 往返（manifest 结构 + result method/tokens 契约）、aggregate_checks 校正、五类拒答（缺答/多答/身份/verdict/schema）、env_block 直写、续判过滤 + --rejudge 破除、**作业过期拒绝**、去闸后 CLI 干净报错；config/API 证据链断言删除
- `tests/test_evidence_and_rejudge.py`：部分重判语义迁移（emit --items + resume=False → ingest 合并；tokens 0 断言替代 API 用量续算）
- `tests/test_explicit_evidence.py`：judge_case 路径改 emit（零模型无 patch）；`tests/test_selected_upstream_fixes.py`：审计链改 _postprocess_answer；`tests/test_background_exemption.py`：bg_candidate 标记改 emit 组包 + 豁免审计改 ingest 侧；`tests/test_result_contract.py`：method optional 断言
- `tests/test_cross_case_concurrency.py` 删除（并发随 HTTP 层退役）；`assets/hypium/test_llm_judge_parse.py` 接口改模块级（7/7 通过）
- **验证**：8 套件全绿（16+8+2+7+14+3+8+11 = 69 条）；jsonschema 补装后 evidence.schema 校验用例（既有环境缺包，非本版引入）一并通过

**配套**：multi-form-test-pipeline v2.2.148（去 config 闸、--mark-judging、health_batch 两段式、多模探针）；本机 `<ux-judge>/config.yaml`（untracked）随退役可删

## 2.2.3（2026-10-27）——config 单一事实源：判定链就近读 skill 根 config.yaml，出厂模板三字段全占位桩（配套 multi-form-test-pipeline v2.2.147）

> 用户裁决 2026-10-27 四点：①集成部署不会中途修改 ux-judge 根 config（无修改入口，续判混判窗口不存在）；②跨机重判跟目标机器的 config 走（想精确复现自会用相同 config）；③三 skill 部署在同一工作目录（pipeline 阶段 1 闸 sibling 直读本仓 config.yaml，无跨仓路径问题）；④出厂模板三字段全占位桩（此前 name/base_url 是示例值 qwen3.7-plus/dashscope——只填 api_key 就能静默拿示例模型判定，占位不彻底）。

**变更**：
- **assets/hypium/llm_judge.py**：判定链第 3 级从 `config.example.yaml` 改为 `config.yaml`（对齐本 SKILL.md 一直记载的 `cp config.example.yaml config.yaml` 流程——此前链读 example 而文档教用户造 config.yaml，代码与文档指向不同文件）；**退役模板级自动复制进 run 根**（v2.2.43 的 run 自包含 config 快照语义退场——新 run 零 config，跨机重判跟环境走）；删除 `_run_root_from_args` 与未用的 `import shutil`；报错指引同步（占位桩会被拦）；前两级不动（显式 `--config` 最高优先；run 根/case 目录级保留做**存量兼容**——旧 run 自带的 config 照旧就近使用，存量不回改）
- **config.example.yaml**：三字段全占位桩（`your_model_name`/`your_base_url`/`your_api_key`——均在占位桩词表内，保证被闸拦）；头注释改 ux-judge 口径（原头注释是 pipeline 复制残留）
- **SKILL.md**：Configuration lookup order 第 6 级改为 skill 根 `config.yaml`（单一事实源 + cp 指引）；Commands 自检示例改为无 `--config`（就近读 skill 根）

**配套**：pipeline v2.2.147 阶段 1 闸改为 sibling 读 `<ux-judge>/config.yaml`（三 skill 同工作目录契约），缺文件/占位桩/无效均建 run 时 rc=3 拦截；pipeline 仓删除自身 config.example.yaml。

**回归**：tests/test_minimal_migration.py 既有断言零改动即覆盖（`test_example_config_placeholder_is_rejected`：三占位桩下 `--check-config --config config.example.yaml` 仍拒——api_key 占位问题行照报；`test_runtime_files_present`：example 文件仍在场）；显式 `--config` 路径测试用例不受链改动影响。

## 2.2.2（2026-10-27）——UX-H-01 v4.18 断点豁免：md/lg/xl 判 skip（配套 multi-form-test-pipeline v2.2.144 生成侧不挂载）

> 用户裁决 2026-10-27：断点档为 md/lg/xl 的用例跳过 UX-H-01 检测——不检测、不在最终报告展示，仅 sm 档保留。权威实施点在调用方生成侧（pipeline v2.2.144：supplementary_health 挂载闸——md/lg/xl 不挂载 UX-H-01，llm_judge 只判挂载项，无判定调用、无结果条目、报告自然无此项）；本仓为规则层兜底——手工复判与存量重放遇到 md/lg/xl 档的 UX-H-01 时判 skip，防误判 fail。判定代码（llm_judge.py）零改动。

**规则层（prompts/UX-H-01.md + assets/agent_ux_health.md 基线同步，v4.18）**：
- 跳过条件新增「断点豁免（v4.18）」：断点档 md/lg/xl → verdict=skip、reason 注记「断点豁免：md/lg/xl 不检测留白」、checks 报断点档与定档依据即可（无需量留白）；断点定档口径不变（px + density → vp，600/840/1440 分界）
- agent_ux_health.md UX-H-01 节同款豁免 bullet（紧跟弹窗页面豁免）+ 文件尾版本链补 v4.18

**配置**：ux_judge_prompts.json version 2.2.1→2.2.2（tests/test_minimal_migration.py、tests/test_unsubstantiated_fail.py 版本钉同步）

**回归**：tests/test_h01_v417.py 新增 prompt/baseline 断点豁免契约断言（断点豁免 / md/lg/xl 不检测留白 / v4.18 三锚点，prompt 与基线双文档同检）；MINE-009 golden 与编造留白审计不动（阈值数学与审计链不受 skip 豁免影响）

**验证**：test_h01_v417 14/14（13 存量 + 1 新增）、test_unsubstantiated_fail 11/11（版本钉）通过；test_minimal_migration 版本断言脚本等价验证（pytest 未装为既有环境事实）；全量 tests/ 回归见验证记录。

## 2.2.1（2026-10-26）——unsubstantiated-fail 不可审计 fail 守卫（AI 复核问题一回灌）

> 实证：run-20261023-182708 HEALTH-38f5d2 UX-H-03——两轮判定（原始 + --rejudge）
> 均为 verdict 字段 fail、checks 5/5 pass、reason 以「Verdict 应为 pass」结尾，
> fail 结论无任何审计链支撑；原守卫面（no-checks / pass 侧 generic-reason /
> H-01 fabricated-geometry / aggregate_checks 只升不降）全部漏过，静默 fail
> 进入复核只能 uncertain 保留。与 fabricated-geometry 同型处置：**标警不否决 +
> 强制 A6 重判一次（旁路零数字规则），不机械改判**——终态由执行侧复核按
> multi-form-test-pipeline failure-review.md 新条款处置（输出矛盾 + 量化达标 →
> false_positive）。

**机器层（llm_judge.py，3 处）**：
- `audit_judgment`：verdict=fail 且 checks 非空且无任何 fail 检查项 → 标 `audit_warning="unsubstantiated-fail"`（全 skip 检查同样无支撑，照标）
- `needs_rejudge` 旁路集合 +unsubstantiated-fail（reason 数字在场也强制重判一次）
- 守卫不触发面：checks 含 fail（有支撑）/ pass / checks 为空（归 no-checks）/ skip

**配置**：ux_judge_prompts.json audit_rule 增 unsubstantiated-fail 子句；version 2.2.0→2.2.1（test_minimal_migration 钉同步）

**回归**：tests/test_unsubstantiated_fail.py——触发（全 pass checks / 全 skip / 案例 1 复刻端到端）+ 不触发（fail 有支撑 / pass / 空 checks / skip）+ 重判旁路与向后兼容 + audit_rule 契约

## 2.2.0（2026-10-26）——UX-H-01 v4.15/v4.17 双维判定 + 编造留白审计（迁移 P1 子集合入）

> 来源：feat/migrate-upstream-v2.2.113（老线 multi-form-test-pipeline v2.2.113 迁移分支）的 P1 子集；
> P2–P4（UX-H-02/H-03/H-06 规则升级、树标记管线、机器注记、judge_audit、judge-fixtures、
> SKILL/README 重写、version 3.0.0）仍留在该分支待议。验证门与 golden 数值见
> evals/golden-cases.md（P1 门 1.1–1.6 本次达成）。

**规则层（prompts/UX-H-01.md 整文件 + agent_ux_health.md §1 基线同步）**：
- UX-H-01 v4.15/v4.17：对称性（左右差 >3% 屏宽且非分屏 fail）+ 断点分档（sm 各≤5% / md 各≤10% / lg·xl 各≤20%，各侧独立非合计）+ 弹窗页面豁免 + 容器 chrome 排除 + 可交互带扣除 + 数值先行数字链（MINE-009 同故障双形态双标准回灌）

**机器层（llm_judge.py，4 处函数级移植）**：
- 新增 `_h01_fabricated_margin`（自老线 v2.2.86，fail 侧编造留白窄口径纯文本自洽检查）
- `audit_judgment` 签名扩展 `item_id/screen_w`（向后兼容默认值）+ fabricated-geometry 检查
- `needs_rejudge` 旁路集合 +fabricated-geometry（数字在场也必须重判一次）
- `judge_item` 调用点：UX-H-01 时取 captures 实测 `device_state.display_width` 传审计（缺失→0 不审计，无从证伪）

**配置**：ux_judge_prompts.json——audit_rule 增 fabricated-geometry 子句；version 2.1.1→2.2.0（tests/test_minimal_migration.py 版本钉同步）

**回归基建**：tests/test_h01_v417.py（prompt/基线契约 + MINE-009 golden 数值 + 编造留白审计闭环）；evals/golden-cases.md（P1–P4 验证门清单）

**验证**：test_h01_v417 13/13 通过；全量 tests/ 48 项中 46 过、2 ERROR 为环境缺依赖（jsonschema/pytest 未安装，纯净 origin/main worktree 复跑同样失败，与本次改动无关）

## 2.1.1（2026-10-20，5705006）

选择性迁移上游修复：H-04 焦点语义（裁剪版）、H-03 背景豁免 v4.23 + bg_candidate 标记 + bg_exempt_ungrounded 审计、capture_id 引用审计、单位口径 density 降级链。

## 2.1.1 之前

见 git 历史：minimal migration（d624607）→ v2.2.103 整体拷贝 + revert（de28b52/28766a0）→ 显式证据契约 + prompt 文件化（9e67465…67cfd57）。
