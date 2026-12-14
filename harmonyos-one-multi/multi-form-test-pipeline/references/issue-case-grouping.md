# Cases 与脚本分组

**路径基准**：必须由 `python <skill>/assets/hypium/new_run.py --project-root <被测工程绝对路径>` 创建本次 run。本文所有 `<run>` / run 下路径均指该脚本 stdout 返回的绝对路径：`<被测工程>/.onemulti/output/run-<时间戳>/`。不是工程根 `output/`，也不是 Skill 目录。所有 case、截图、布局树、设备资料、索引、计划与报告都在这个 run 下。新分组命令会拒绝不符合该目录结构的 --run-dir。

## 职责与输入

Agent 先核对调用方可选 issueIds（未指定时为全部），仅读取范围内 issues 作为测试目标；再读 route-map、必要源码及本任务设备探测结果，按 [Adapt 断点覆盖](issue-breakpoint-coverage.md) 先由 verification_plan.py 从 verification.form 生成完整 coverage-requirements.json，verification 缺失/null/[] 时回退 issue.targetForms，已填写但错误不回退（无显式断点则展开该 form 所有断点，有则仅测指定断点），再运行 issue_coverage.py 生成 coverage-plan.json，最后写完所有 Adapt case.json。不按 targetForms 机械拆例，源影响设备类型保留 sourceTargetForms。一个普通 case 对应一个独立断点/必要状态目标并绑定实际设备，sm/md/lg 分别建例，证据、状态和结果相互独立。仅不可分割的前后对比序列可含多个状态；同设备同页面的独立 cases 仍可共享访问组。各例保留原 issueId。用例定义不再先写另一套逻辑用例；02-test-cases.json 是兼容报告的索引，身份与 case.json 一致。

Agent 识别页面语义，脚本不能从路由名称、标题或布局自动判定两个页面相同。MainEntry 外层导航和 HomePage 首页内容可在源码确认后指向同一页面身份；社区的问答与话题即使外层路由相同也属于不同目标状态，应使用不同身份。pageIdentity.sourcePath + state 代表“实际页面＋目标内容状态”，不只是组件名。

## 执行实例示例

以下字段补充到原有 case.json，title、form、test_steps、expected_result、capturePoints、detectionItems 等判定输入继续保留，不由分组脚本生成或重写。

```json
{
  "id": "ADAPT-B02-001-F-01",
  "caseId": "ADAPT-B02-001-F-01",
  "issueId": "B02-001",
  "page": "首页",
  "routeId": "R-B02-HOME",
  "form": "foldable",
  "device_sn": "任务实际授权SN",
  "pageIdentity": {
    "sourcePath": "features/home/src/main/ets/pages/HomePage.ets",
    "state": "home"
  },
  "preconditions": {
    "startAnchor": {"type": "home", "text": "首页"},
    "loginState": "any"
  },
  "businessPreconditions": [],
  "executionConstraints": {
    "isolated": false,
    "basis": "检查不破坏页面内容态；所需横竖屏可原地切换且保持目标页"
  },
  "verifyStates": [
    {"id": "md-portrait", "entryTiming": "on_page", "orientation": "portrait", "breakpoint": "md", "coverageTargetIds": ["md-portrait"]}
  ]
}
```

上例仅展示 md 独立 case；lg 必须另写一个 caseId 和目录，不能追加到该例 verifyStates。两例可通过相同 pageIdentity/preconditions 进入同一个页面访问组。

- sourcePath 填实际目标页面源码相对路径，state 只表示必要的 Tab/内容状态，无子状态写空串。不要用外壳组件、任意昵称或 issue 标题作为页面身份。
- preconditions.loginState 显式填写 any / anonymous / loggedIn。不能由页面有登录入口推断必须登录。前置条件保留用于执行检查；缺省空数据条件仅表示本例没有业务数据限制，不能漏掉实际必要条件。
- startAnchor 带 home/login/onboarding 与真实可观察 key/text。普通登录页若从首页导航到达，锚点仍为 home。
- isolated 默认 false；明确存在不可共用访问的冲突时才设 true，并写明依据。操作消费引导、修改登录或数据、无法恢复内容态，或者跨多个目标页时设 true，独立执行；在 test_steps/capturePoints 写清实际顺序。启动页与广告页不能仅拼接页面名伪装成一个普通页面；确需连续观察同一启动序列时作为明确的独立多页面用例，不参与单页合组。不要为合组改写原 issue 的检查范围。
- verifyStates 非空，按原要求顺序填写。没有特定形态也写一个 id=current、entryTiming=on_page 的当前态，不编造断点。entryTiming 必须明确；before_navigation 会使该 case 独立成组，每个相应状态从锚点重新导航。即使独立成组也不能只进入一次后随意切换。
- 没有匹配设备的目标仍保留 case，省略 device_sn，填写 executionBinding={"status":"unavailable","reason":"具体缺少的授权设备"}。这不是可执行实例，不进入 groups；仍出现在计划 cases/unavailableCases，并按设备跳过规则保存独立最终记录。忘填 SN 不会自动变成跳过。

## 生成命令与设备状态

环境准备阶段在 run 下保存授权设备清单，完整设备探测资料另存，不复制进每个 case。供分组使用的最小结构：

```json
{"devices":[{"sn":"任务实际授权SN","loginState":"anonymous"}]}
```

loginState 来自环境准备的实测 anonymous/loggedIn；无法确认可填 unknown，但计划会标记 requires_state_observation=true，执行前必须补充观察并重新生成未执行计划。脚本不连接或自动选择其他设备。该清单的设备必须来自任务授权，不能由 Agent 为消除校验错误追加设备。

```sh
python <本任务skill>/assets/hypium/issue_execution_plan.py --run-dir <run> --devices <run>/devices/planning-devices.json
```

脚本读取 cases/*/case.json，以 caseId 字典序稳定处理；只对 Adapt case 建访问计划；已生成的 healthEvidenceSet case 由 Health 协议校验，不重复导航。所有校验通过后，同时生成 02-test-cases.json 与 execution-plan.json：索引保留所有 Adapt（包括无设备目标）的完整 case 定义，uxHealthTestCases 收录采证后由脚本生成的独立 Health cases；计划只对 Adapt 分组。Agent 不维护第二份索引。每个文件原子替换，计划最后发布；普通写入失败回滚索引，避免遗留不匹配输出。存在计划则拒绝覆盖。不得对运行中目录重跑覆盖；调整计划前保留原计划/进度，停止执行安排并记录原因，只为尚未执行部分重新安排，原探索预算及已完成结果不清零。

## 索引刷新

非分组字段变更后可运行 `issue_execution_plan.py --run-dir <run> --refresh-index`，仅同步 Adapt 索引，保持计划内容及修改时间不变。

脚本核对 Adapt 用例集合及分组字段指纹：设备、页面身份、路由、锚点、前置/数据条件、状态要求和共享约束。新增/删除 Adapt 或这些字段变化时拒绝仅刷新索引，先明确调整执行安排，不能让旧计划悄悄失效。标题和判定提示等非分组字段允许按 case 定义同步到索引；不读取 result 或伪造结果。

同一 run 的写入用独占锁防止并发互相覆盖；进程被强制结束遗留 .issue-plan.lock 时，先确认无写入进程、核对两个 JSON 与 case 定义后清理锁，不把锁文件存在当作成功。case.json 归档完毕后再调用命令，不能一边重写 case 一边刷新索引。

## 分组与排序

1. 校验身份、目录、issueId、授权 SN、页面依据、锚点、登录条件、状态 ID 与顺序。缺字段/冲突时报错，Agent 修正 case 后重试，不手改生成计划以绕过校验。
2. 按设备 SN＋pageIdentity.sourcePath＋state 分组；明确 anonymous/loggedIn 冲突例外拆组，any 优先加入设备当前实测登录态兼容组但不推断设备已登录。锚点和自然语言数据说明不是默认分组键。不同断点可共享访问，但保留各 case 原始状态顺序，不按断点打乱检查。
3. isolated=true 或任一 before_navigation 状态的 case 独立成组，不拆散该 case 的前后对比结果。
4. 每台设备当前状态兼容的非重装组优先；其他登录前置组随后；onboarding 重装组最后。各优先级内按首次出现顺序稳定排列。排序不意味着自动登录/退出；遇缺失前置状态按协议记录阻塞，不能重复碰运气。
5. groups 记录 caseIds、routeIds、checks(caseId/stateId/requiredState)、groupingReason 与 memberBasis。cases 提供每例 groupId 或 unavailable 状态，全部 Adapt 用例恰好出现一次。每组采证、判定、接入完成后才开始下一组，结果始终按 case 独立保存。

脚本验证的是输入契约与归并一致性，不能证明 Agent 填写的页面身份、共享安全性或登录事实正确。执行时仍核对落点与状态；发现语义错误先修正定义并留痕，不强行按错误计划采集。

## 按组领取与判定门禁

执行起始及每组结束，调用：

```sh
python <本任务skill>/assets/hypium/issue_execution_plan.py --run-dir <run> --next-group
```

只执行返回的首个未闭环组。若该组已有截图/布局和 executed 回执，pending 原因为缺少判定，则先完成该组 ux-judge 与结果接入；不重复采集，更不能直接开始后续组。每组的判定完成前不得写跨组批量采证脚本。

需要进入指定组时：

```sh
python <本任务skill>/assets/hypium/issue_execution_plan.py --run-dir <run> --check-group G002
```

如果 G001 尚无完整判定，命令失败并列出缺项，不能忽略退出码继续导航。门禁只读，不修改计划、回执或结果。UX 结果按现有公开 validate_result 校验 schema、case 身份、计数与判定状态，并要求覆盖本 case 的 detectionItems，执行回执有效且判定不早于本轮采证。失败或 skip 需要明确执行侧状态、原因及匹配回执；只有 executed、空结果或部分判定不能过门禁。公开格式中的 blocked/interrupted 是明确的判定受阻终态，保留其失败原因，不冒充 UX 通过。

门禁不能拦截 Agent 绕过入口直接调用公共设备接口；若需要物理强制调度，需要进一步接管设备操作入口。本模式要求 Agent 以此命令为唯一取组入口。

UX 正常 fail 还需完成 issue-driven-workflow.md 的轻量复核，写入 result.json.execution_review.items。confirmed_fail/uncertain 保留 fail；数据不足导致 skip 时必须保存 ux-judge-result.json 原文、具体前提/实际数据/排除项及证据，门禁核对这些执行侧记录。空备注、跳过原失败项或手改 pass 均不能过门禁。

当前组的就绪 cases 逐例经 subagent 判定编排闭环（v2.2.148：判定模型 = 平台当前模型）：逐例 `ux_result_import.py --case-dir <case目录> --mark-judging`（入口校验采证回执与无本轮已判结果、标记判定中；组闭环门禁仍在 --next-group 取组时校验当前组完整判定）→ ux-judge `--emit-jobs` 组包 → 当前 Agent 派发平台 subagent（多模）答题 → `--ingest-answers` 校验落盘 → `--case-dir --result` 接入；subagent 逐 case 串行，独立结果接入和轻量复核；完成闭环后再 --next-group。

## 内部共享采证单元

同一次计划生成同时输出每组 executionUnits。每个单元保留 primaryCaseId、caseIds、完整采集计划和目标状态；只有 test_steps、capturePoints、healthEvidence、状态与执行前提均完全相同才共享，缺计划不猜测合并。不同 issue 的判据仍分别保留，不能合并原始 Case。

执行主 Case 后运行 `shared_execution.py --run-dir <run> --unit <ID>`，脚本校验捕获与完整计划一致后分发截图、布局树和真实执行回执，拒绝覆盖结果或不同证据。再调用组内判定包装器分别判定原始 Cases。采证、分组和索引只有一套计划，对外仍是原始 case.json 与独立结果。
