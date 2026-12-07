# Adapt 按断点覆盖与设备分配

本分支只执行 Adapt。先确定验证义务，再分配设备，最后写 case；不再将 targetForms 机械展开成每种设备一例。

## Agent 与脚本的边界

按 `verification` 的每条检查展开，禁止 Agent 自行只选一个形态或断点。先运行：

```text
python <skill>/assets/hypium/verification_plan.py --decisions <工程>/.onemulti/decisions.json --output <run>/coverage-requirements.json
```

指定 Issue 范围时追加 `--issue-ids I1 I2`，未指定测试全部。该脚本只读取原 decisions，不修改工程或操作设备。

- `verification[].form` 必须为 phone/foldable/tablet，是该检查点形态范围的依据，不用 issue.targetForms 覆盖。
- 条目内 `status`/`reason` 是开发侧结果跟踪字段，展开时忽略，不进入检查目标。旧字段 `verificationPlan` 已退役（v2.2.152）：在场即报错，由开发侧以 `verification` 重发，不兼容读取。
- 未指定 `breakpoint` 或 `breakpoints`：展开该 form 在设备表中的全部断点。目前 phone=SM、foldable=SM/MD/LG、tablet=MD/LG；新增明确表项可扩展范围。
- 指定 `breakpoint: "lg"` 或 `breakpoints: ["md","lg"]`：只生成指定断点，即使超出默认形态范围也不偷偷扩大、替换或删除；无匹配设备时记录 unavailable。两个字段不能同时使用，空列表、null、未知值报错。
- form 是覆盖范围，不默认是物理设备硬约束。三折叠可以承担 phone 的 SM 和 tablet 的 MD/LG；真正限定设备/型号/方向/折叠状态时保留 deviceConstraint、orientation、foldState、entryTiming。
- 相同 Issue 下相同检查点、相同路由和相同断点/状态约束才去重。脚本生成 checkKey，原始 verifications 完整保留；不同 check、checkId 或 routeId 不能仅因断点相同合掉。required 中 checkKey 等约束原样进入 case.verifyStates，AI 根据原始 check 编写 test_steps、expected_result、detectionItems，不改检查含义。
- 每个独立目标生成一个 case；没有目标设备也不能删掉目标。不同 Issue 独立保留 issueId，执行时可以同页面合组。
- 条目内 verifyStates 可表达显式状态与前后序列；子状态有断点时优先使用，但不能超出父条目的显式断点范围。前后对比序列需要明确各状态断点及 sequenceId/sequenceOrder，不猜测序列展开，仍由同一设备完成。
- 非空 verification 优先：缺失 form/check 或格式错误时报错，不用 targetForms 掩盖错误，不叠加 targetForms 扩大范围。
- verification 缺失、null 或 [] 时才回退：按 issue.targetForms 的每种形态展开；使用 problem、proposal、expected_result/expectedResult 构造待验证检查，不预设修复已通过。Issue 层显式 breakpoint/breakpoints、方向、折叠、设备约束、verifyStates、路由继续保留，同样遵循“未指定断点展开全部，指定则仅测指定”。
- 回退时没有有效 targetForms 或没有问题/修复/预期描述，明确报错；targetForms 必须为非空 phone/foldable/tablet 数组。空字符串、对象、布尔值等 verification 是格式错误，不能当作缺失。
- 输出 verificationSource 标明 verification 或 targetForms，target.source 指向原始来源，原 decisions 不变。verifications 在回退模式中记录脚本构造的有效检查，供 AI 编写执行操作和检测提示词；检查含义不能自行缩减。

脚本生成完整覆盖目标后，再运行 issue_coverage.py 根据设备探测清单分配。AI 读取源码/路由是为了设计实际操作和判据，不能凭源码“似乎相同”取消未显式指定断点时的全断点展开。

## 输入示例

`coverage-requirements.json`：

```json
{
  "issues": [{
    "issueId": "ISSUE-01",
    "targets": [
      {"id":"phone-sm", "breakpoint":"sm", "sourceForms":["phone"], "source":"issues[0].verification", "requirement":"sm 下商品列表单列"},
      {"id":"fold-sm", "breakpoint":"sm", "sourceForms":["foldable"], "source":"issues[0].verification", "requirement":"sm 下商品列表单列"},
      {"id":"fold-md", "breakpoint":"md", "sourceForms":["foldable"], "source":"issues[0].verification", "requirement":"md 下商品列表双列"}
    ]
  }]
}
```

只有验证语义确实相同才使用相同约束；如果同断点下检查不同业务内容，补 `checkKey` 区分。脚本忽略 source/requirement/sourceForms 的文字差异，只对同 issue 下其余约束完全相同的目标去重。不得利用文字差异隐含本应结构化的操作时刻或前置状态区别。

`coverage-devices.json` 由脚本生成，Agent 不手写 states：

```text
python <skill>/assets/hypium/device_capabilities.py --sn <授权SN...> --output <run>/coverage-devices.json
```

独立手动使用时可省略 --sn，列出全部在线设备；任务内必须传授权 SN。命令只读取产品名及硬件型号，不旋转、折叠或操作应用。按 references/device-registry.json 的 breakpoint_models 精确匹配（不凭产品家族或当前窗口猜测），输出保持 devices[].sn/form/foldFamily/states 的原分配接口，states[].breakpoint/foldState/orientation/basis 可直接交给 issue_coverage.py。deviceType 仅使用 phone/foldable/tablet；兼容旧接口的 form 与 deviceType 保持一致。三折叠使用 deviceType=foldable、foldFamily=trifold，阔折 wide、普通折叠 standard；分配优先级仍保留三折优先。旧输入 form=trifold 继续兼容，但新探测不再生成。verification=candidate 表示表中能力，不是本次已切换成功。profileMatched=false、status=unmatched/identity_conflict/probe_failed 时 states 为空，先记录未匹配/探测失败原因，不称为设备不支持。

每条 state 就是一种进入候选，方向/形态相同断点可有多个候选，执行时依序尝试匹配目标约束的候选，实际采证仍需读回窗口 vp 和形态。切换失败独立记录，不删除表中 LG 等能力。不要绕过目标明确方向要求。

--output 同时生成 coverage-devices-registry.json，将精确匹配型号的控制配置绑定当前 SN，源注册表不变。用输出的 deviceRegistryPath 初始化 Python Hypium 公共运行库的 device_registry_path；切换用 set_fold_state(foldState)，旋转用 try_rotate（按其公开接口映射方向），并读回确认。不得直接猜 hidumper 命令。未匹配设备不会生成控制配置。

以下为旧接口结构示例（实际清单只使用脚本输出，不复制示例作为设备能力）：

```json
{"devices":[
  {"sn":"phone-actual-sn", "form":"phone", "states":[{"breakpoint":"sm", "orientation":"portrait", "basis":"本次探测及设备矩阵"}]},
  {"sn":"fold-actual-sn", "form":"foldable", "foldFamily":"wide", "states":[
    {"breakpoint":"sm", "foldState":"folded", "orientation":"portrait", "basis":"本次探测及设备矩阵"},
    {"breakpoint":"md", "foldState":"expanded", "orientation":"portrait", "basis":"本次探测及设备矩阵"},
    {"breakpoint":"lg", "foldState":"expanded", "orientation":"landscape", "basis":"本次探测及设备矩阵"}
  ]}
]}
```

执行现有 case 生成之前的分配命令：

```text
python <skill>/assets/hypium/issue_coverage.py --requirements <run>/coverage-requirements.json --devices <run>/coverage-devices.json --output <run>/coverage-plan.json
```

同 issue 内优先选择覆盖最多不同验证目标的设备，尽量集中执行；平局按三折、阔折、普通折叠、平板、直板的顺序，再按 SN 保持确定性。这是贪心分配，不宣称对所有设备组合都得到数学上最少的设备数。无匹配能力明确列入 unavailable，不降级为其他断点。不同 issue 不合并，结果继续分别关联原 issue。

上例 phone-sm 与 fold-sm 合并为一个 sm 验证目标；sm/md 均安排在 fold-actual-sn，但输出两个独立 assignment，分别生成 sm、md 两个 case，不再额外生成 phone-sm case。同设备执行不等于合并 case。

## 从分配结果写 case

每个 assignment 对应一个独立 case。普通目标每条 assignment.states 恰好一项，按 issue＋断点＋必要状态约束命名（例如 ISSUE-01-sm、ISSUE-01-md）；同断点有方向/设备特有条件时补相应后缀，保证唯一。禁止按 issue＋SN 将多个 assignment 再合并成一个 case。保留 `issueId`，`form` 表示实际执行设备类型；原影响范围另存 `sourceTargetForms`，不能将 foldable 实例标成 phone。

assignment.states 原样对应本例 verifyStates；普通 case 一项，仅前后对比序列 case 多项：

- `coverageTargetIds` 复制 targetIds，合并来源仍逐项可追溯；
- 完整复制 required 中的 breakpoint、方向、形态、序列及操作时刻等约束（deviceConstraint 是分配约束，无需写进状态）；
- 根据 deviceState 记录实际候选切换方式，补充原有 entryTiming、source、requirement 等执行信息；不能用候选方向替代原始验证要求；
- captures.json 的每组证据仍写 state_id、所需状态、实际状态及窗口宽度；普通 case 的截图、布局、result.json、状态和用量独立保存；不把另一个 case 的通过算成本例通过。

前后对比需要同一个 sequenceId 和唯一整数 sequenceOrder。脚本只将同一序列的状态保留在一个 assignment，按顺序执行；无一台设备能完整覆盖时整段列为 unavailable，不拆到不同设备。不能仅为减少 case 数而把互相独立的断点标成同一 sequence。

同设备、同页面、兼容前置条件的独立 cases 仍由现有 execution-plan 分在同组，一次导航后依次采证、判定；不要求每例重新进入页面。分组不合并 case 身份和结果。

unavailable 目标同样保留独立 case（前后序列保留完整序列），executionBinding.status=unavailable，省略 SN，在 verifyStates.coverageTargetIds 关联原目标，说明无法覆盖的断点/约束。不能静默删除。

随后沿用 issue_execution_plan.py 同时生成索引与执行计划。它在 coverage-plan.json 存在时检查设备绑定、目标关联、状态约束和重复/遗漏目标，并把覆盖计划指纹固定到执行计划中；refresh-index 与 next-group 也检查，不能运行中悄悄改分配。旧 run 没有覆盖计划时仍沿用原有契约，不修改历史任务。

脚本校验的是计划一致性，无法替代真实设备执行与采证。要求某断点而现场无法达到时记录无法验证，不用另一个断点冒充。

### 调用方指定 Issue 范围

`coverage-requirements.json` 的 issues 仅包含调用方选中的原始 issues；未指定 issueIds 时包含全部。先精确校验请求 ID，未知 ID 直接报错，不传入覆盖规划。issue_coverage.py 仅规划输入目标，不负责从 decisions.json 猜测或扩充测试范围；未选中的 issue 不加入 unavailable。


## 手动按设备形态分配断点

```text
python <skill>/assets/hypium/device_capabilities.py --forms phone foldable tablet --sn <授权SN...> --output <run>/coverage-devices.json
```

保留原 devices 清单，额外输出 allocation，包含 requestedForms、requiredBreakpoints、assignments、unavailable。--forms 只限定要覆盖的断点范围，不强制使用相同类型设备：phone 的 SM 可以由三折叠覆盖。断点范围取设备表 breakpoint_form_scope 加对应类型各型号的断点并集（目前 phone=SM、foldable=SM/MD/LG、tablet=MD/LG；新增明确支持 XL 的平板表项会自动纳入）。未知型号或失败设备不参与分配，缺失断点显式写 unavailable，不生成假进入方式。

复用 issue_coverage 的确定性贪心分配：每个断点一次；优先单机覆盖更多所需断点，平局依次三折、阔折、普通折叠、平板、直板，再按 SN。一台不够再补其他设备。不宣称数学上的全局最优。MD 优先 expanded 竖屏，其次其他竖屏候选；LG 优先横屏。每项给出 device_sn、deviceType、foldFamily、product、breakpoint、entry、entryCandidates 和依据。所有进入方式仍是表中候选，不代表本次已实际切换。

已验证断点由调用方显式提供 `--covered-breakpoints sm md`，本次只分配剩余所需断点，输出 alreadyCoveredBreakpoints。脚本不从历史任务猜测覆盖情况；只有相同应用、页面、版本及检查条件的有效历史结果才能复用，不能拿不同页面已测 SM 跳过本页 SM。

不传 --output 时全部打印到终端；传 --output 时仍打印，同时写文件。任务中继续必须传授权 --sn，不得把其他在线设备纳入分配。--forms 不覆盖 issue 中明确的设备/方向/折叠约束，带硬约束的正式 Issue 仍走 coverage-requirements.json 的完整规划接口。
