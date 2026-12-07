# Issue 直接验证实验

本协议的完整设计流程用于 Issue 验证。收到 `mode=regression` 或用户明确指定历史 run 与 Case ID 时，先按 [Case 回归协议](regression.md) 准备新 run 和计划，不重新设计 Cases。收到 `mode=new_device` 或明确要求新增设备补测时，先按 [新增设备补测协议](new-device.md) 由脚本计算覆盖差集并准备新实例。后续复用本协议的组执行、判定、复核和报告规则。仅允许读取调用方明确指定的来源及覆盖历史，不能扩大到其他 run。


**路径基准**：必须由 `python <skill>/assets/hypium/new_run.py --project-root <被测工程绝对路径>` 创建本次 run。本文所有 `<run>` / run 下路径均指该脚本 stdout 返回的绝对路径：`<被测工程>/.onemulti/output/run-<时间戳>/`。不是工程根 `output/`，也不是 Skill 目录。所有 case、截图、布局树、设备资料、索引、计划与报告都在这个 run 下。新分组命令会拒绝不符合该目录结构的 --run-dir。

本文件与当前 SKILL.md 是实验分支的执行协议。旧 stage1/2/3 文档、Hypium 模板、登录门禁与脚本审计器不作为本模式的执行要求。

## 按需环境准备

环境准备复用当前上下文中已完成且仍有效的源码理解、构建和部署，只补缺失或失效项，不要求重新通读源码、编译、安装或启动。复用成功构建须确认对应当前源码且之后未变更；复用部署须有依据确认指定设备上的目标版本，信息不足时进行必要检查。只复用当前任务或调用方连续开发上下文允许使用的信息，不跨任务读取历史 run。

准备阶段只按需理解构建、入口及实际启动状态，不提前研究完整用例、导航和报告实现。保留必要的依赖、授权设备及应用状态确认（判定模型 = 平台当前模型，无配置可备）。`00-environment-prep.json` 区分本次实际执行与复用内容，简记依据和实际状态；复用不要求伪造本次构建/安装命令及成功日志。条件满足后按现有协议提交完成，耗时仅属于本次准备。后续补 ID 等源码变化仍按需重新构建部署。

run 创建到报告终结期间不修改被测工程业务源码；发现 confirmed fail 只完成本 run 并交还结果，修复由调用方以新 run 复验（身份裁决与实证见 SKILL.md「测试职责边界」节，v2.2.153；run-20261028-215315 实证回灌）。

## 可选 Issue 范围

调用方可通过 `issueIds` 数组或明确的自然语言指定 decisions.json 中一个或多个 issue ID；未提供或空数组表示全部 issues。按原始 ID 精确匹配并去重，重复 ID 不重复建例；不得按标题、前缀或模糊相似度猜测。非数组、空白/非字符串 ID 或未知 ID 应在规划和设备执行前报告具体错误，不静默忽略、不回退全量，也不执行已匹配的部分来掩盖错误。

确定范围后，只为所选 issues 提取覆盖目标、生成 coverage-requirements.json、coverage-plan.json、cases 和执行计划，并仅执行这些 cases。route-map 和源码仍可按导航需要读取，不得因此扩展测试范围。不得删除或改写原 decisions.json；未选择的 issues 不生成 skip/blocked case，不算漏检或未执行。

绑定输入 `test-input.json`（契约 `onemulti.test-input/v1`，测试侧定义）在场且合法时优先于上述调用方规则：`<run>/workflow-input/test-input.json` 由开发流程在绑定时刻写入，范围锁死为其 `issueIds`，issues 与路由改按其 `decisions`/`routeMap` 地址（相对工程根）读取；调用方 `issueIds` 只能对其收窄，超出报错。缺失或不正确（schema 错、issueIds 空或重复、地址解析失败、ID 在 decisions 中找不到）一律走本节根级现状路，行为零变化。

在现有 execution-result-summary.md 中记录调用方请求、实际选中的原始 ID 和范围内覆盖结果；报告及本次真实问题对比只评价所选 issues，明确为部分范围测试，不宣称全量已验证。平台外层审核若仍按全部 issues 计算，应明确提示范围不一致，不以所选结果冒充全量召回率。

## 计划与拆分

读取本工程 `.onemulti/decisions.json` 和 `.onemulti/output/route-map.json`，不读取历史 run；`<run>/workflow-input/test-input.json` 在场且合法时改为按其 issueIds 锁定范围并读取其 `decisions`/`routeMap` 地址指向的文件，缺失或不正确时按本句现状执行。保留原始 issue ID 与 page/routeId，不用标题相似度合并不同页面。先按调用方 issueIds 确定范围；依据 [Adapt 断点覆盖](issue-breakpoint-coverage.md) 仅提取范围内 issue 的断点与硬约束，运行 issue_coverage.py 去重和分配授权设备，再按 issue × 独立断点/必要状态目标建立 ADAPT case，并绑定实际设备；不按 targetForms 机械扇出，也不将 sm/md/lg 塞进一个 case。需要比较前后变化的完整检查保留为一个序列 case。无匹配设备的目标保留明确 unavailable 记录。只生成 Adapt case；默认不追加 Health，用户明确要求（“需要 Health”“做健康检查”“Adapt＋Health”）时按 [附加 Health 协议](supplementary-health.md) 复用已有证据生成去重后的独立 Health case，平台指定仅 ADAPT 时也不追加；未追加时不填写 healthEvidence、不调用追加脚本，未执行的 Health 不计跳过或失败。AI 不手写 Health case、不为 Health 操作设备；开启时全部 Adapt 终态闭环后由 health_batch.py 一次生成并判定，未开启时以 --disabled 记录；不逐组生成。

先完成所有执行实例 case.json，再调用 [Cases 与脚本分组](issue-case-grouping.md) 中的 issue_execution_plan.py 同时生成 02-test-cases.json 和 execution-plan.json。Agent 负责实际设备绑定、统一页面语义及前置条件，脚本负责校验、确定性分组和排序；不手写 groups。02-test-cases.json 只索引 case，不另维护一份可冲突的逻辑用例定义。

同设备、同一目标页面源码路径与必要内容状态组成访问组；明确冲突通过 isolated 隔离；不同源码组件只有源码/路由证明处于同一实际页面状态时才可使用相同 pageIdentity。不同 Tab、搜索参数或内容状态不得因外层路由相同而合并。any 优先加入设备当前实测登录态兼容组，但不能推断设备登录事实；anonymous 与 loggedIn 冲突拆开。组内允许的形态切换保留完整顺序；导航前设置形态或无法共享访问的 case 独立执行。脚本不改变检查要求、issue 关联和用例独立结果。

### Issue 的设备状态要求必须完整传递

targetForms 保留原影响设备范围，不再直接决定设备拆分。普通布局问题可以由能覆盖所需断点的其他类型设备验证；明确的设备类型/型号、折叠行为、方向等硬约束必须完整保留。原始 issue 的 verification[].form 由 verification_plan.py 直接展开；verification 缺失/null/[] 时才按 issue.targetForms 回退并从问题与修复描述生成检查，已填写但格式错误不回退；未指定 breakpoint/breakpoints 则展开 form 的全部断点，已指定则仅测指定断点，不得只测设备当前断点。读取 verifyStates（存在时）及其他明确状态说明；保留原始要求及其字段路径。不能假定每个工程使用同一状态字段，也不能只复制 targetForms 后忽略验证要求中的方向或操作顺序。

每个普通 case 的 verifyStates 数组只记录一个独立断点/状态目标；仅同一不可分割的前后对比序列可含多个状态，填写相同 sequenceId 与递增 sequenceOrder。每项包含唯一 id、来源 source、原始要求 requirement、必要的 orientation、foldState、breakpoint，以及 entryTiming（before_navigation 或 on_page）。orientation 使用 portrait/landscape；foldState 使用本任务设备表与公共接口能够表达的真实状态，尤其三折叠不能仅写“展开”代替具体档位。不适用/未指定的条件不编造，冲突或无法映射时明确记录该状态无法验证，不自动放宽要求。entryTiming 依据 route-map、源码及实测决定，未确定时先核查，不能为合组擅自指定 on_page。

例如同一 issue 要求展开竖屏 md 和展开横屏 lg：分别生成两个 case，各保留一个 verifyStates；只在确认页面支持原地旋转且不会丢失目标状态时放在同一执行组。issue 明确要求从折叠到展开、横竖屏前后对比时，保留其状态顺序与前后证据，不为减少切换而打乱。断点不能代替方向：达到 md 不代表已经满足要求的竖屏。

execution-plan 每组增加有序 checks，逐项关联 caseId、stateId、所需状态及检查操作；plannedBreakpoints 仅作摘要，不能代替完整状态计划。允许在组内切换形态，但以下情况拆组：状态必须在导航前设置；旋转/折叠会触发重启或不同路由；切换后丢失目标页/测试数据；检查间状态无法兼容。意外发现组不能安全连续执行时，更新计划并保留拆分原因，不改原 case/issue 关联，也不重领探索预算。

对每项状态先调用公共设备操作接口设置，再读回实际折叠状态、旋转状态及窗口宽度，并确认目标页仍正确，最后采证。captures.json 的对应捕获记录同时保留 state_id、所需状态和实际状态/宽度；回执记录失败原因。相同截图只有在设备状态与操作时刻确实相同且满足两项要求时才能复用，不能以竖屏截图代替横屏证据。ux-judge 的自定义判据和证据引用明确区分各状态。

同一前后对比序列 case 包含多个 verifyStates 时，全部要求状态都有有效证据及判定才能宣称该 case 验证完成；部分不可达/无法验证时明确列出未覆盖状态，不仅凭其他状态通过就认定整个 issue 已验证。只有数据不足等满足既定整例 skip 条件时才整例跳过，不把应用锁方向或布局缺陷归为数据不足。

## 起始锚点与设备内排序

锚点是满足本例登录状态后，重新启动能够稳定到达的起点，不是任意目标页面。每个 case.json 的 preconditions 仅保留 startAnchor 与必要状态条件，不生成 firstLaunch 或 availableStartAnchors。登录状态 loginState 枚举 any / anonymous / loggedIn，默认 any；仅 issue 的验证要求明确依赖登录状态时限定，不能从应用具有登录功能推断必须登录。

```json
{
  "caseId": "ADAPT-ISSUE01-FOLD-01",
  "id": "ADAPT-ISSUE01-FOLD-01",
  "issueId": "ISSUE01",
  "page": "商品详情页",
  "routeId": "product-detail",
  "form": "foldable",
  "device_sn": "本任务实际授权SN",
  "pageIdentity": {"sourcePath": "features/product/pages/Detail.ets", "state": ""},
  "preconditions": {
    "startAnchor": {"type": "home", "text": "首页"},
    "loginState": "any"
  },
  "executionConstraints": {"isolated": false, "basis": "页面与内容态可保持"},
  "verifyStates": [{"id": "current", "entryTiming": "on_page"}]
}
```

示例标识仅作结构演示。实际 issueId 来自 decisions，routeId 来自 route-map；缺少路由 ID 时保留真实页面路径并记录缺失，不编造 ID 或仅凭标题近似合并。锚点 type 为 home / login / onboarding，必须带实际可观察的唯一 key 或 text；现有定位不足时按定位准备规则补 ID。生成时声明依据，执行时用当前画面确认唯一可见，不能提前批量导航验收。

- home：首页为启动落点。停止应用再启动，确认首页及登录条件。
- login：登录页为启动落点。停止应用再启动，确认登录页；如果登录页需要从首页点击进入，起始锚点仍为 home，登录页是目标页面。重启不等于退出登录。
- onboarding：首次引导或隐私流程。为恢复该起点，卸载本应用、安装本次运行已验证安装、包含必要定位增强的当前构建产物并启动，再核验引导页。普通重启或覆盖安装不作为首次状态恢复。重装后仍不出现引导则记录无法验证，不假定必然成功。

同一设备按以下规则安排 execution-plan：

1. 先实测当前登录/引导状态，不把计划状态当作事实。优先完成当前状态可满足且不需要卸载的批次；已登录设备先跑已登录及 any 兼容用例，未登录设备先跑未登录及 any 兼容用例。any 不代表兼容所有测试数据条件。
2. 按实际设备、目标页面源码路径与必要内容状态分组，登录冲突、onboarding 和导航前形态要求例外隔离。页面以 case.pageIdentity.sourcePath + state 确认，同页不同路由在 basis 中记录依据；不同页面不能仅凭同名或相同外层路由合并。
3. 同等条件按脚本读取的 caseId 字典序保持稳定；同页其他 cases 紧邻执行，不因切换断点新增重复 case。记录每组 caseIds、startAnchor、状态条件、所用路由及 plannedBreakpoints。
4. 每组开始都停止并重新启动应用、确认锚点，再按 route-map 导航，组内完成全部检查及断点切换。换页面组时再次重启，不从上一组设计 Back 链。组内意外离页时允许恢复并重放该组路由，最多两次有依据尝试，记录原因，不无界循环。
5. 需要卸载的 onboarding 批次排在会被卸载破坏的当前登录态及数据相关批次之后，不固定首次启动优先。卸载前说明清数据影响并遵循任务已有授权；未授权或用户拒绝时记录无法建立前置条件，不静默卸载。不能卸载其他包或操作非授权设备。
6. onboarding 用例如果消费了引导且下一例仍需从引导开始，则重装后再执行下一组；只有确实能在同一未消费状态连续完成的 cases 才能共享这次启动。要求已登录的 onboarding 等矛盾前置条件必须澄清并记录，不能默默改成游客测试。

同页一次进入是优化目标，不是跳过状态校验的理由。组级重启/重装、锚点确认和导航证据在 execution-plan 对应日志保存，并在每个关联 case 的 execution-receipt.json 标明组 ID 与证据路径。

## 复用一多现有设备能力

本分支不依赖 test-runner。设备资料直接复用本仓的 `references/device-registry.json`（识别与控制配置）及 `references/device-matrix.md`（设备类型、断点与形态说明），不新增另一份表。

通过本 Skill 的 `assets/hypium/device_gate.py` 公开函数 `probe_device(sn)` 对调用方授权的每个 SN 单独探测，将真实返回值保存到本次 run 的 devices/。可使用一次性命令导入调用，不需要生成每个 case 的脚本。不要调用会探测所有在线设备的 probe_devices()，也不要调用旧 CLI 的 --apply，它附带旧流程登录门禁和用例改写逻辑。

探测结果中的 class/evidence 是分类结果与依据，不是设备原始字段。保留原始型号等返回资料；结合注册表及矩阵核对分类，不能仅凭系统 deviceType=phone 把三折叠当作直板机。unknown 或证据冲突时明确记录无法匹配，不猜设备类型。缺失/损坏的注册表先报告，不以历史副本或猜测作为执行依据。

先用 device_capabilities.py --sn <授权SN...> --output <run>/coverage-devices.json 从精确型号表生成候选能力，禁止 Agent 手写 states；Python Hypium 使用输出的 deviceRegistryPath 作为 device_registry_path。仅对授权设备安排受支持断点；矩阵描述是候选能力，实际采证时通过 python-hypium 的公开状态接口确认折叠/旋转状态和窗口宽度。无法达到目标断点记录该目标无法验证，不冒充已覆盖。设备探测本身不修改应用源码。

设备内串行。公共操作接口由 python-hypium 提供；直接调用公开操作能力，不保存、生成或调试每个 case 的 Hypium 脚本。不要从旧设备门禁入口间接恢复批量登录或脚本生成流程。

## 定位准备与回归沉淀

Cases 与访问计划生成后，当前 Agent 汇总本次实际需要的导航入口、启动/目标页锚点、页面内检查操作控件。不要只扫描 route-map 而遗漏进入页面后的交互，也不把全应用可点击控件纳入本次改造。先通过源码理解已有 ID、唯一稳定文本及可用布局语义；静态分析只能提出候选，不能代替运行时验证。

- 已有稳定定位直接复用，不覆盖现有 ID。图标、重复文本等缺少可靠定位的必要控件，集中添加有业务语义且作用域唯一的 ID。
- 修改范围仅为定位增强，保留源码差异。禁止借此修复原 issue、改变布局/交互、替换测试数据或删除不通过判据；否则无法评价原始适配结果。控件不支持暴露 ID 时不要为自动化重构组件。
- 批量修改完成后，有实际源码变更才额外构建、覆盖安装并校验安装回执；没有变更不为本步骤重复构建。沿用无守护进程的构建要求与本次授权设备。保存新构建产物、哈希及安装记录，后续 onboarding 重装必须使用这一实际被测版本，不再装回补 ID 前旧包。
- 在实际访问对应页面时核验新 ID 的唯一性、可见性、可操作性及点击后的真实落点，不提前为全部 case 再做一轮页面验收。不存在、重复或未暴露的 ID 不得记为已验证，不凭编译成功宣称定位有效。
- 执行中发现遗漏先检查尚未执行用例是否有同类缺失，集中修正，不每个 case 单独构建。涉及重新安装时记录 buildRevision；之前结果保留其实际 revision，重新验证修改影响的导航与 cases，不能把旧证据冒充新构建证据。确需改变登录/数据状态时遵循既定前置规则。

无法稳定暴露 ID 时允许坐标兜底：优先取当前布局节点可见且未遮挡区域的中心；树无有效节点时根据当前截图识别入口。点击前保证坐标对应当前设备、窗口及滚动位置，点击后验证落点；失败刷新画面重新识别，最多两次恢复且计入既定探索预算。保存截图尺寸、当时坐标、控件语义和证据，下次回归重新定位，不能直接重放旧绝对坐标。

将本次定位条目写入 run 下 `locator-plan.json`，逐项记录目标页面/routeId、关联 caseIds、操作语义、现有或新增定位方式、必要源码修改位置、验证状态与证据、buildRevision；仅静态检查的条目标为未实测，坐标条目标明回归风险。成功导航与操作同步记入 discovered-routes.json，区分原有路由与实际发现/增强定位，不改原工程 route-map。无需为此生成 Hypium 脚本。

定位清单和源码差异随本次 run 保留，供后续回归或人工接入使用；它们不是自动跨任务缓存。后续回归需要显式提供或合入经审核的定位增强与路径，并在当前构建和设备上再确认，不偷偷读取其他任务产物。

## 导航与采证

Agent 根据 route-map 与实时布局/截图直接导航。允许按下述定位准备规则补 ID，不修改业务行为或修复被测 UX 问题。优先使用真实 ID/text/布局语义；需要坐标时必须来自当前画面并在点击后验证落点。不能盲点旧坐标。

### 路由优先，有限探索兜底

优先通过 case.routeId 查找原始 route-map，缺少 ID 时按明确页面路径关联。原始路径从 launch 开始；确认本组起始锚点后，只执行从该锚点到目标页的剩余步骤。锚点边界不清楚时不能按步骤数猜测裁剪。路由不存在、入口已改变、执行后落点不符或无法确定后续路径时，允许当前 Agent 有限探索，不直接把路由缺失当作页面不存在。

路由第一次出现入口找不到或落点不符时，立即暂停继续点击、滑动和重复 dump 布局的试探，先完成源码核查。一次截图/布局可用于保存当前失败证据，但不能把反复抓树当作源码核查的替代。

源码核查必须实际读取本任务工程的相关文件：定位目标页面及注册路由，反查入口点击处理（如 router/NavPathStack 或自定义路由），核对所需参数、Tab/子状态、登录/数据/形态条件及入口控件已有 ID/文本。只列目录、搜索文件名或重复阅读 route-map 不算完成；要读到能够解释该次失败的调用关系或明确记录未找到。按当前工程可用工具查找调用链，只读相关片段，不无界通读全仓。

继续界面操作之前，在现有组级日志或 discovered-routes.json 的该组记录中写明：实际读取的文件路径与符号/行号、源码显示的导航链和条件、失败原因假设、下一步具体操作及预期落点。证据不足时注明不确定，不能编造源码结论。定位准备阶段已核实同一入口时可引用本任务该条真实记录，不需要重复阅读；若实际失败推翻该结论则重新检查相关片段。

在源码核查完成后，结合当前截图、布局树验证有依据的入口，必要时有界滚动寻找控件；布局树用于定位与确认源码推导的操作，不作为无目标遍历的默认方案。源码缺失、目标是外部/动态页面或检索未找到导航实现时，记录查找范围与缺口后才允许有限黑盒兜底，不伪称已经理解路由。每次操作后确认落点，记录已尝试的路径，不能反复点击相同失败入口。只访问目标应用、授权设备及本例允许的状态；不擅自登录、清数据、重装或操作有副作用的业务来解锁路径。起始状态缺失时记录前置条件受阻，不通过探索改变用例要求。

默认每个页面访问组的探索累计最多 5 分钟或 15 次界面操作（点击、滑动、Back、重启等），先到上限即停止；源码核查也计入该组探索时间，不因转去读源码而重新计时。探索中的恢复最多两次，计入同一预算，不重置计时或操作数。调用方给出更小预算时遵循更小值。每次工具调用之间检查预算；单次工具调用超时或卡住不代表获得额外探索预算。不得通过更换 case、断点或重建同组来重复领取预算。

找到页面后，至少结合源码/路由对应关系与当前可观察的目标特征确认身份；仅同名标题不足以证明到达。证据不足则记未确认，不调用 UX 模型把错误页面当作目标。将验证过的实际路径写入本次 run 的 `discovered-routes.json`，保留原始 routeId（缺失则留空）、真实目标 page、device_sn、锚点及状态条件、按序操作与采集证据、原路径失败原因和确认依据。该文件记录实际发现，不覆盖工程原始 route-map，也不伪造原始路由 ID。

同组 cases 复用已到达页面；本次 run 的其他组在设备形态、锚点及前置状态兼容时可重放发现的路径，但仍按组重启、确认落点。发现路径不能无条件应用到其他设备或登录状态，不读取历史 run 作为兜底。找不到时为关联 cases 分别记录“页面不可达”或“页面身份无法确认”、尝试与失败原因，在执行计划及回执中关联组级探索记录，继续其他独立组；不能标成 UX 通过，也不能冒充模型已经判定。

每次进入目标页，核对路由及唯一可观察特征，保存组级操作日志。明确前置状态后再操作；不因发现登录功能就默认已登录，不为了首页擅自登录或消费被测引导。导航恢复与探索统一遵循上述预算，不能在路由重试耗尽后另起无限探索。

ADAPT：从 issue 的验证要求制定自定义检查与预期，不预先判断通过。读取 ux-judge 当前版本公开证据契约，声明 capturePoints 与 detectionItems.evidence，按实际操作时刻采集截图/布局树。可复用同一时刻公共证据，但在每个 case 下保存可独立解析的文件，不能跨目录悬空引用；不得把同张图冒充滚动/键盘前后两时刻。

### 测试数据不足时跳过判定

生成 case 时按实际验证要求声明必要 businessPreconditions，例如三列布局验证需要至少三个可展示物品；不是所有布局检查都机械要求三条数据。操作成功并到达正确页面后、调用 ux-judge 前，核对这些条件。

明确数据不足而无法验证时，不重复搜索、刷新、改关键词、重启或补 ID 来碰运气，不调用 ux-judge。保存当前截图、布局树、已执行查询条件、实际数据数量、所需条件与判断依据；标记整个无法执行的 case 为 skip，原因是测试数据不足，继续同组其他独立 case。用例明确提供的备用数据可按约定使用，不自行造数据。一个 case 的部分检查仍可验证时不整例跳过：继续有效检查，单独记录未覆盖的条件，不以部分通过声称全部验证完成。

“只看到一个物品”不能直接证明数据不足：先结合列表数量/结果提示、布局树或源码中的数据逻辑，排除内容在视口外、被遮挡、未加载完成或导航错误。数据仍在加载可按应用已知加载行为做一次有界等待确认，不反复 dump/刷新；无法区分数据缺少与布局隐藏时不作确定性 skip，将不确定性和真实证据交 ux-judge 判定。不能把模型 fail 在事后无依据改写成 skip。

整个 case 因数据条件跳过时，写执行侧 result.json：execution_status=not_executed_gated、skip_reason=test_data_insufficient、reason 为具体原因，total=1、passed=0、failed=0、skipped=1、results 中一条 verdict=skip 并带 reason，tokens 各项为 0。这是执行前置门禁结果，不声明 ux-judge.result/v1、不伪造模型输出或调用接入器；不填写 device_gate 冒充缺设备。execution-receipt.json 的 status=skipped，保存相同原因和数据证据，明确已完成导航但未执行有效 UX 判定。沿用已有前置门禁状态以兼容汇总，数据 skip 不进入 UX 通过率分母；原 issue 仍保留为未验证，不能算已召回问题。


### 判定失败后的轻量复核

Adapt 与独立 Health 的所有 fail，由当前执行 Agent 按 [失败复核规范](failure-review.md) 处理；该规范统一定义滚动裁切、误报修正、数据不足、证据要求和最终结果写回。完成复核并同步生命周期后才通过完成门禁。

## 组内闭环与中间状态

页面组是采证和判定的闭环单位。按 issue-case-grouping.md 的 --next-group 领取当前组、--check-group 检查指定组；未通过门禁不得导航到后续组，不自行批量遍历计划。先完成该组所有 Adapt 采证，然后以共享请求上限批量并发判定该组就绪 cases，逐例接入结果并完成必要复核。只在每例已有明确判定或 skip/执行失败/判定受阻的终态记录后进入下一组。不要把“按组采证”误解成采完所有组最后才调模型。

同组证据不足先在预算内补充；模型/输入问题在合理有限重试后仍不成功，记录公开契约支持的 blocked/interrupted 或明确执行侧失败原因，保留原始错误，继续其他 case。不能伪造 pass，不应因单例报错遗忘其余组，也不能无限等待判定。发现阻塞仍明确披露本组并非全部有效验证。

采证完成阶段只写 execution-receipt.json（status=executed，组ID、设备、操作和证据），不创建只有 execution_status=executed 的 result.json。最后由 UX 接入器写正式 result.json；明确执行失败或数据/设备前置跳过允许直接写最终结果。不把半截 JSON、空对象或无效模型输出当作进度。平台兼容旧采证中间记录为待判定，不计完成/失败/质量分母，不代表可以继续生成这类旧记录。每组结束核对 execution-plan 的 caseIds 与独立结果，确保实际 issue 关联、状态及证据齐全。

## Cases 与结果

保留 `cases/<case_id>/case.json`、captures.json、screenshots/、layout_trees/、result.json。case.json 同时保留 id/caseId（值相同）、issueId、title、page、routeId、form、device_sn、preconditions、test_steps、expected_result，以及 UX Skill 要求的输入字段。test_steps 是已计划/实际操作描述，不是 Python 代码。ID 在本 run 唯一且安全用作目录名。

`02-test-cases.json` 完全由 issue_execution_plan.py 从 case.json 汇总：suite、adaptTestCases、uxHealthTestCases。uxHealthTestCases 由脚本收录独立 Health case；Health 无原 issue 关联，不参与原问题召回。adaptTestCases 数组项保留完整定义与 id/caseId、issueId/issueIds，供平台及报告读取。Agent 不单独编写或修改索引；非分组字段更新后可使用 --refresh-index 重建，不能反过来通过索引修改 case。不生成独立测试规格和 Markdown 用例文档。导航/设备失败保留 exec_result.execution_status=error/env_mismatch 与可解释原因，不调用模型，不记 pass。诊断证据与有效判定证据分开。

直接操作也要写每例 `execution-receipt.json`：status 为 executed/failed，记录真实开始结束时间、device_sn、页面确认、实际操作与证据文件，失败写 reason。它记录 Agent 已完成的真实操作，不冒充 Hypium 脚本执行回执。报告会读取此文件区分执行失败与待判定；导航失败同时在 result.json 保留 exec_result，不能只留一段文字日志。

每个有效 case 先执行 ux-judge 的 --check-input。当前页面组采证完成后，逐例走 subagent 判定编排（--mark-judging → --emit-jobs → 平台 subagent（多模）答题 → --ingest-answers → --result 接入，命令序列见下节生命周期），不为判定再次访问页面。判定逐 case 串行，不并行派发；组内判定及失败轻量复核完成后再领取下一组。读取公开接口，不猜内部实现；所选 ux-judge 不支持 --emit-jobs/--ingest-answers（2.2.4+）时报告版本不匹配。保留判定作业、回答、原始输出与用量记录（subagent 模式 tokens 固定 0，报告以 method 字段区分判定方式）。

最后按 execution-plan 逐项核对 case、证据与结果，明确未执行、受阻和未判定项；使用现有 llm_judge.py --run-dir <run> --refresh-only 和 report_builder.py --run-dir <run> 生成 03/04 报告及 execution-result-summary.md。不运行要求 hypium_script.py/CASE_DONE 的旧 execution_audit 或 scenario_coverage_lint；它们不能证明直接操作已完成。没有真实设备证据不得宣称执行成功。

平台阶段协议如存在，沿用 environment_preparation → case_generation → case_execution → health_checks → report_generation：分别在环境凭据、完整 cases 与计划、Adapt 闭环、Health 闭环、最终报告实际落盘后提交。Adapt 和 Health 的完成事件由 health_batch.py 自动提交：开始批处理前提交 case_execution，判定及必要复核完成并校验通过后提交 health_checks；关闭 Health 也调用 --disabled 记录跳过。case_generation 此处表示轻量 case 定义，不包含脚本生成。按任务提供的命令上报，不修改数据库或伪造时间/token；协议不支持时明确说明。

`03-ux-health-report.json` 分别提供 adapt_summary、health_summary；pass_rate 使用 Adapt 项，不混入 Health。tokens_total 包含实际发生的所有请求。uxHealthTestCases 收录独立 Health case，Health 结果仅保存在其自身目录，token 不复制到 Adapt。


### 用例生命周期（脚本维护）

状态保存在 `execution-receipt.json.lifecycle`，不写进 case 定义或模型原始输出。
计划生成时初始化待执行；执行回执 running/executing 对应执行中，executed/completed 对应待判定。
Agent 不必额外调用状态上报命令；未提供可靠执行开始信号时保持待执行，不猜测执行中。
当前组待判定 cases 逐例走 subagent 判定编排（v2.2.148：判定模型 = 平台当前模型，无 config；subagent 逐 case 串行）：

```text
python <一多skill>/assets/hypium/ux_result_import.py --case-dir <case目录> --mark-judging
python <ux-judge>/assets/hypium/llm_judge.py --case-dir <case目录> --emit-jobs
# 当前 Agent 派发平台 subagent（多模）按 judgment-jobs.json 看图答题 → <case目录>/subagent-answers.json
python <ux-judge>/assets/hypium/llm_judge.py --case-dir <case目录> --ingest-answers
python <一多skill>/assets/hypium/ux_result_import.py --case-dir <case目录> --result <case目录>/result.json
```

CASE 目录必须是 --next-group 返回的当前组内已采证、待判定的真实目录名。不包含缺设备、导航失败或已明确数据不足的 cases，不包含已终态或等待失败复核的 cases。--mark-judging 校验当前组、采证回执并标记判定中；emit 组包时确定性 skip/断点续判/证据受阻机械处理（零作业或 env_block 时 result.json 直接落盘，跳过答题与 ingest）；ingest 校验作业覆盖/身份/verdict 与审计链后落盘判定并刷新 03，接入器同步生命周期终态。一例失败仍完成其他已采证例的判定与接入，失败项标异常并停在复核；Agent 处理缺项，不能忽略失败进入下一组。

通过结果自动标通过，未通过结果在轻量复核期间保持判定中，复核落盘后领取下一组时按最终结论标通过、未通过或受阻/跳过。前置条件/数据不足为阻塞，不适用为跳过。仅需补采重判单例时按 ux-judge 公开参数 `--items <id> --rejudge` 重发作业并重走答题与 ingest；已有 --result 接入方式保留。
九种状态：pending、executing、pending_judgment、judging、passed、failed、blocked、skipped、error。前四种不算完成；原始结果完整保留（v2.2.148 subagent 模式 tokens 固定 0，报告以 method 字段区分判定方式）。
