# Adapt 结束后统一检查 Health

默认关闭，用户明确要求时才开启。本分支不支持仅 Health。Health 无额外导航、形态切换、操作或采证。

## AI 只标真实证据角色

开启 Health 时，写初始 Adapt case 前读取任务内 UX Judge 的 `<ux-judge>/assets/hypium/ux_judge_prompts.json` 中 evidenceRequirements。在 healthEvidence 填真实角色及 capture_id；执行时按计划采集。角色来自所选契约，不根据文件名猜测。只有实际顶部才能标 page_top；滚动、键盘、弹窗的角色需要真实发生。没有证据不标、不补拍。同一实际采证可以承担多个符合事实的角色。

## 全部 Adapt 闭环后只运行一次批处理

先由 issue_execution_plan.py --next-group 确认 completed；不能把采证完成当作 Adapt 完成，失败项仍需轻量复核。然后运行生成（v2.2.148 两段式：生成止于 prepared，判定由当前 Agent 逐例经 subagent 编排完成）：

```sh
python <skill>/assets/hypium/health_batch.py --run-dir <run> --prompts <ux-judge>/assets/hypium/ux_judge_prompts.json
```

脚本只读原始 Adapt，按证据内容、实际设备状态、页面源码路径与内容状态、证据角色与锁定契约去重（判定模型 = 平台当前模型，模型身份不再入指纹），自动生成 cases/HEALTH-<指纹>/，刷新 02-test-cases.json，给出待判定清单（pending_judgment）。无有效采证的终态 Adapt 不生成 Health，记录原因。生成的 Health 保留 sourceCaseIds，不关联 issueId；目录包含标准 case.json、captures.json、截图、布局树、执行回执和独立判定结果，平台直接复用现有用例详情。

当前 Agent 对待判定清单逐例走与 Adapt 相同的 subagent 判定编排：`ux_result_import.py --case-dir <case目录> --mark-judging` → ux-judge `--emit-jobs` → 派发平台 subagent（多模）答题 → `--ingest-answers` → `--case-dir --result <case目录>/result.json` 接入。不再逐组生成 Health，不再将 Health 加入 Adapt 组门禁，不再改写 Adapt case.json 或复制 Health 结果到 Adapt。同证据 Health 只判一次；已有完成判定等待复核时不会重复组包作业。

## 复核、完成及独立统计

Health fail 由当前 Agent 按 [失败复核规范](failure-review.md)写入该 Health result.json，保留模型原始结果。不要修改关联 Adapt。复核证据只能用页面事实与 Health 自身规则豁免，不得引用 Adapt 判定结果或 issue 设计意图作为改判依据（见该规范「Health 复核的证据边界」节）。复核后运行：

```sh
python <skill>/assets/hypium/health_batch.py --run-dir <run> --complete
python <skill>/assets/hypium/execution_audit.py --run-dir <run> --require-complete --require-health
```

Health 未开启（默认）或用户明确关闭时，在 Adapt 全部结束后用 `health_batch.py --run-dir <run> --disabled` 记录，不生成空 Health cases，不计跳过或失败。

health-phase.json 由脚本维护：阶段状态、开始/结束时间、批量生成时间、待判定清单与从生成开始到必要复核完成的总墙钟时间，以及 Health 判定用量（v2.2.148 subagent 模式固定 0，报告以 result 的 method 字段区分判定方式）。截图采集耗时归 Adapt，不重复计入 Health；平台可按任务暂停区间扣除总墙钟中的暂停时间。Health 是正式独立的 health_checks 阶段，不再算入 Adapt 执行阶段。批处理脚本在开始前自动提交 case_execution 完成事件，在必要复核完成并校验通过后提交 health_checks 完成事件；独立使用没有平台客户端时不提交事件。暂停扣时由平台处理。关闭 Health 时状态为已跳过，耗时与 Token 为零。

历史混合结果仍支持报告读取；本分支不再生成混合结果。Health 只覆盖已有证据满足契约的检查项，缺失角色记录在 supplementaryHealth.excluded，不能宣称全覆盖。
