# 阶段 3：测试用例执行（python-hypium 引擎）

本文件管阶段 3 全程：把 `02-test-cases.json` 转换为 hypium 用例脚本并真机执行、采集截图与布局树、多模态大模型判定、聚合结果。

执行采用 python-hypium（≥6.0.7）采集截图和布局树；UX 判定委托独立 ux-judge。

**输入**：`.onemulti/output/run-{时间戳}/02-test-cases.json`
## 目录

- [完整流程（阶段 3：用例执行）](#完整流程阶段-3用例执行)
- [用例目录契约（每用例独立归档）](#用例目录契约每用例独立归档)
- [ID 补齐规范（全量汇总后批量修改）](#id-补齐规范全量汇总后批量修改)
- [脚本生成与 4 轮修复循环（章节二原则 2/3）](#脚本生成与-4-轮修复循环章节二原则-23)
- [弹窗治理（v2.2.21；v2.2.50 增登录/更新/评分/通知/实名五类；v2.2.64 登录升维前置）](#弹窗治理v2221v2250-增登录更新评分通知实名五类v2264-登录升维前置)
- [多模态判定（独立 ux-judge）](#多模态判定独立-ux-judge)
- [失败分类（初筛）](#失败分类初筛)
- [验证结论模板](#验证结论模板)
- [一多修改项验证结论（hypium 引擎）](#一多修改项验证结论hypium-引擎)
- [可选设计基准证据](#可选设计基准证据)
- [混合栈工程适用性（H5/Flutter/RN，eval-v2 补充验证 2026-09-20）](#混合栈工程适用性h5flutterrneval-v2-补充验证-2026-09-20)
- [常见问题](#常见问题)

**输出**：`.onemulti/output/run-{时间戳}/cases/{case_id}/`（每用例独立目录：脚本+截图+布局树+判定+结果）+ `03-ux-health-report.json` + `04-ux-report.html` + 验证结论

**核心资产**（`assets/hypium/`）：

| 文件 | 职责 |
|---|---|
| `hypium_lib.py` | 一多Runner适配层；基础操作由任务内python-hypium提供 |
| `generate_case_script.py` / `script_template.py` | 生成用例脚本骨架，检查待填项、证据引用与目标页校验 |
| `execution_plan.py` / `device_gate.py` | 状态执行计划、设备约束与用例分配 |
| `scenario_coverage_lint.py` | 生成期结构、导航校验及证据引用检查 |
| `ux_result_import.py` | 校验并原样归档独立UX Skill的公开输出，接入一多报告 |
| `llm_judge.py` | 保留历史命令名的配置校验与报告汇总工具；不执行UX判定 |

UX规则、提示词、图片/布局树预处理、模型调用、判定重试均由任务指定的 `ux-judge` 负责。具体输入输出以其公开契约为准，参见[UX Skill协作协议](ux-judge-integration.md)。

---

## 完整流程（阶段 3：用例执行）

```
0. 确认 `00-environment-prep.json` status=passed 与目标设备一致；不要求环境阶段已进入首页。先按 SKILL.md“执行前状态规划”生成 execution-plan.json，并建立、验证各例前置状态和起始锚点；不得套用全部已登录或全部首页的旧默认策略。

1. **执行前基础检查**：确认 `02-test-cases.json` 存在且非空，检查每条用例的设备形态/断点要求，并运行 `checkpoint_source_lint.py`（ADAPT 用例）。设备类型与 requires 的最终匹配由后续设备闸门执行。此时 Hypium 脚本尚未生成，不运行脚本级 lint。

- **每用例从明确起点开始**：按 execution-plan.json 的顺序执行，从 case.json.preconditions.startAnchor 读取本例声明锚点，并核对与计划一致；不依赖提前验收记录。在本例前置状态建立后调用 Runner.restart_to_anchor() 冷启动、验证并保存本例 start-anchor.json 及 diagnostics 下截图/布局树；失败最多重试一次，仍失败停止该例。禁止连续BACK恢复。普通例首页、登录例登录页、引导例引导页；重置/登录操作按计划执行，不能靠重启猜状态。close仅关闭连接和恢复设备形态。

2. **全量页面与定位需求汇总**：读取 `02-test-cases.json` 的全部用例，合并目标页面、导航必经页面和待交互控件，形成一次源码审查范围。不要按单个用例孤立地检查控件，避免同一页面的 ID 缺口分散到多轮源码修改。

3. **源码理解与批量补 ID**：AI 集中阅读上述范围内 ArkTS 源码，理解组件层级、点击处理器、路由目标和已有 `.id()`。优先复用稳定 ID；仅在必要时为可交互节点补充语义 `.id()`，不改布局、样式或业务逻辑。记录所有变更及理由到 `id-supplement.md`。不得调用独立 ID 探测，不生成 `id-demand.json` 或 `id-probe-spec.json`；`login-spec.json` 只供登录态门禁使用，与控件 ID 处理和页面导航探测无关。

4. **构建安装（批次级）**：源码无改动时复用阶段 0 已验证的安装；有改动时将本轮汇总的 ID 修改一次性完成，再前台执行一次 `devecocli build`，使用 `app_meta.py` 安装并核对 install receipt。进入用例执行后若某个定位问题确实需要源码改动，先检查同页其他用例并合并缺失项，再构建安装一次，重跑所有受影响用例；不要每失败一个用例就单独构建。

5. **批量生成脚本并统一静态检查**：依据 `02-test-cases.json` 与已经确定的源码 ID，为全部用例建立 `cases/{case_id}/`，生成 `case.json` 与 `hypium_script.py`（可沿用 `script_template.py` 的 runner 骨架）。形态/断点标注须对照 `references/device-matrix.md`；定位优先 `BY.key`，其次稳定文本/可访问语义，禁止猜坐标；每个导航动作都须验证目标页面到达。
   - **loginState 字段（v2.2.64，必落）**：检测目标是登录场景（page.name/route 含登录/login，或 checkpoints/expected 命中登录页/登录面板/登录弹窗/一键登录/[帐账]号/未登录）→ 显式落 `"loginState": "anonymous"`；app 无登录能力 → `"none"`；其余默认 `"loggedIn"`（可省略，lint 按缺省值校验）。脚本按此填 `{{LOGIN_STATE_INIT}}` / `{{NAV_POPUP_CLEAR}}`，anonymous 场景内禁插登录处理步骤。
   - 脚本必须遵守 Hypium runner 与证据采集契约；采集点与所选 UX Skill 的 evidenceRequirements 对应，按 capture_id 显式引用。
   - UX-HEALTH 用例按「静态→键盘→弹窗→遮挡逐屏」顺序编排场景；ADAPT 用例按「意图—编排映射表」逐意图生成导航、形态切换与捕获。判据含键盘必须有键盘编排，不得只拍静态首屏；判定意图来自用例 checkpoints：02 的 `test_steps` 每步 checkpoint 逐条透传为 `detectionItems[0].checkpoints`，`expected_result` 透传为 `expected`，域判据/xlsx 命中标准放 `note`。
   - **ADAPT 契约转换（v2.2.112）**：02 的 `verifyStates` 透传进 case.json；detectionItems 为对象形态且 itemId 确定性派生 **`{caseId}-CP{序号}`**（多轮关联要求 item_id 跨轮一致，lint `non_deterministic_item_id` 机械拦截）；按 v1.4 展开规则给每个 checkpoint 标注所属形态构建 **`stateMap`**（`{checkpoint 文本 → {orientation, breakpoint}}`，键与 detectionItems.checkpoints 一致——lint `state_map_orphan` 拦截孤儿键）；stateMap 是 case.json 元数据，**不进 ux-judge 判定 prompt**（判定调用数与输入不变）。分形态成绩由 ux_result_import 从 checks 审计链按 stateMap 机械 join（见「流水线契约产物」节）
   - 全部脚本生成后统一运行 `scenario_coverage_lint.py`；修完静态问题并通过全量扫描，才开始设备执行。

6. **设备-用例类型闸门（v2.2.17，机械硬闸——替代原 requires 校准的自觉性依赖）**
   ```bash
   # 在线探测（hdc）→ 打印计划；--apply 把匹配 device_sn 写回 case.json、不匹配写 skip
   python assets/hypium/device_gate.py --run-dir .onemulti/output/run-{ts} --apply
   # 离线/复盘：手动喂设备档案 JSON
   python assets/hypium/device_gate.py --run-dir <dir> --devices-json devices.json
   ```
    - 一级闸：`case.form ∈ 连接设备的类型集合`——匹配用例的 `device_sn` 统一改写为对应
      设备（不再无差别取第一台）；不匹配 → 显式 skip（result.json，summary 格式，报告可
      聚合，verdict=skip 不进失败分母，reason 写明 form 与当前连接设备）
    - 二级细筛：类型命中的设备内按 requires 校验（models 子串匹配/占位符视为空/
      foldable|phone 布尔门禁）
    - **fold 家族扇出（v2.2.45，form=foldable 专属）**：class=foldable 的连接设备再解析
      fold_family（wide 阔折「pura x」/standard 普折「mate x」/small 小折/unresolved，
      词表与 sn_families 见 registry v1.9）——
      - wide 与 standard 都在场：同一条 fold 用例**各执行一次**（Pura X Max + Mate X5
        同时连接 → FOLD 用例出 2 个实例），--apply 物化独立实例目录
        `cases/{id}@wide` / `cases/{id}@std`（case.json 副本 + device_sn + fold_family +
        instance_of 溯源），base 目录落「扇出模板」skip（not_executed_gated，不独立
        执行）；UX Skill与报告汇总按 case_dir 逐实例归档，**零改动**
      - 仅一族在场（含小折在线不算）：直接绑定 base 目录（产物布局与 v2.2.44 前一致）
      - 家族内去重：同族多台在线（X5+X6+X7）只绑探测顺序第一台
      - small/unresolved 家族（nova Flip/Pocket/仅姿态命中）暂不参与扇出——设备在场
        不绑用例，闸门打印 WARN + 用例 skip 留痕（reason 写明家族与人工裁决出口）
      - trifold 用例不走扇出（form=trifold 独立生成绑定，见 stage2 三折叠镜像生成）
    - **迟到三折叠 WARN（v2.2.45，用户裁决）**：三折叠设备在场但本 run 无 form=trifold
      用例（生成阶段未见三折叠连接）→ 闸门打印形态覆盖缺口提醒；不自动镜像补跑——
      需要三折覆盖则回阶段 2 重放生成
    - 防覆写护栏：已有判定结果（result.json 含 total 键）的用例不被闸门 skip 覆写——
      重放/补跑不丢数据（扇出实例目录同理：已有判定结果不重物化 [KEEP]）
     - 语义：生成侧仍全量（设计完整性），执行侧按连接设备/家族裁剪（run-20260921-195809
       实证：单台平板全量跑 9 条含 4 foldable + 2 phone 用例，形态错配靠判定层规则 5
       兜底——闸门后该场景只跑 3 条 TAB，墙钟 -60% 以上）

7. **登录状态与执行顺序**
   - 按 `execution_plan.py` 结合设备当前实测状态生成执行计划，不固定匿名批或首次启动批优先。
   - 用例声明 firstLaunch、loginState、startAnchor；需要登录或重置时先完成计划中的prepare_actions，不擅自清数据或改变登录状态。
   - 每例由Runner重启并验证起始锚点，再执行verify_preconditions、navigate、verify_target、scenarios。目标是登录页/引导页时不得提前清理被测界面。
   - 登录受阻或状态不符须记录执行归因与诊断证据，不把执行失败送去UX判定，也不假设独立UX Skill支持旧的内部短路标记。

8. 逐用例「执行 → 判定」循环（边执行边判定，v3.1 合并原执行/判定两步）
   ├── 5a. 执行：python cases/{case_id}/hypium_script.py <case_dir> 2>&1 | tee cases/{case_id}/run.log
   │      打印 CASE_DONE = 本轮执行成功，捕获物（screenshots/layout_trees/captures.json）已定稿
   │      打印 CASE_SKIPPED = 形态不可达（v2.2.23 B4）：require_form 抛 FormUnreachable，
   │      blocked result.json（execution_status=env_mismatch）已由 skip_case 落盘——跳过 5c 直接下一用例
   ├── 5b. 修复循环（仅执行失败时，最多 4 轮）：读 run.log 定位——先分流环境态再查脚本态：
   │      ① aa start 报 ability not installed → ability 名错/顶包：以 app-meta.json 的 ability 对照
   │      bm dump 设备侧真实 ability，重跑 app_meta.py 复位重装（v2.2.33 前该症状无诊断路径，
   │      4 轮烧完标 error）
   │      ② install failed due to dependency → 产物不全：确认 app_meta.py 收齐全部
   │      *-signed.hap/.hsp（HSP 共享包是安装单元，漏推必失败）；跨包依赖走 --dep 先装
    │      ③ 脚本态：locator 不唯一/未加载完/等待不足
    │      → 修脚本或补 ID 重建 → 重跑。**重跑轮由 HypiumCaseRunner 构造时自动清空上一轮产物**（v2.2.25
    │      起清理范围扩展到全量：screenshots/layout_trees/popups + captures.json/popup_events.json
    │      + judgments/ + result.json——重跑 = 全新证据链，防「旧判定配新证据」错位复用）；
    │      4 轮仍失败标记 case-level error 不进分母，跳过 5c 直接下一用例
    │      ④ **登录墙（v2.2.64；v2.2.98 口径更新）**：run.log 出现 LOGIN_WALL_APPEARED /
    │      POPUP_REMAINING 报 login_one_tap——logged-in 用例撞墙时 clear_popups 登录治理已
    │      惰性帮扶（治理成功=态已翻转，后续用例受用），治理未成功已按「未登录受阻」
    │      fail 归因（计入分母·报告单列）——归因链自洽**无需人工复核动作**；仅批量补救时
    │      手动 `login_gate --state` 复核 + `--ensure` 补态（v2.2.98 降级为手动工具，非
    │      canonical）后重跑撞墙用例；anonymous 用例出现登录面板属预期（检测目标），
    │      CASE_PREEMPTED（已登录致检测目标消失）已由启动探测归因，同口径不属修复循环
   ├── 5c. 立即判定（CASE_DONE 后马上做，不等其他用例）：
   │      当前 Agent 按独立 ux-judge Skill 公开契约判定，然后运行 ux_result_import.py
   │      → judgments/{item_id}.json + result.json，并自动刷新 run 级 03-ux-health-report.json
   │      （已判定用例计入、未判定用例计 pending_judgment）
   └── 进入下一用例。流式的价值：单个用例的判定 prompt/截图质量问题（purpose 空洞、截图不对焦）
          在第 2、3 个用例就能暴露并修正，不必等全量执行完才发现整批报废

9. 结果处理
   ├── 03-ux-health-report.json 由 5c 持续增量刷新（也可用 --run-dir 全量补判/重判）
   ├── 生成可视化报告：python assets/hypium/report_builder.py --run-dir .onemulti/output/run-{ts}
   │   → 04-ux-report.html（固定产物：用例/执行结果/轮次与耗时/token 消耗/问题明细/截图画廊）
   │   → v2.2.112：04 生成=收尾链终点，report_builder 自动把 run-state.json 置
   │      `completed` 并同步 03 镜像（见「流水线契约产物」节）
   ├── 失败用例分类（见「失败分类」）
   └── 输出验证结论（修改项达成度 + 通过率 + 判据合规率 + audit 警告数）
```

---

## 流水线契约产物（v2.2.112）

开发流水线（Workflow）按 `issueId + form + checkId` 关联测试结果回写 issue；本 Skill 输出明确的契约数据，Workflow 只读取关联——**不推断形态、不汇总判定、不改写原始结论**（`1_pipeline-contract-requests` 契约）。**UX-HEALTH 不输出契约字段**（开发约定「UX Health 仅在报告展示」）。

### 检查级四态 contract（result.json）

每例 ADAPT result.json 增 `contract: {status, reason}`（通过 reason=null；case.json 含 stateMap 时增 `state_results`）——由 `assets/hypium/contract_status.py` **机械推导**（纯函数，不调用模型、无新增判定调用），写入点三处：ux_result_import（判定接入时）/ device_gate.write_case_skip（门禁 skip 时）/ llm_judge 聚合回填（幂等兜底——执行/门禁写入点遗漏的历史与中断产物在 03 刷新时补齐，Workflow 任意时刻读 result.json 均有契约字段）。映射口径（与通过率分母一致，D5 决策）：

| 契约四态 | 推导来源 |
|---|---|
| `passed` | executed 且存在有效 pass 判定（pass/skip 混合且含 pass） |
| `failed` | 存在有效 fail 判定；**E4 error**（form_unreachable/rotation_locked_by_app，v2.2.34 计入分母=真实发现）；**login_wall / login_state_preempted**（v2.2.93/98 计 fail 进分母，reason 前缀归因注明） |
| `not_verified` | 判定中断 / 页面不符 / 证据受阻 / env_mismatch（rotation_channel_dead 等不计分母）/ 待判定 / 执行断言未通过（代码断言非 UX 结论） |
| `not_applicable` | 门禁 skip（设备类型/分配设备缺席）；全部检测项 skip |

### 分形态 state_results（stateMap 机械 join）

转换期构建 stateMap（checkpoint 文本 → 形态，见「ADAPT 契约转换」bullet）；ux_result_import 把 ux-judge 判定的 **checks 审计链**（逐意图 verdict）按 stateMap 分组出每形态四态：匹配链 精确 → 归一化（去编号前缀）→ 声明文本包含——全部为确定性字符串运算，不做语义推断。无 checks 粒度/未匹配 → 各形态沿用用例级四态并注明（不虚构分形态判定）；未匹配行计入 `_unmatched`。

### 整轮状态 run-state.json

`{schema_version, run_state, started_at, updated_at, completed?}`：`new_run.py` 建 run 时初始化 **running** → ux_result_import 逐例判定后**心跳**推进 updated_at → report_builder 生成 04（收尾链终点）置 **completed**；03 报告镜像 `run_state / run_state_started_at / run_state_updated_at`（llm_judge 聚合时同步）。**interrupted 由 Workflow 按 run_state_updated_at / 超时推断**——Skill 崩溃无法自我标注，最后心跳即中断证据；「不能以报告存在代表结束」由 run_state 显式满足。手动回填（幂等）：`python assets/hypium/contract_status.py --run-dir <run>`。

### 多轮关联约定

- 每轮独立 run 目录；同一检查 `issueId + form + checkId` 与检测项 `item_id`（`{caseId}-CP{序号}` 确定性派生）跨轮一致——decisions.json 稳定期内 Skill 不重编号
- 「上一轮失败 → 改代码 → 下一轮复验通过」才算解决：执行重试/重新判定不算代码修复（只记实执行）；ADAPT 复验按用例独立执行，不受其余机制影响。UX-HEALTH 覆盖账本自动失效重测属 v6.0 机制，未随本次 v2.2.112 合入（main 无账本）
- 扇出实例（@wide/@std）关联取 `case.json.instance_of`；checkId 关联用用例目录 ID（`result.json.case_dir`），不能用 `item_id` 替代

---

## 用例目录契约（每用例独立归档）

```
cases/{case_id}/
├── case.json            # 用例规格：导航链(locator 顺序)、场景动作、detectionItems（对象引用或内联判据，均显式绑定 evidence：
│                        #   ADAPT 为 itemId+checkpoints 意图清单+expected+note）、目标设备 sn、目标页面、requires 摘要
├── hypium_script.py     # 生成的执行脚本（最终版）
├── run.log              # 最后一轮执行日志；run-round{1..N}.log 全轮保留
├── screenshots/         # 01_initial.jpeg / 02_keyboard_after_1.jpeg / scroll_2.jpeg …
│                        #   （只含最终成功轮——重跑轮构造 runner 时自动清空上一轮，调试截图不残留）
├── layout_trees/        # 与截图同名 .json（uitest dumpLayout 原始树，同上只含成功轮）
├── captures.json        # 捕获点清单：capture_id/name/purpose/form/device_state/文件相对路径/时间戳
├── judgments/           # UX-H-01.json …（每检测项的 LLM 判定：verdict/reason/checks/issues/audit_warning）
└── result.json          # 用例聚合结果（独立UX Skill输出经ux_result_import.py校验接入；执行结果另行保留）
```

> **家族扇出实例目录（v2.2.45）**：`cases/{case_id}@wide|@std/` 结构与上述完全一致（4b --apply 物化时从 base 复制 case.json，增写 device_sn/device_class/fold_family/instance_of），执行/判定/报告按独立 case_dir 处理；base 目录此时只保留 case.json 模板 + 扇出模板 skip 的 result.json。单家族在场时不产生 @ 目录（直绑 base，布局与历史版本一致）。

**显式证据采集**：先读任务 ux-judge 的公开 schema 与 evidenceRequirements，再写 case.json 的 capturePoints、detectionItems.evidence。脚本调用 `runner.capture(name, purpose, capture_id=计划ID)`；文件名只用于展示与存储，不用于选图。逐屏新采集点先补充到当前用例计划及引用中，禁止重复 ID 或复用同一文件覆盖证据。完成后运行 UX Skill 的 `--check-input`，再执行判定。详见 [UX Skill 协作协议](ux-judge-integration.md)。

---

## ID 补齐规范（全量汇总后批量修改）

1. **从源码理解控件，不做独立 ID 探测**：从全部用例合并页面和控件清单，再阅读目标页面及导航必经页面的 ArkTS 源码，追踪组件树、点击事件和路由；先复用已有稳定 `.id()`，仅在必要时给实际可交互节点补语义 ID。
2. **定位优先级**：Hypium 优先使用 `BY.key("...")`；没有稳定 ID 时使用稳定文本/可访问语义定位。禁止猜坐标点击。每个导航步骤必须验证目标页面到达；判定前核验页面身份，避免停在错误页面仍判通过。
3. **命名与范围**：ID 使用 `{页面或区域}_{控件语义}[_{序号}]` 小写下划线命名（如 `tab_home`、`search_input`、`coupon_claim_btn`），全局唯一且可读；只修改本 run 涉及页面的必要控件。
4. **最小源码改动**：只追加 `.id('...')`，不改布局、样式或业务逻辑。遵守 ArkTS 组件链约束；自定义组件尾随闭包后不能直接链 `.id()` 时，将 ID 加到内部可交互节点或构造参数允许的位置。
5. **批次构建与真实验证**：先合并全量源码 ID 修改，再前台构建、重新安装并核对安装回执；执行失败确需源码变更时，合并同页受影响用例的修改后再构建，并重跑所有受影响用例。不以源码检查代替设备执行验证。
6. **变更留痕**：将补 ID 的页面、控件、旧/新代码位置与理由写入 `id-supplement.md`。只有确有无法用稳定定位器表达的特殊控件时，才按坐标兜底备案规则处理，并保留导航守卫。

---

## 脚本生成与 4 轮修复循环（章节二原则 2/3）

**生成**（从 case.json 填 script_template.py 占位符）：
- 导航链一步一断言：`assert runner.click_if_exist(BY.key("...")), "未找到xxx"`——失败信息带控件语义，方便修复循环定位。
- 场景按检测项顺序：静态捕获（含滑动区域前后对比）→ 键盘（每输入框点击 1 次禁重复）→ 弹窗（触发后关闭再下一场景）→ 遮挡（`scroll_to_edge` 逐屏 `on_screen` 回调捕获）。
- **静态捕获流程**（滑动区域检测需前后对比）：
  1. 进入页面后先捕获 `01_initial`（首屏截图）
  2. 执行一次上滑（调用 `runner.swipe("up")`）
  3. 捕获 `01_after_swipe`（滑动后截图）
  4. 再下滑回顶部（调用 `runner.swipe("down")`），为后续检测恢复页面状态
- 交互副作用复位：键盘检测完收起（点输入框外/BACK），弹窗检测完关闭——遮挡检测必须在干净页面进行（基线编排规则）。

**意图—编排映射表**（ADAPT 与 UX-HEALTH 通用；判据文本命中「意图关键词族」→ 场景必须有对应编排与捕获点）：

| 判据意图（关键词族） | 必需编排 | 采集点（文件名仅示例，角色来自UX Skill契约） |
|---|---|---|
| 静态/布局/限宽/列数 | 进页首屏捕获 | `01_initial` |
| 滑动区域/是否可滚动 | 进页首屏捕获 → 执行一次上滑 → 捕获滑动后截图（用于对比内容是否变化，验证是否实际可滚动） | `01_initial` + `01_after_swipe`（示例文件名，实际角色由 evidence 引用决定） |
| 键盘/输入框唤起 | **遍历全部输入类控件（v2.2.67：TextInput/TextArea/RichEditor/SearchField/Editor 等，含仅有占位提示的），每个仅点击 1 次各采一张键盘态截图** → 收起（输入框按页面路由查注册表；无注册 → 显式打印提示，判定侧会因缺图暴露；FEEDBACK-004 实证：只点 TextArea 漏点 TextInput，联系方式自身聚焦态无证据致误判——lint keyboard_traversal 软告警 + 判定侧 keyboard-coverage audit 双拦截） | `02_keyboard_before` / `03_keyboard_after_{n}`（每输入框一张） |
| 滚动/滑动（「滚动条」等静态样式描述除外） | `scroll_to_edge` 逐屏 | `05_scroll_{n}` |
| 弹窗 | 触发 → 捕获 → 关闭 | `04_popup_open_{n}` |
| 旋转/横竖屏/多形态 | `try_rotate` 每可达形态捕获（不可达合法 skip） | `06_form_{tag}` |
| 登录场景 | 根据case前置条件和执行计划保持所需登录状态；验证真实目标，不自动关闭被测登录面板 | 按UX Skill契约绑定实际采集点 |

表中的文件名仅为可读示例，不用于检测项匹配。证据角色定义只来自所选 UX Skill；生成后运行 scenario_coverage_lint.py 检查引用，再在采集后执行 UX Skill 的 --check-input 校验实际证据。

**修复循环（≤4 轮）**：

| 轮次 | 典型失败 | 修复动作 |
|---|---|---|
| 1 | locator 未命中 / 断言失败 | 查布局树确认 key/text 实际值；缺 ID → 补 ID 重建装；命中 0 个节点先想「条件渲染」（见 ID 规范第 6 条）——按钮可能因数据状态不在目标分支 |
| 1b | **NavigationLost / page_mismatch（v2.2.63）**：guard_navigation 断言失败（到达页特征未出现/离开页特征未消失）或判定返回页面不符 | 导航未达是执行侧缺陷：查脚本点击方式——裸坐标点击（lint raw_coord_click 已前置拦截）落边距 onClick 不触发（run-191002 事故链）；换 `click_sibling_image`（树相对定位目标文本的兄弟 Image）+ `guard_navigation`（BY.text 轻量守卫）重生成导航段重跑 |
| 2 | 页面未加载完就操作 | 加 `runner.wait()` 或改用 find_component 带超时 |
| 3 | 弹窗/键盘未如预期出现 | 调整触发方式（先点容器、换入口）；确认页面确实有该场景，无则改 skip |
| 3b | 数据驱动的控件状态不对（券/库存/权限等非可用态） | 两类根因都要处理：**数据侧**——时间边界类字段（过期时间等）必须设为消费时刻的未来值，`endTime=now` 经网络往返后在客户端本地时钟判定下必然过期；**缓存侧**——修复数据源后客户端磁盘缓存可能仍回旧响应，需清应用数据（`hdc shell bm clean -n <bundle> -d`）后重跑 |
| 3c | 判定理由含「缺少XX截图 / 未展示XX / 无法判定」类**证据缺失** | 先回查生成器的意图—编排映射（该场景是否压根没编排——见场景覆盖度 lint），确属数据/渲染问题才走重捕；防止把编译层缺口误当数据态问题反复重跑 |
| 3d | 截图正常但树查询全空 | 对照截图、前台应用和布局树确认是否采集到正确窗口；定位设备或无障碍服务异常。不要绕过目标页校验，也不要以旧经验替换公共库的重启/锚点实现。 |
| 4 | 仍失败 | 标记 `error`（用例级），归档日志，不进通过率分母，报告说明原因 |

**修复后重捕规则**（执行修复的涟漪效应，易漏）：修复循环改了导航链/造数前置（如 3b 数据类修复）后，凡**执行早已通过**、但捕获物产生于修复前的用例（典型：同页面同路由的 UX-HEALTH 类，首轮 rc=0 无需重跑，截图却是空状态/旧数据态），判定输入已失真——空数据页上跑视觉检测，一半检测项在「测空页面」（滚动区占比、键盘遮挡等全部假性不达标或假性 skip）。须用修复后脚本重捕再判。判别信号：判定 fail 理由含「空状态/暂无数据/未展示表单」而该页面本应有数据态。

**多形态截图原则（章节二原则 3）**：检测项涉及旋转/折叠时输出多张截图；LLM 侧按 prompt 要求做多图联合比对（遮挡/键盘前后对比）。

## 弹窗治理（v2.2.21；v2.2.50 增登录/更新/评分/通知/实名五类；v2.2.64 登录升维前置）

**v2.2.64 登录态前置（方案升维——弹窗治理中途触发缺口修复方案.md 的替代模型）**：登录从「弹窗清障问题」升维为与形态门禁同构的**环境前置状态**——run 默认要求已登录（`login_gate --ensure` 前置一次，见步骤 4c），逐用例中途撞登录墙降级为小概率异常（`LOGIN_WALL_APPEARED` 留痕 + 修复循环 ④）。治理引擎同步升级：登录链三段编排（protocol_check 勾协议 → one_tap 一键登录 → 确认），确认词表升正则兼收「同意并登录」变体；**协议勾选（protocol_check，新类）**——checkbox 类型 + 同意词表 + 两道防误勾护栏（同树登录信号语境门 + 面积护栏，「不同意」永不点；无登录语境的孤立协议勾选框不碰）；runner 新参数 `auto_clear_login`（anonymous 用例置 False：登录类弹窗不自动治理，privacy/权限/广告照清——bm clean 后首启隐私弹窗不挡导航）/`expect_logged_in`（撞登录墙打印 LOGIN_WALL_APPEARED 异常信号）。原 v2.2.50 登录类分策保留：anonymous 声明是「检测目标就是登录场景」的显式例外（UX-H-05 登录弹窗类/ADAPT 登录页适配类），不再是常态容忍。

**v2.2.98 登录流模型简化（用户裁决 2026-10-14，run-20261014-140931 登录门禁静默跳过事故回灌）**：登录/不登录都是用户行为——run 级置态层（--ensure 前置硬门禁/--anonymous-reset 批前置）**退出 canonical**，改为：1.5 装后登录提醒门**双向化**（logged_in 方向提醒登录/anonymous 方向提醒保持未登录，--run-dir 扫 anonymous 用例数定方向）+ 逐用例撞墙**惰性治理**（帮扶发生在需要的时刻）+ anonymous 用例**启动探测**（C 层兜底：已登录致检测目标消失 → fail 归因，杜绝静默假绿）+ 不可达即 fail 归因（「未登录受阻」/「已登录致检测目标消失」两方向对称、均计入分母、报告单列）。--ensure/--anonymous-reset 代码保留降级为手动补态/诊断命令（撞墙批重跑前置态/治理链排查/旧 run 续跑）。时序钉死：login-spec login 节 app_meta 后立即写、登录门前禁插探索性设备操作、4b device_gate --apply 硬前置 login-receipt.json（机械兜底）。**已接受代价**：一键登录不可用时整批逐例撞墙 fail（每条有归因、报告单列），不再有批入口一次发现。
**动机**（EvalBeauty run-20260921-171840 实证）：`ADAPT-SIZE-001-FOLD` 冷启动后「美业模板」原子化服务隐私弹窗（DOM key 前缀 `Paf.Permission.*`）常驻遮挡首页内容，ADAPT-CP 误判「弹出框遮挡」fail——启动期弹窗是环境噪音而非检测目标，执行层此前完全没有弹窗处理能力。

**机制**（`hypium_lib.HypiumCaseRunner`，对存量脚本追溯生效——lib 运行时导入）：
- `start_app()` 收尾自动执行 `clear_popups()`：≤5 轮循环（dump 树 → 分类 → 点击 → 等 1.5s → 重扫），处理链式弹窗（同意一条隐私声明后下一条接着弹）。`auto_clear_popups=False` 构造参数可关——以启动弹窗为检测目标的用例自保。
- **分类与动作**：权限类点同意（key 正则 `Paf.Permission.button_confirm` 精准 + 按钮文本 同意/允许/仅本次允许/使用期间允许/同意并继续）；广告/营销类点关闭或跳过、跳过优先（文本 跳过(Ns)/跳过广告/关闭广告/以后再说/稍后再说/知道了/关闭 + 无文本 × 图标的 close/skip/jump 语义 key 兜底）；**登录类分策（v2.2.50，单一策略无开关；v2.2.64 升级——[帐账]号写法兼收、「并注册」尾缀兼容、前置 protocol_check 三段链：勾协议→一键登录→确认，语境门+面积护栏防误勾，auto_clear_login=False 时整类跳过）**——①树里有「一键登录/本机号码一键登录/华为账号一键登录/继续登录」→ 自动点（唯一自动点的登录确认键）；②无一键登录但有 暂不登录/暂不注册/暂不使用/跳过登录 → 自动点（批量跑不卡屏）；③只剩手动登录键（立即登录/去登录/手机号登录/账号密码登录/微信登录/QQ登录/获取验证码等，**永不自动点**）→ `LOGIN_ASSIST` 人工辅助（仿 ROTATION_ASSIST：控制台提示上设备手动完成登录或关闭弹窗，3s 轮询信号消失后续跑，`HYPIUM_LOGIN_ASSIST_TIMEOUT` 默认 60s、0=关，超时如实留痕，登录墙由后续锚点等待自然失败承接）；**更新/评分/通知/实名类（v2.2.50）**：点否定键——更新 下次再说/暂不更新、评分 暂不评价/残忍拒绝/残忍离开、通知引导 暂不开启、实名 暂不实名/暂不认证/暂不（以后再说/关闭/知道了 已被广告类词表覆盖不重复）。**黑名单**：`AtomicService*` 前缀 key 是原子化服务容器系统 chrome 的「关整个 app」×（run-171840 实证误命中），永不点击。**故意不覆盖**：验证码/风控弹窗（无安全动作，任何点击都可能触发风控）、网络异常弹窗（环境态，走修复循环 3a 分流）。
- **防误点护栏**：非 Paf 精准匹配要求按钮面积 < 10% 屏面积（防误点页面大 CTA）；点击链 key → text → bounds 中心坐标兜底；点击未生效（隐私长文未滚到底解锁「同意」）时弹窗内上滑一次自愈重试，同一弹窗只自愈一次。
- 残留只告警 `POPUP_REMAINING` 不抛错——治理是清障不是断言。

**防误清检测目标的三条边界**：
1. **触发入口仅两处**：`start_app` 收尾 + 脚本显式 `runner.clear_popups()`。绝不挂在 `capture()` 上——UX-H-05 弹窗检测步骤需故意触发并捕获弹窗，截屏前自动清会销毁判定证据。
2. **证据归档**：每轮清理前截图 `popups/round_N.jpeg` + 树快照 `popups/_scan_N.json` + `popup_events.json` 事件记录（时间/分类/key/文本/bounds/动作），均不注册 captures.json——判定主输入与报告画廊不消费，被清掉的弹窗仍可事后审计。
3. **LLM 端点探针**：使用阶段 0 已校验的 run 配置；若配置或端点在执行前发生变化，重新检查。无可用历史探针结果时，先单发一次文本探针验证 execute_model 可用。
4. **生成脚本硬规则**：以弹窗为捕获目标的步骤（UX-H-05 全部、ADAPT 弹窗适配类）**之前禁止调用** `clear_popups()`——清理只允许发生在「导航被弹窗阻挡」时；H-05 步骤自身维持「触发 → 捕获 → 关闭」编排不变。

---

## 多模态判定（独立 ux-judge）

当前 Agent 按 [UX Skill 协作协议](ux-judge-integration.md) 加载独立 ux-judge Skill，阅读该版本的输入、输出契约后执行。规则、预处理、判定作业组包及判定审计由独立 Skill 维护；一多不写死其内部脚本路径、参数或输入转换逻辑。

逐例：Hypium 完成 → 当前 Agent 组包判定作业（ux-judge `--emit-jobs`）→ 派发平台 subagent（多模）按作业清单看图答题 → `--ingest-answers` 校验落盘 → 校验并接入公开输出 → 下一例。除判定答题外不派发子 Agent。

```sh
python assets/hypium/ux_result_import.py --case-dir <run>/cases/<case> --result <run>/cases/<case>/result.json
# 本地工具仅零模型汇总，无模型调用（v2.2.148：config 检查已随判定直调体系退役）
python assets/hypium/llm_judge.py --run-dir <run> --refresh-only
```

公开结果不支持的版本明确失败。判定失败不是应用通过；设备/登录受阻须先修复执行证据。结果接入不改变 pass/fail/skip 含义。

## 失败分类（初筛）

报告分别展示通过、UX判定未通过、执行失败或受阻、UX判定未完成、待执行或待判定、跳过。执行失败优先读取本轮execution-receipt.json；登录状态不符、导航页面不符和模型中断单独归因。该展示分类不改写公开输出或历史统计分母，混合结果仍保留每条有效UX失败证据。

| 类别 | 识别特征 | 处置 |
|---|---|---|
| 检出问题（疑似真缺陷） | verdict=fail 且 issues 有具体证据 | 记入验证结论，对照 rootCause 判定修改项是否未达成 |
| 导航失败（用例问题） | 修复循环内 locator 未命中 | 补 ID/修 locator，重跑（计入 4 轮额度） |
| **导航未达（v2.2.63 新分型）** | 执行侧 `NavigationLost`（guard_navigation 守卫断言失败——到达页特征未出现/离开页特征未消失）或判定侧 verdict=page_mismatch（截图整体停留非目标页：TabBar 仍在+目标页特征全缺） | 执行侧缺陷非 app 缺陷：先查脚本点击方式（禁止裸坐标——lint raw_coord_click 已前置拦截），换 click_sibling_image/guard_navigation 树相对导航重生成该用例脚本重跑（计入 4 轮额度）；判定聚合 page_mismatch_items 单列、剔出通过率分母，禁止把错页截图判 pass/fail（run-191002 教训：4 用例 16 项假绿） |
| 场景不可达 | 页面无输入框/无弹窗/单形态 | 保留实际能力与执行记录，由所选UX Skill按公开不适用契约判定；一多不得按缺图预先跳过检测项 |
| 环境受阻（blocked，v2.2.23） | execution_status=env_mismatch：形态错配（require_form 全败/E3 全量不符）/前台非被测应用（A9）/captures 空 | 不进分母单列；按 result 里 advice 补采后重跑（B4 折叠屏常见于物理折叠态，先确认展开） |
| 形态切换失败 | try_rotate 返回 False（应用锁方向/设备不支持） | require_form 抛 FormUnreachable → 用例 blocked（旧约定「该组捕获 skip 继续跑」已废弃——WARN 续跑产假数据）；在可达设备补测 |
| 用例级 error | 4 轮修复仍失败 | 不进分母，报告单列原因 |
| LLM 端点失败 | 判定调用异常（429/超时） | 按所选UX Skill约定处理重试；已有有效证据无需重跑设备操作 |

---

## 验证结论模板

执行完成后输出（写进最终回复或 `.onemulti/output/run-{时间戳}/execution-result-summary.md`）：

```
## 一多修改项验证结论（hypium 引擎）
- 执行环境：<设备清单（型号/角色/实际断点）>；<日期>；LLM: <model @ base_url>
- 总体（E4 口径）：生成 <generated> / 门禁跳过 <gated> / 环境受阻 <blocked> / 实执行 <executed>，其中通过 <passed>、失败 <failed>、跳过 <skipped>、error <n> 条 4 轮未修复、页面不符（导航未达·不计分母）<page_mismatch> 条
- 通过率：passed /（实执行判定项）× 100%（blocked/门禁跳过/error 不进分母——假失败口径已剔除；v2.2.63：interrupted/page_mismatch 同剔出，报告 INTEGRITY 断言以 verdicts 明细重算兜底）
- **判据合规率**：ADAPT 用例 <ok>/<total>（checkpoint-lint-report.json，降级机制同 v2.x）
- UX-HEALTH 分项统计：<每检测项 pass/fail/skip 计数 + 检出问题清单（问题类型+位置+截图引用）>
- 修改项达成度（逐 issue）：
  | issueId | 用例 | compliance | 结果 | 判定（达成/未达成/待验证/判据不合规/skip） |
- ID 补齐记录：<涉及页面/控件数/新增 ID 清单摘要>
- hypium 执行统计：<每用例脚本轮数、捕获点数、截图/布局树数量、执行耗时>
- 失败分析：<逐条 issues + 分类 + 建议处置>
```

**判定规则**：修改项「达成」= 其全部绑定用例在可达设备上通过；「未达成」= 判定 fail 的证据链成立；「待验证」= 全部绑定设备 skip；「判据不合规」= compliance=unknown 降级后不参与达成判定（同 v2.x）。

---

## 可选设计基准证据

需要与设计基准对比时，先读取所选UX Skill的公开输入契约，确认其支持方式，再按契约提供基准图和证据引用。不得假定 `baseline_image` 字段、首图插入顺序或内部提示词常量仍有效。不支持时明确报告契约缺口，不自行拼接模型请求。

---

## 混合栈工程适用性（H5/Flutter/RN，eval-v2 补充验证 2026-09-20）

**实测结论（H5/ArkWeb，EvalCalendar SettingH5 页实证）**：

| 环节 | 可行性 | 说明 |
|---|---|---|
| 原生→H5 入口操作 | ✅ | 入口控件在原生层，BY.text/BY.key 正常定位点击 |
| H5 页内操作 | ❌ 受限 | **ArkWeb 内容默认不向无障碍树暴露**——实测 dump 407 节点全是 Web 组件下方的原生页内容，H5 内容 0 节点；页内控件 BY 定位全部不可用，裸坐标被本 skill 禁止 |
| 布局树 dump | ❌ 不穿透 | 同上——**树是 Web 层之下的原生内容**，对判定反而是噪音 |
| 截图捕获 + LLM 视觉判定 | ✅ 完全可行 | 截图不依赖 a11y——H5 页画面完整，6 项 UX 检测的截图判定路径全部成立（「DOM 不完整是常态，截图兜底」原则对 H5 天然适配） |

**Flutter/RN（无本地样本，机制推断 + 官方口径）**：DevEco Testing 官方 FAQ 明确「仅支持 Stage 模型应用」——三方框架无官方测试承诺。Flutter OH 为自绘引擎（Semantics 桥接有条件生效）、RN OH 走原生渲染桥（a11y 映射较好）——两者预计「截图判定可行、树定位不可依赖」，待样本实证。

**执行与判定纪律**：
1. 用例涉及 H5 页（WebView/Web 组件承载）时，test_steps 只编排「原生入口点击 + H5 页截图捕获」，不编排 H5 页内控件操作（定位不可达会进修复循环空转）
2. 混合栈页面的布局树可能不含当前可见内容，须如实记录证据能力，并按所选UX Skill公开契约提供截图和可用布局；禁止把底层页面树当成目标页完整结构。
3. 混合栈工程的 ADAPT 判据应聚焦视觉层（拉伸/留白/截断——截图可判），不写依赖 DOM 数值的判据（如 bounds 交集类）

---

## 常见问题

| 问题 | 快速解决 |
|---|---|
| 设备未连接 | `hdc kill && hdc start`；模拟器重启 |
| hypium 未安装/版本低 | `pip install -U hypium`（需 ≥6.0.7，Python 3.10+） |
| 包未安装/ID 补齐后未重装 | python assets/hypium/app_meta.py --project-root <工程根> --sn <serial>（自动分流单装/目录整体装 + 共用包名复位 + 装后即验；见 eval-v2 经验 2） |
| install 报 9568267 already exist / 9568296 error bundle type | 评测集多工程共用 bundle 的残留/异型冲突——app_meta.py 自动 uninstall 复位重装；手动等效：hdc -t <serial> shell bm uninstall -n <bundle> 后重装（v2.2.41 修复：原 `uninstall` 命令非法会静默失败） |
| 多产物工程安装报 dependency 类失败 | HAP+HSP 共存（元服务/多模块）必须整体安装：bm install -p <设备目录>（app_meta.py dir 模式自动收齐 *-signed.hap/.hsp；跨包依赖 --dep 先装）；单装 entry HAP 必失败 |
| aa start 报 ability not installed | ability 名错或顶包——对照 app-meta.json（工程侧发现名）与 bm dump 设备侧真实 ability；重跑 app_meta.py 复位重装（EvalWeather 的 PhoneAbility 实证：非 EntryAbility 工程此前无诊断路径） |
| set_display_rotation 不生效 | 应用 orientation 锁定或设备不支持——按形态不可达 skip（try_rotate 已封装检测）；模拟器天生横屏时以实际形态为准（见经验 3） |
| 布局树 dump 失败 | 确认 uitest 服务正常（hdc shell uitest --start-daemon）；重试 |
| LLM 429/超时 | 按任务指定UX Skill的公开错误与重试约定处理；保留采集证据，无需因模型错误重跑设备操作 |
| 截图全黑/锁屏 | 设备侧 `power-shell setmode 602` 常亮 + `wake_up_display`（见经验 1）；Mac 侧 caffeinate |
| hvigorw 报 00303312/00303217 | SDK 版本目录不匹配——检查 DEVECO_SDK_HOME；不可修则走 BY.text 降级（见经验 4） |

---

*执行流程以本文件正文为准；历史变更见 CHANGELOG.md。*

### 从case生成Hypium模板实例
完成执行前状态规划、设备分配与case.json落盘后，对每例执行：
```sh
python assets/hypium/generate_case_script.py --case-dir <run-dir>/cases/<case-id> --meta <run-dir>/app-meta.json --sn <device-sn>
```
生成器复用script_template.py，安全填入包名、ability、设备和用例ID，不覆盖已有hypium_script.py。实例注释直接包含本例标题、前置条件、目标页、动作/检查点与判定项。AI只填写verify_preconditions（验证本例状态）、navigate（起点到目标页）、verify_target（目标页唯一可见锚点验证，失败停止）、scenarios（操作与成对证据捕获），保留公共启动、锚点凭据检查与收尾代码。仅目标即起点时navigate可明确注释后pass，禁止场景空实现。
填写后运行 `python assets/hypium/generate_case_script.py --check <hypium_script.py>`，再运行scenario_coverage_lint和实际设备调试。--check检查语法、待填充标记与目标页守卫执行顺序，不表示设备验证通过。未填写的NotImplementedError会在导入Hypium、连接设备之前阻止执行，不得通过删除保护而绕过填写。

执行顺序使用设备当前实测状态规划，不能固定首次启动优先。已登录先执行已登录/不限用例，再确认重置；未登录先执行未登录/不限；首次启动才优先引导。使用 `execution_plan.py --run-dir <run-dir> --current-state <firstLaunch|anonymous|loggedIn>`，按输出prepare_actions建立状态，未确认的重置/登录不得执行。未知状态先观察；执行失败/用户拒绝时记录前置未满足，重新观察后调整未执行部分，禁止按预期状态盲目继续。

### 执行准确性与完成门禁
- 起始锚点选固定首屏、非轮播、非异步内容。Runner冷启动后用require_visible基于树验证唯一可见；不是只调用find_component。无法确定可见性即失败，禁止以滚动内容充当稳定启动标记。
- 业务动态前置条件由源码和用例确定，写入case.json的businessPreconditions，并在脚本中建立、用runner.require_condition验证。例如先选择今天、确认添加入口，再测计划页；不能无限重试或修改用例预期掩盖前置失败。
- 弹层用case.json的targetScope声明唯一容器定位（key/text）。使用require_visible(locator, scope=targetScope)、click_in_scope及capture(..., scope=targetScope)。作用域外的底层文本不能用于否定弹层身份；重名且无法安全定位时停止，不猜坐标。滑动必须确认目标容器确实可滚动，非滚动弹层不得套用全页滚动。
- 生成脚本自动记录execution-receipt.json；每轮清理旧回执，失败不能打印CASE_DONE。每例判定后运行 `python assets/hypium/execution_audit.py --run-dir <run-dir>` 更新execution-audit.json。
- 最终报告前必须运行相同命令加 `--require-complete`：按计划逐例核对终态、实际成对截图/布局树、全部判定项及本轮结果新鲜度。非零退出不能声称全部执行判定完成；可生成部分报告并明确待跑/待判定/失败/受阻。统计token与耗时的历史重跑归档另行处理，不以此门禁宣称已解决。
