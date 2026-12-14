# 与 UX Judge Skill 协作

同一个 Agent 执行整个流程；除判定答题外不派发子 Agent——v2.2.148 起判定模型 = 平台当前模型，判定作业由 ux-judge 组包（`--emit-jobs`），当前 Agent 派发平台 subagent（多模）按作业清单看图答题，再经 `--ingest-answers` 校验落盘（详见 SKILL.md 阶段 3 判定编排与多模探针）。依赖版本由任务指定；未指定时使用已安装版本。记录依赖来源及 Git commit（可获取时）；不静默切换版本。

1. 在生成 case.json 和 Hypium 脚本前加载任务指定的 ux-judge；本分支默认跟随 `main` 分支最新提交，要求支持显式证据契约与 `--emit-jobs`/`--ingest-answers` 判定接口（2.2.4+），旧版本明确不支持，不按名称/tag兜底。平台任务允许用户选择其他版本时，以该任务选定值为准并记录实际 commit。
2. 当前 Agent 加载 `ux-judge` Skill，阅读该版本 SKILL.md 的输入契约、命令和公开输出 schema。没有安装则明确报告依赖缺失，不调用猜测的内部脚本。
3. 读取该版本规则库的 evidenceRequirements 和公开 schema；Agent 在 case.json 写 evidence_schema、capturePoints（唯一 id 与真实操作时刻说明）、detectionItems 对象的 evidence（角色到采集点 ID 数组）。自定义 ADAPT 判据按该版本内联规则契约绑定证据。角色定义只存在于 ux-judge，不在一多复制六项映射表。不得写入真实问题答案。
4. 编写脚本时按计划执行操作，用 runner.capture(name, purpose, capture_id=计划ID) 成对采集截图与布局树；name 仅作文件名，不决定角色。每个点必须真实采集，不能把一张图冒充多个操作时刻。动态逐屏采集先将实际新点及其引用补充到本用例计划，再采集，始终保持引用与真实捕获一致。
5. 严格按被加载 Skill 声明的接口调用判定（emit → subagent 答题 → ingest 三步编排；subagent 只读清单引用的截图与布局树，不引用清单外文件）。检测项不得在一多侧预先当作不适用跳过；需要关闭确定性预跳过时，依据该版本公开参数操作。不得复制提示词或布局/图片预处理实现，不绕过 ingest 的校验落盘。
6. 获取其声明的单用例公开输出文件。当前接入器支持 `schema_version: ux-judge.result/v1`（2.2.4+ 产物带 `method: "subagent"`、tokens 为 0——平台 subagent 真实用量不回流，报告不得把 0 当异常）。旧版无版本、未知版本或字段不合法明确失败，不能静默兼容。输入变化由 Agent 遵循新契约准备；破坏性的输出版本变化需要显式升级接入器。
7. 将输入输出目录、Skill 来源及版本写入当前用例 `ux-judge-invocation.json` 供追溯。输出必须保留原文，然后运行：

```sh
python <一多Skill>/assets/hypium/ux_result_import.py --case-dir <一多用例目录> --result <case目录>/result.json
```

接入器校验用例身份、版本、计数、状态和用量，保留原文 `ux-judge-result.json`，写一多 `result.json` 并刷新 03 报告。它不执行 Skill，不调用模型，不改变逐项 verdict，也不把 skip 改成 pass。判定结束（completed）不等于通过（success）。最终仍运行一多报告生成器。

一多本地 `llm_judge.py --run-dir <run> --refresh-only` 只做零模型报告汇总（v2.2.148：config 检查已随判定直调体系退役）。exec_worker/parallel_exec 只收集证据，输出 `UX_JUDGMENT_PENDING` 后由当前 Agent 加载 UX Skill；执行成功不能当作 UX 判定已完成。默认按用例依次采证、判定、接入结果，再做下一例。

采集完成后，先使用该 ux-judge 公开的 `--case-dir <case_dir> --check-input` 命令（脚本入口由其 SKILL.md 提供）做零模型预检，通过后才能组包判定作业并接入结果。缺少角色、文件、引用或 ID 重复时修复计划/采集脚本后重试，不扩宽检测范围，不用文件名猜测。没有输入框/弹窗等实际采集条件时，依据所选 UX Skill 的不适用契约处理；若它没有相应表达，明确报告契约缺口，禁止伪造键盘/弹窗证据，也不能标记为已判定。单项重判按其公开参数 `--items <id> --rejudge` 重发作业、重走答题与 ingest，接入完整汇总输出，无需重判其他项。

Runner 强制 capture_id 已预先声明、不可重复，防止同名文件覆盖旧证据。登录受阻等失败诊断保存到 diagnostics/，不进入有效 UX 捕获清单。
