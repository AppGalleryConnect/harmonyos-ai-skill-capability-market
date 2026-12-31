# CSV驱动的测试设计与脚本编写

测试对象来自冻结的选中行、白盒事实、官方变化条件和获批spec。README、布局树及截图可辅助理解，不能自行产生新的测试范围，也不能改变业务预期来源。

## 先规格，再用例

1. 读取sources.json和route-map.json，为每个选中调用点的必要触发条件建立测试点，写test-spec.json；一行可关联多个点，同一物理调用的多规则或重复行可共享测试点，但保留全部原行身份。
2. 每个点写明trigger、observable和expectationSource。无法到达/观测的行或分支写具名gaps，不缩小分母。无需适配项设计正常功能检查，不制造差异。
3. 按测试点生成test-cases.json，明确前置数据的实际期望state、复位方法、导航、目标身份、动作、功能/视觉断言和采集点。每个断言关联pointId和准确rowRefs；不能用一次按钮点击关联全部回调。
4. 前后默认保持相同业务语义；获批变化使用beforeExpected、afterExpected和allowedDifferences。文案/导航/定位差异预先写入phaseLocators/phaseActions及来源，不能运行中临时改写。
5. COMPARE 在第 6 步原包归档后生成并定稿用例，修改源码前执行 seal-spec --before；第 8 步补齐设备定位和动作，再执行assemble生成脚本；校验只保证身份与计划完整，不证明模型理解或实际代码行覆盖。

新冒烟通过 smoke-scope 绑定实际授权并设置 requireFunctionalCoverage:true，仅测试当前有效授权内已批准实施的行，执行前再核对实际修改结果。按物理调用与触发分支共享用例，断言保留全部原始 rowRefs；每个必要测试点的每个行关联都要有功能断言或带 pointId、kind:functional 的缺口。Dialog 确认/取消、Toast 触发、防连点分别测试；热区需测边界响应，阴影/材质另做视觉判定。后台、原生或回调无 UI 出口时，只有实际可取得的业务状态才能作为功能证据；当前操作无法取得时写 functional gap，不伪造日志断言或未经批准插桩。

新 COMPARE 用原包采集到的实际布局和运行状态确认入口。按业务触发划分测试点，一个测试点绑定多个原始行时保留全部 rowRefs。页面测试点可提供 `functionalExpectation: { "before": ..., "after": ... }`，运行 `page-cases <runtime目录> --shared` 后，同一分支执行功能判据并采集视觉证据。该测试点无需再生成一份功能分支。STATEFUL 分支的登录态等应用状态使用可从设备读取的业务值，例如从特定登录状态控件的观测结果读取 present。持久状态仍需明确复位及复位后的核对。

共享页面分支的功能断言与测试点的 `functionalExpectation` 对应阶段取值和类型须一致。按实际观测字段设计预期，例如 Toast 读消息文字，字号面板分别读取标题或滑杆值。正式执行出现空值时核对控件、字段和冻结判据。不同位置的 `bindSheet` 分别安排触发和目标采证，同一调用位置的重复行或多条规则可共享分支。对嵌套页面分别记录导航入口和渲染目标控件的组件源码。

验证按钮热区调整时，根据变更前后的预期范围选取可区分两者的触点，用 `click_at` 记录实际坐标，并断言该点的点击是否触发对应业务结果。例如原始按钮实测高度为 28vp，默认命中高度从 28vp 增至居中的 32vp。相对于按钮高度，旧范围为 [0,1]，新默认范围约为 [-0.0714,1.0714]。可在 x=0.5、y=-0.04 触摸，以实际回调或状态变化作断言。先保证业务初值可复现，并有可用的正常命中对照；几何尺寸、单位换算和触点必须来自当前设备。

新授权中，已评为可选或必须适配的 CH2026031846233 行使用功能测试点 `hitTest: {"axis":"y","originalRange":[0,1],"changedRange":[-0.0714,1.0714],"basis":"实际控件高度、密度、规则依据和探测位置"}`。这两个范围描述原行为与 SDK 默认新行为，修复后要保留旧热区时，两阶段对差异带触点可以同样预期不触发。各适用阶段的冻结 trigger 至少有一次落在差异带内的 click_at，功能断言关联同一原始行。实际尺寸需换算，示例数值仅用于说明。无法可靠触发则写 `kind:"functional", evidenceKind:"hitTest"` 的逐行缺口，分支缺口填 pointId。

跨重启保留的数据或登录条件写入测试点的 `initialState`，例如 `{"目标项已加入":false}`。页面生成器带入 STATEFUL 分支，操作清单逐分支独立复位、reset_done、实读并 data_ready。确认页签和目标业务容器后再冻结导航；上一分支删除成功不能作为下一分支的初值证明。检查控件消失使用 `observe(locator, null, timeout, false)`。

## 路线与用例分片

少量页面由主任务直接填写。多页任务按目标页面划分，每个页面的全部入口由同一个任务负责。每批使用新的空目录和清单，路径相对清单所在目录，子任务先写临时文件、完成后改名，只发布自己的文件。可按两阶段分别使用下列清单。

```json
{"jobs":[{"id":"home","routes":"route-home.json"},{"id":"mine","routes":"route-mine.json"}]}
```

```json
{"jobs":[{"id":"home","cases":"cases-home.json","spec":"spec-home.json"},{"id":"mine","cases":"cases-mine.json"}]}
```

- 开始派发时启动 `watch-parts <清单JSON>`。默认每 5 秒核对文件内容摘要，任一未齐任务连续 3 分钟无文件进展返回 STALLED，整批最多 15 分钟返回 TIMEOUT。可按工作量用 --idle-ms、--timeout-ms、--poll-ms 调整。--once 仅检查一次。FILES_PRESENT 仅表示约定文件已出现并能读取分片结构，其他状态退出码为 2。根据 jobs 中的任务及文件状态定位缺失、未写完或格式错误的部分。
- 宿主须能在子任务执行期间返回控制权，才能并行监控。只支持阻塞等待时，主任务直接逐页处理并保存，避免整批挂起。监控超时后由主任务核实宿主状态，回收已落盘成果。停止无进展的任务后再重派缺项，无法停止时改用独立目录接续，忽略旧任务的迟到写入。监控命令只结束自身等待。
- 第 5 步在有 sources 和 page-scope 的准备目录执行 `merge-parts <准备目录> <路线清单JSON> --output <新目录>`。分片使用 routes、points、unresolved、gaps 和 pageGaps 数组。gaps 保存测试点缺口，pageGaps 保存页面缺口及标准 reasonCode。sourceEvidence 可只提供 path、startLine、endLine 及多工程时的 sourceId，工具从原工程提取原文和文件哈希。已有文本或哈希不一致时，核对原始文件和行号后修正分片，禁止以刷新哈希掩盖源码变动。
- 有目标页和步骤的路线省略 pageCompareRowRefs 时，合并工具按本路线与已批准页面行的交集补齐，并排除已登记页面缺口。只需覆盖部分行时显式列出。无法导航的路线保留 id、rowRefs、sourceEvidence、blockedReason 和空 steps，附标准 reasonCode。合并时保留其测试点，对没有其他入口覆盖的批准行登记页面缺口。功能缺口仍需按测试点填写。
- 第 6 步在 page-cases 之后、生成操作脚本之前执行 `merge-parts <准备目录> <用例清单JSON> --before <原阶段包目录> --output <新目录>`。用例分片为完整用例数组或含 cases 的对象，只替换同 ID 草稿。规格分片可填 pointUpdates 和 allowedChanges，按原点 id 补充 functionalExpectation、initialState、hitTest、captureMode。已有定义冲突须核对。无规格补充时清单可省略 spec。
- 清单缺件时加 --partial 仅收取文件齐全的任务。按返回的 pending 和原始草稿补做，后续清单只列待接收的任务。输出是新的可编辑准备目录，原件保留。NEEDS_REVIEW 退出码为 2，按 errors 一次修正并核实 warnings。冲突或写入失败时不发布目录。沿用返回的 directory 做后续准备，阶段包始终显式传原 --before 路径。用例合并后用相同的真实答复重跑 smoke-scope 更新准备目录引用。已有封存或组装结果时沿用原复验流程。
- 用 `check-plan <准备目录>` 在修改工程前检查当前路线、源码片段和已有用例。对多图标页面，先从布局核实共同容器 scope，再查找唯一图片，Image 的 contains 只查本节点及其子树。空触发、占位锚点、缺少实际复位方法均需修正。无法测量的行为写具名缺口，保留授权分母。合并与离线校验均不计入实测。

## 页面前后对比

仅 COMPARE 模式按[页面范围契约](runtime-contracts.md#来源白盒和规格)先导出 page-scope，再为每个目标页生成 page-cases。读取返回的草稿，补全前置状态、真实定位、逐阶段视觉判据与允许差异，移除 draft 后 assemble。相同目标页多个入口共用一个 page 用例，routeIds 保留所有相关路径。

每个测试点单独复位并核对状态，按对应 route 的冻结 steps 导航并核对 expectPage。触发确定、取消、Toast 等具体分支后立即采该分支 target，再复位进入下一分支。采集点以 pointId 和 region 关联，所有前后采集点一一对应。多个分支不得共享最后一次截图。目标区域完整入镜后宿主才可在判定引用中确认 targetFullyVisible。

新冒烟及新生成的页面用例使用[具名分支契约](runtime-contracts.md#具名分支与操作版本2)。每页仍只有一个 page 用例，内部 branches 分别声明 pointId、state、statePolicy、reset、navigation 和 trigger；断言与采集点绑定 branchId。脚本版本2按分支填写四段操作，有状态分支复位后 reset_done，再取得新观测并 data_ready；route_step 自动执行冻结导航并验证唯一锚点，trigger_branch 自动执行冻结触发动作。触发后核对功能结果，并采集该分支的 target 截图与布局树。独立分支受阻可继续兄弟分支；不能把一个分支的复位成功投影成整页复位成功。阶段定位差异预先声明在 phaseLocators/phaseActions，通过分支 phaseLocator、phaseAnchor、phaseTrigger 引用。

把每个分支写成能够单独执行的操作。前置段建立该分支需要的持久化业务数据，在复位后实读对应值并交给 `data_ready`。`state` 写业务初值，`startAnchor` 核验实际起始页。已有起始页布局时按[现有布局预查](runtime-contracts.md#现有布局预查)登记，使用页面稳定标记或 `startScope` 排除同名节点。导航负责滚动、切页签和到达目标，目标页控件在导航后核验。触发段只放用于区分业务行为的操作，断言和截图跟随该操作。before 与 after 各自执行同一准备过程。登录、账号权益或订单状态优先使用已获授权的测试数据；如果准备步骤涉及开通会员、支付或改变真实账号权益，先记录所需状态，取得该操作的单独授权或将相关分支记为受阻。

开测前实读登录状态。先安排未登录场景，后安排需登录的分支。需登录时在分支或用例 preconditions 填 `loginRequired: true`，以 `preconditions.loggedInAnchor` 给出唯一的已登录标记。通过冻结导航进入登录入口所在页面，前置动作由执行器完成，无需重复声明为业务点击。仍按业务断言核验登录后状态。导航歧义只观察一次，仍不唯一即记录 NAVIGATION_AMBIGUOUS；不从重复目标中取第一个。其他缺口按 LOGIN_REQUIRED、PAGE_NOT_APPLICABLE、CAPTURE_INCOMPLETE、TOOL_UNAVAILABLE、NO_VISIBLE_PAGE、OTHER 分类，并写明具体原因。只使用已确认的单台设备。

先读取实际页面布局树，核对控件文案、类型、容器及唯一性，再写定位器；不能靠修改猜测定位后反复运行全部 before/after 来找目标。freeze 内置脚本检查。新计划冻结成功后直接正式执行 before 和 after。正式执行受阻时，从现场布局树核实控件属性和唯一性，修正定位后在新 run 正式复验受影响分支。

确定性失败新增具名缺口时，保留原授权行及冻结的必要分支，不删除失败用例来制造“全通过”。没有改源码、接受新行为、页面正常渲染均不能作为免测理由；对应 Toast、热区边界及回调仍按变更触发条件取证。未能打开弹层只能证明已到达的页面，不能声称弹层或其中校验已覆盖。

## JSON 操作清单

起始页之前的遮挡可在 `preconditions.startupPopups` 声明，每项包含 `id`、弹窗容器定位器 `container`、容器内的关闭按钮定位器 `button`。只声明已有布局依据、允许关闭且与验收对象无关的提示。涉及隐私、权限、登录和持久数据的操作按本轮授权及前置状态处理。运行时等待起始页或已声明遮挡，点击后核对弹窗消失，再进入起始页；歧义、未声明遮挡和关闭无效保留现场。

使用 `scripts <runtime目录>` 生成 `scripts/<caseId>.json`。保留 `schemaVersion: 1` 和四段操作数组 `verify_preconditions`、`navigate`、`verify_target`、`scenarios`。目标即起点时 `navigate` 可留空，其余必须填写。已安装的 worker 固定持有唯一 driver，负责唤醒、重启、记录和关闭。

上例 schemaVersion:1 适用于历史无 branches 的用例；新具名分支由生成器输出 schemaVersion:2 和 branches 数组，每个分支保留同名四段。不要把两个版本混用，也不以旧计划绕过当前已登记的冒烟授权。

每步包含 `op` 和可选的 `args` 数组，按表中顺序传参。返回结果的操作可用 `save` 保存，名称以字母开头，仅含字母、数字、下划线或短横线，且不能重复。后续参数中的 `{"$ref":["名称","字段",0]}` 依次读取已保存的结果、对象字段和数组下标。字段路径必须来自实际布局树或冻结声明。每例最多 256 步、256 KiB。

| 接口 | 目的 |
| --- | --- |
| require_visible(locator, scope=null) / wait_visible(locator, scope=null, timeout=8) | 验证唯一、可见、非零面积目标，返回真实节点。等待必须大于 0 且最多 30 秒 |
| observe(locator, scope=null, timeout=8, present=true) | 观测业务目标出现/消失，返回 present 布尔值及存在时的 node；超时未出现返回 false，可供 check 判 FAIL。布局读取失败、scope缺失和歧义仍受阻 |
| reset_done() | 有状态分支复位完成标记；之后重新读取状态并 data_ready，不得复用复位前的观测 |
| tree() | 取得实际布局树，供业务读取字段 |
| click(locator, scope=null) / input(locator, text, scope=null) | 对核实后的目标点击或输入，随后验证业务结果 |
| click_at(locator, x, y, scope=null) | 按实际目标 bounds 的相对比例触摸边界，x/y 在 -0.25 到 1.25，且实际点不得越出视口；记录节点、比例与真实坐标，不能代替响应结果断言 |
| swipe(container, direction, distance=0.6, scope=null) | 在唯一容器可见区域内滑动一次；方向 up/down/left/right，距离为容器对应边长的比例，大于0且不超过0.8；返回 changed 仅表示布局树变化 |
| scroll_to(locator, container, direction="up", max_swipes=5, scope=null) | 在明确容器内最多滑动1–10次，返回唯一可见目标；布局不变或定位歧义时停止，不切换业务入口 |
| repeat_click(locator, count=2, interval=0.05, scope=null) | 在同一进程内连续操作 2 到 5 次，间隔 0 到 1 秒，记录实际耗时 |
| locator(name) / action(name) | 返回本例在冻结 phaseLocators/phaseActions 中声明的当前阶段值 |
| back() / wait(seconds) | 收起键盘等操作或最多30秒有界等待 |
| require_text(locator, expected[, scope]) | 在 verify_target 中唯一定位实际控件，核对其 text 等于指定字符串。缺属性或内容不符时在触发前阻断 |
| data_ready(actual) | 比较实际前置数据与 preconditions.state，在前置阶段执行一次 |
| check(assertionId, actual) | 记录实际值并与当前阶段预期比较，失败保留 FAIL |
| capture(captureId) | 保存预先声明的截图与布局树，校验图像并登记哈希与时间 |

以下清单示例读取页面的实际初始值和操作后结果。用例须事先声明功能断言 `A1`、采集点 `result` 及与实测对应的初始状态。

```json
{
  "schemaVersion": 1,
  "verify_preconditions": [
    {"op": "require_visible", "args": [{"key": "initial-status"}], "save": "initial"},
    {"op": "data_ready", "args": [{"status": {"$ref": ["initial", "attributes", "text"]}}]}
  ],
  "navigate": [],
  "verify_target": [{"op": "require_visible", "args": [{"key": "confirm"}]}],
  "scenarios": [
    {"op": "click", "args": [{"key": "confirm"}]},
    {"op": "wait_visible", "args": [{"key": "confirmation-output"}, null, 3], "save": "result"},
    {"op": "check", "args": ["A1", {"$ref": ["result", "attributes", "text"]}]},
    {"op": "capture", "args": ["result"]}
  ]
}
```

locator使用key/text/type/hint，必要时在scope中限定唯一容器。contains可描述有源码和实际布局依据的最小容器。重复目标禁止取第一个；定位与操作均记录实际节点。默认共享定位；阶段差异读取本例已冻结的phaseLocators/phaseActions。不能给after补ID再假设before具备，也不能改产品源码来迎合测试。

输入或编辑场景把初值核对放在导航后的 verify_target。以重量输入框为例，用实际布局树确认的唯一定位器执行 `{"op":"require_text","args":[{"type":"TextInput","key":"weight"},""]}`（weight 替换为工程实际 key）。点击数字 1 后，使用同一定位器重新读取 text，并用 check 与冻结预期 "1" 比较。首页容器的空文本只能说明该容器的状态，不能填作目标输入框的实测初值。

每例先恢复测试所需状态并实际读取值，调用 data_ready。每个功能断言和采集点各声明一次。实际值来自设备观测，不能照抄预期。视觉断言由采集点和宿主判定完成。现有操作无法观察或建立的状态写成具名缺口。

涉及关注、购物篮、搜索结果等可变状态时，state 写明实际业务对象身份及初值；每阶段操作前恢复并读取确认，不能只填写空对象或以应用重启代替数据复位。登录确认、隐私分支、网络数据及动态内容的处理在用例冻结前确定，无法复现时保留不可比。非空状态应来自 tree/require_visible 等真实观测值；check 的实际值同样来自操作后观测，不直接填入预期常量。

业务结果可能不出现时使用 observe 后 check present；不要用 wait_visible 的定位超时代替业务失败断言。例如 beforeExpected/afterExpected 为 true，scenarios 在 trigger_branch 后 observe 保存 result，再以 {"$ref":["result","present"]} 作实际值；FAIL 后继续采证。

Toast 或防连点操作在 scenarios 内连续完成并及时 capture。功能失败与采集失败分开报告。缺少观测出口时报告缺口，不添加未经批准的测试入口或埋点。

**前后对比的准备顺序**

1. 以白盒输出逐行建立路线，分片合并前登记 page-scope。先核对每个 pageCompareRowRefs 都属于本路线 rowRefs，能找到本页测试点与原调用锚点。不能触发的行写明原因，功能缺口标记 kind 为 functional。
2. 第 6 步构建并归档 before 后，登记 smoke-scope，写好功能断言后运行 page-cases。以退出码和 test-cases.json 中实际新增的页面用例为准。草稿按分支填写 state、statePolicy、reset 和触发动作；同一页面有不同登录态时分别填写。使用文中操作表核对动作名和参数。
3. 第 6 步将已确定的 observe/check 写入用例脚本；读取 present 时预期保持布尔类型。在修改源码前移除 draft，用 seal-spec --before 冻结业务语义。第 8 步补齐定位与操作后依次执行 assemble、scripts、check。assemble 的 functionalAssertionRows 和 gapOnlyRows 是设计统计。报告另列已执行行和有证据的通过行，具名缺口保留未验证状态。

命令报错时保留原产物和完整错误，不用截断输出的管道判断成功。progress.json 的授权和扫描记录由对应工具维护，更新个别字段时先解析 JSON，保留已有字段并验证层级。

功能判据逐例填写，只描述本分支可以从设备观测的结果。例如页头用例核对实际标题，键盘用例核对按键和面板行为。冻结触发的 wait 参数以秒计，0 至 30 秒。补全用例后重新 assemble，再生成并检查操作清单。

静态首屏的测试点可在生成 page-cases 前填写 `captureMode: "static"`。目标须已完整入镜，触发为 wait(0)，每阶段采集一次 target。弹窗、滚动、输入等交互分支在操作后对目标状态取证。
