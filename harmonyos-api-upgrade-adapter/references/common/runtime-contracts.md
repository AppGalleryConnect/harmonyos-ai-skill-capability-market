# 功能验收产物与工具契约

行为测试产物位于实际执行工程的 outputLayout.evidenceDirectory/runtime。完整命令入口：`node "<skill-root>/scripts/runtime/cli.mjs" help`。所有路径使用真实本机路径，命令参数分开传递，保留原命令退出码；长输出保存到回执文件后读取关键字段，避免 head/tail 掩盖命令失败。计划JSON使用schemaVersion=1，操作清单按用例结构使用版本1或2。

## 运行环境

触发须同时满足方式和阶段：本次明确选择 CSV COMPARE，第 3、4 步扫描评估和第 4.2 节相关处理已完成、本次 spec 已展示、方案决定及多模态测试范围已明确，进入第 5 步对比验证准备。初始请求已写明 COMPARE 只表示方式已知，第 1 至 4 步 不执行此处的环境检查、下载提问或安装；第 5 步才先离线检查，确认缺失后另问下载，不与方案批准/测试范围一起提问。仅编译构建、修改后设备验证（AFTER_ONLY）、尚未决定方式或本次不继续对比验证时不触发。AFTER_ONLY 使用明确配置的已有 Python，不自动查询或准备共享环境。设备执行前对所选解释器的必要健康检查照常保留。环境入口为 `environment`；工具按平台和架构选择完整依赖锁，直接依赖见 scripts/runtime/requirements.txt。开发用 fake-driver 回归不依赖 Hypium，仍使用 RUNTIME_PYTHON 或系统 Python。

用户环境根目录为 `path.join(os.homedir(), ".harmonyos-api-upgrade-adapter", "runtime")`：macOS 通常为 `~/.harmonyos-api-upgrade-adapter/runtime`，Windows 通常为 `%USERPROFILE%\.harmonyos-api-upgrade-adapter\runtime`。environments 按平台、架构和完整锁文件哈希隔离；cache 保存下载缓存，python 保存需要自动下载的基础 Python。环境及缓存独立于工程和 Skill 安装位置，删除工程、清理项目交付件或换项目均不清理它们；不移动已创建的 venv，不修改系统 Python，不把依赖装到系统 site-packages。

满足上述第 5 步准备条件后执行 `environment`，只读取当前锁对应的 ready.json，并实际核对虚拟环境、Python 版本、全部依赖版本及 Hypium/Pillow 导入，无网络请求。READY 返回可复用的绝对 python 路径，直接继续验证，不询问下载安装；MISSING 不创建目录、不安装。保存检查回执与下载决定供后续步骤沿用，不重复询问。

平台组合由 scripts/runtime/environment-profile.mjs 选择，不依据安装失败临时降级依赖：

| 平台与解释器架构 | 完整锁文件（scripts/runtime/ 下） | cryptography |
| --- | --- | --- |
| macOS x64（含 Rosetta 下的 x64 进程） | requirements-macos-x64.txt | 48.0.1，含 Intel universal2 wheel |
| macOS arm64 | requirements-lock.txt | 50.0.2 |
| Windows x64 | requirements-lock.txt | 50.0.2 |

两份锁均保留完整 Hypium 依赖，不删除 cryptography 或绕过依赖解析。[cryptography 49.0.0 已移除 Intel macOS 支持](https://cryptography.io/en/latest/changelog/#v49-0-0)，因此 Intel 组合保持在有对应 wheel 的版本；不宣称支持更新的上游版本。基础 Python 和已创建环境必须与当前进程的平台、架构一致，防止 arm64/x64 混用。未维护的组合直接返回 BLOCKED、code=UNSUPPORTED_PLATFORM，不先下载或猜用其他平台锁。新增或更新组合时应检查完整依赖解析、wheel 可用性和关键导入，不能只改 cryptography 一行就宣称安装通过。

第 5 步获得设备范围后可用 `environment --prerequisites`。已有环境先离线复用；缺失时返回本机兼容 Python、uv、是否需要下载解释器和是否缺少 uv。只做本机探测，不安装工具。缺少 uv 且无合适解释器时说明前置条件，不自行安装系统工具。新环境首次 verify 预算 180 秒，普通探针 30 秒。超时且已确认进程退出、解释器与依赖锁不变时，在同一环境最多复核一次，结果记入安装回执 probes。禁止就地修改已安装 Skill 或循环重建。

缺失或校验失败时，先向用户说明需下载 Python（如需）、Hypium 及依赖，安装到上述用户目录并跨项目复用，再询问是否同意下载安装，选项为「同意下载安装并继续验证」「不同意，跳过本次设备验证」。选择验证方式或同意多模态处理不代表同意下载。已有针对该环境且仍适用的明确下载授权可沿用；未答复时不下载、不进入验证流程，其他独立步骤可继续。真实答复保存为 JSON：`{"approved":true,"answer":"<用户原话>","source":"<可定位的对话来源>"}`，拒绝时 approved 为 false。

同意后执行 `environment --install --download-consent <答复JSON> [--python <已有基础Python>] [--uv <uv路径>]`。缺少授权返回 AWAITING_CONSENT，不创建环境或下载；approved:false 返回 SKIPPED、canVerify:false 及警告。拒绝时明确提示「本地环境不可用且未获下载同意，无法进行前后对比验证；本次跳过设备验证，其他已授权流程继续」，不调用 pip/uv、不用其他工具绕过拒绝，也不自动改为修改后设备验证。将 environment 完整返回值（含 downloadConsent、warning 和 reason）写入 progress.decisions.runtime.environment，并保留检查回执路径，保留原 mode/scope，verification.runtime 保持 NOT_RUN。随后跳过用例生成、测试语义冻结、对比专用阶段包归档及第 8 步的试跑、采证、判定；继续已授权扫描、评估、修复、规则缺口处理、完整构建和第 9 步交付。报告保留选中行未验证及具体原因，不生成虚构的 run、截图或通过结论；只有用户后续明确重新启用验证才重走环境检查。

取得同意后，工具再次检查并取得安装锁，优先使用本机独立于当前项目的 Python 3.13/3.12；没有可用解释器时通过已有 uv 下载 Python 3.13 到用户目录。已有 Python 而无 uv 时用标准 venv/pip；Python 和 uv 均不可用时明确阻断并要求先准备 uv，不临时运行远程安装脚本。这里的 --python 是创建环境用的基础解释器，不把项目 venv 原样登记为共享环境。

安装只针对缺失/失效的用户环境，使用所选完整锁和用户缓存；原生依赖必须使用预编译 wheel，不自动编译 OpenSSL/Rust/C 扩展、不临时换版本或循环重装。唯一源码分发例外是 xdevice：该版本只发布纯 Python sdist，允许正常打包为 wheel，不扩大为其他包的源码编译。安装后先运行 uv pip check（无 uv 时用 pip check），再校验完整精确版本及 Hypium/Pillow、cryptography/Paramiko 关键导入，通过后才更新 ready.json。下载请求有界重试，依赖安装总预算5分钟，无输出60秒停止；完整命令、stdout/stderr 和带 profile/platform/arch 的回执保存在 attempts 下，失败不覆盖旧环境。锁文件更新时创建并行环境，旧版本保留给已冻结 run；新任务或换项目不触发更新。并发安装返回明确占用原因，不重复下载；遗留锁先确认原进程已结束再处理。

安装过程的进展输出在 stderr，结构化结果在 stdout 并可由 --output 保存；直接读取回执，不用 2>&1 合并后再当作 JSON 解析。BLOCKED 表示环境未就绪，保留真实包名、解释器及错误，不直接归因为“整个平台不能使用 Hypium”，也不等同用户拒绝下载。获批修复、完整构建及用户明确要求的阶段包归档仍按原授权继续，设备验收保留未运行及原因。

environment 支持 --output 保存返回值。仅 COMPARE 的 preflight 和 freeze 在配置缺省 python 时自动读取有效用户环境；AFTER_ONLY 或未明确方式时须显式提供已有 python，不自动触发共享环境检查或下载提示。check 仅做语法检查，缺省使用 RUNTIME_PYTHON 或系统 Python，不读取共享环境。run/trial 缺省沿用 manifest 的 python/hdc，报告仍使用该 run 冻结的解释器。首次把 environment 返回的 python 写入配置也可显式使用；新项目不需重新配置或下载，历史显式解释器配置保持兼容。环境管理命令不连接设备、不修改应用源码、不代替功能验收。

设备调用采用Hypium 6.1.0.210 Driver模式；环境预检验证精确版本及Pillow。截图接口实际使用JPEG，并校验完整格式；图片存在不证明有效。已有HDC用于设备身份、安装和包信息核对。Hypium 的连接类型仍为 hdc；probe/worker 在导入 Hypium 前按已配置命令调整 PATH，并核对 hdc 解析到同一物理文件。使用正常命名的 hdc/hdc.exe；不把另一套 SDK 的 PATH 工具用于业务采证。

选择设备测试后、批量设计用例前执行 `preflight <执行配置JSON> --output <预检回执JSON>`。配置使用下文的执行配置；尚未构建阶段包时省略 packagesDirectory，只有 before 时加 `phases:["before"]`。先查已知包的签名条件及同一应用/compatible，再查明确设备在线和实际系统 API，最后查现有 Python/Hypium，不执行安装或自动下载。设备类型须由实际实例/硬件身份核实，不能只凭序列号认作真机。`probe:true` 明确连接选定设备，核对 Driver 接口并实际读取布局和临时截图，不安装或启动应用；临时探测图不进入业务证据。READY 只证明所检查的运行条件，不证明安装或业务通过。受阻回执包含 stage、reason 和真实命令输出。

## 来源、白盒和规格

预演、正式验证、复验和临时脚本共用执行器。用户选择验证后，默认同意被测应用协议、按需登录及允许权限，不追加询问。用户明确排除的项写入 `preconditions.deniedActions` 数组，取值 `agreement`、`login`、`permission`。支付、清数据及其他权益操作仍需单独授权。每次输入前重新核对前台应用、窗口、唯一可见目标及坐标。系统权限弹窗需能核实请求应用。不可核实、遇到人工验证码或生物识别时保留缺口并继续独立分支。禁止直接 HDC 点击、模拟旧坐标或将协议当成开屏广告关闭。

`seal-spec` 首次检查保留路线依赖。修改前基线缺少必要文件时优先补齐原始证据。确需删减时，在每次重检和封版传 `--removals <JSON文件>`，数组项包含 routeId、path、原有 sourceId、reason 和 replacement、sha256。替代路径须为同一路线 sourceEvidence 的原始源码，fileSha256 和摘录通过实际校验。受阻路线明确 blockedReason，可不提供替代项，依赖行记缺口。严禁用修改后文件替代原始快照。

复验保留来源运行、受阻原因、定位或状态变化及必要判据。相同原因且无新证据时停止重复尝试。ORIGINAL_SOURCES_BLOCKED 禁止继续原恢复路径；同基线 --retry-from 仍须独立核验冻结输入、包和判据。修改路线、业务输入、坐标或预期须重新走批准和封存流程。

第 5 步选择验证批准修改的行时，逐工程以 `csv inspect --spec` 返回的 `recommendedTestScope.rowIds` 作为 selection 数组，不能用 all。smoke-scope 授权 JSON 同时传 `"scope":"IMPLEMENTATION"`，工具核对有效批准范围。空范围不启动。修改后先核对 modifiedRowIds，未实施行排除并记录原因。若范围缩小，只对原授权内实际修改行重新准备验证，COMPARE 保留原基线并核对可比性，不修改冻结记录。freeze 拒绝推荐范围内尚未实施的行。

先运行`sources <来源配置JSON> <runtime目录>`，任务绑定配置示例：

```json
{"taskFile":"任务文件路径","projectPath":"工程路径","sources":[{"sourceId":"app","scanCsv":"实际原扫描CSV路径","scope":"IMPLEMENTATION","selection":["完整rowId"]}]}
```

selection 必须为逐行确认的完整 rowId 数组，即使所有行均获批也逐行列出。sources.json由工具生成，保留原始CSV字节base64、SHA-256、各逻辑行和准确选择，不手改。

扫描输入按内容接入，历史 code-change-candidates.csv 与当前 scan-results-<批次ID>.csv 使用同一入口，不为改文件名复制第二套来源。保存完整原表及未选数量。历史全量记录仅供读取，不得据此重新执行。

COMPARE 在第 6 步的 before 归档成功后逐来源执行，AFTER_ONLY 在修改前执行 `smoke-scope <runtime目录> --source <sourceId> --task <taskFile> --project <工程> --input <实际测试授权JSON>`，输入为 `{"mode":"COMPARE","scope":"IMPLEMENTATION","selection":["完整rowId"],"answer":"实际用户答复","source":"可定位对话来源"}`；selection 为完整 rowId 数组，必须与 sources.json 的选中行完全一致。已有明确答复直接登记，不重复提问。命令在当前任务 decisions.runtime.selections 登记授权，并生成 test-spec.json 的 smoke 绑定和 requireFunctionalCoverage:true；已有测试点与缺口保留。assemble、freeze 和任务 CSV 回写核对当前授权。部分写入失败时回读进度和规格后重试同一决定，不编造新答复。COMPARE 的新冒烟必须存在逐来源 page-scope 绑定；即使全是无需适配或后台行，也显式登记空页面范围或不适用说明，不能省略整个页面阶段。旧专项计划保留原格式，但不能代替已登记的新冒烟任务。

来源配置可增加 `encoding:"utf-8"` 或 `encoding:"gb18030"`，使用导入回执或任务 inspect 的确定编码，不传 auto。GBK 历史输入按 gb18030 解析，原字节与 rowId 不变；该编码随来源冻结并用于重建、独立 CSV 及截图投影。旧配置和旧 sources.json 未提供 encoding 时仍按 UTF-8，旧对象不自动补字段。关联工程任务时还核对编码和全部逻辑行内容，原字节哈希相同不能替代解码解释一致。

模型按白盒分析依次生成以下文件：

```json
{
  "schemaVersion":1,
  "routes":[{
    "id":"home",
    "rowRefs":[{"sourceId":"app","rowId":"原字节sha256:1"}],
    "sourceEvidence":[{"path":"entry/src/main/ets/pages/Index.ets","startLine":10,"endLine":15,"text":"实际读取的源码片段"}],
    "steps":[{"action":"launch","target":"真实Ability"},{"action":"tap","locator":{"text":"真实入口"}}]
  }]
}
```

此为route-map.json。不可执行时steps为空并填写blockedReason。源代码应在修改前读取；保存完整必要函数/组件及直接调用关系。旧route-map继续兼容；新页面对比使用以下契约。

1. 第 5 步批准后，在含 `sources.json`、`route-map.json` 的目录逐来源运行 `page-scope <runtime目录> --source <sourceId> --task <taskFile> --project <工程>`。命令从当前原扫描、评估和有效批准生成 `routeMap.pageComparison`（schemaVersion=1、mode=COMPARE、bindings、gaps）。bindings 包含来源哈希及逐行批准、分类、动作和证据哈希，由工具维护。assemble 和 freeze 回读当前任务核对批准；历史 run 审计只消费冻结副本。
2. 用 `trace-page <工程根目录> <相对源码路径:行号[:列号]> [--task <taskFile>]` 反查所属函数/struct、已解析的本地 import 引用链、页面和入口路径。支持别名 import、main_pages、routerMap、NavDestination 及 push/replace/embed 静态边。输出为静态事实和候选，动态绑定与不唯一入口留在 unresolved，由模型核对实际消费关系。Kotlin 行在 trace-page 和 trace-pages 中均须指定原始扫描任务 `--task <taskFile>`。按[白盒分析](runtime-whitebox.md#白盒分析)保存原始别名和桥接证据。
3. 路线增加工程相对 `targetPage`、`pageCompareRowRefs` 和 `codeAnchors:[{sourceId,rowId,path,line,componentChain}]`。锚点文件与行号必须对应原 CSV；componentChain 保存具名函数/组件及其位置。页面路线每步有 desc，涉及页面切换时填写 expectPage。相同目标页可有多条路线，按各自真实入口保留。多个工程来源共用路线时，sourceEvidence 增加 sourceId，targetPage 增加 pageSourceId，代码锚点沿用自身 sourceId，避免同名相对路径串到其他工程。
4. pageCompareRowRefs 必须属于 bindings 中选中的获批必须适配/可选适配行；接受新行为也在内。每个获批行至少属于一个页面，或写入 `pageComparison.gaps:[{rowRefs,reasonCode,reason}]`；NO_VISIBLE_PAGE 用于 Ability 生命周期和后台逻辑等无可视页面项。无需适配行继续进入功能用例。顶层 `unresolved:[{rowRefs,reason}]` 保存尚未核实的动态路径；受影响批准行同时保留页面缺口，不能遗漏分母。

test-spec.json：

```json
{"schemaVersion":1,"points":[{"id":"confirm","rowRefs":[{"sourceId":"app","rowId":"原字节sha256:1"}],"routeId":"home","trigger":"实际触发条件","observable":"具体结果出口","expectationSource":"官方章节与获批spec的具体位置"}],"gaps":[]}
```

gaps每项为`{pointId?,rowRefs,reason}`；分支缺口必须写pointId。每个选中行至少有测试点或明确缺口，每个测试点的每个行关联都要有用例断言或该点缺口。

新建冒烟规格由 smoke-scope 设置 `requireFunctionalCoverage:true`：每个选中行及每个测试点的逐行关联必须有 functional 断言，或 `kind:"functional"` 的具名 gap。测试点缺口同时填写 pointId；行级缺口不能关闭另一个必要分支。纯截图/页面例不能替代功能检查；无可观察出口时记录缺口。旧视觉专项计划不自动当成全量功能测试。

有 smoke-scope 时保留工具按授权写入的 classifications，分片和手工合并均不再追加分类。独立输入的已有业务分类从第 5 步原评估复制到spec.classifications数组，每项为`{category,rowRefs}`，按原始行保存且不重复。分类使用无需适配/可选适配/必须适配/待分类/范围外。设备报告将 `待分类` 展示为评估待定。报告不从处理结论猜分类；旧输入未提供时明确显示未提供分类，不改变测试选择或分母。

test-cases.json 功能用例示例。将 rowId、起始页、状态和动作替换为本项目的事实，navigation 中逐步复制同一路线的 steps 并补充 id 和 expectAnchor。

```json
{"schemaVersion":1,"cases":[{
  "id":"C1","type":"functional","routeId":"home",
  "preconditions":{"startAnchor":{"text":"首页"},"state":{"input":""},"data":"读取输入框当前内容","reset":"清空输入框并确认内容为空"},
  "steps":["在首页输入 1234 后确认并读取结果"],
  "branches":[{
    "id":"B1","pointId":"confirm","routeId":"home","state":{"input":""},
    "statePolicy":{"kind":"STATEFUL","reason":"提交结果取决于输入框内容"},
    "reset":"清空输入框，复位后读取内容",
    "navigation":[{"id":"S1","action":"launch","target":"EntryAbility","desc":"启动应用","expectPage":"首页","expectAnchor":{"text":"首页"}}],
    "trigger":[{"op":"input","args":[{"key":"input"},"1234"]},{"op":"click","args":[{"text":"确定"}]}]
  }],
  "assertions":[{"id":"A1","branchId":"B1","pointId":"confirm","rowRefs":[{"sourceId":"app","rowId":"原字节sha256:1"}],"kind":"functional","beforeExpected":"1234","afterExpected":"1234"}],
  "capturePoints":[{"id":"result","branchId":"B1","assertionIds":["A1"]}]
}]}
```

kind 为 functional 或 visual，视觉必须有采集点。预期可以是 JSON 值。旧计划使用 allowedDifferences；新任务同时使用下文的 allowedDifferenceIds 绑定具体依据。phaseLocators/phaseActions 按名称保存 `{before,after,source}`，操作清单通过 locator/action 读取。标识使用 ASCII 字母数字、下划线、短横线，不得包含路径。可选的 timeoutMs 为 1 到 600000 的整数，默认 120000，用于限制整个用例进程。

第 6 步原包归档后运行 `page-cases <runtime目录>`，按 targetPage 合并入口并生成每页一个 `type:"page"` 用例；同页多入口记录在 routeIds，断言仍绑定各自 pointId 和 rowRefs。命令原子追加到已有 test-cases.json，保留功能用例；重复标识报冲突并保留原文件。生成物带 `draft:true`：根据原源码及获批 spec 填写真实起始锚点、前置数据/实际读取、分支复位、阶段判据和 allowedDifferences 后移除 draft，assemble/freeze 才接受。

每个必要分支声明一个 target 采集点，记录触发分支后的完整目标区域；JSON 操作按“复位并核对数据→该路线导航→触发分支→target”填写。确认/取消/Toast 等不能共用最后一张图。只执行冻结路线，逐步核对 expectPage，歧义再观察一次仍不唯一即受阻。

页面判定保存于 `judgments.json.pageChecks`。新页面用例带 pageJudgmentVersion:2，每个分支恰有一项判定，绑定本分支关联行和两阶段同点证据。页面判定与逐阶段断言的提交方式见[宿主视觉判定](runtime-visual-judgment.md)。审计按分支计算关联行，HTML 按页展示各分支结果。历史计划保留整页判定兼容。


已由原始源码确认的 NO_VISIBLE_PAGE 在审计中单列 applicable:false、NOT_REQUIRED，不计页面对比分母，也不阻止功能验收。动态路径找不到、数据不足或尚未读图仍为 UNVERIFIED，不借“不适用”关闭缺口。

### 具名分支与操作版本2

新冒烟的每个用例包含 branches。每个分支为 `{id,pointId,routeId,state,statePolicy,reset,navigation,trigger}`，断言和采集点填写 branchId。navigation 逐项复制对应 route 的全部步骤，增加顺序 ID `S1`、`S2` 和实际唯一 expectAnchor；其 action、locator、参数和 expectPage 与原路线一致。launch 的 target 必须对应真实包的 Ability 或 module/Ability。trigger 是冻结的 `{op,args}` 操作数组，只包含触发本分支的点击、输入、滑动、返回或有界等待。阶段差异可用 phaseTrigger 引用已声明的 phaseActions（值为两阶段触发数组），导航可用 phaseLocator/phaseAnchor 引用 phaseLocators，均保留 before、after 和 source；trigger 与 phaseTrigger 互斥。

每个新分支填写 `statePolicy:{kind:"STATELESS"|"STATEFUL",reason:"具体依据"}`。STATELESS 只适用于确无影响结果的可变数据，state 必须为空；STATEFUL 必须列出非空 state，reset 描述实际恢复方法。在 verify_preconditions 执行复位动作，调用 reset_done，再读取状态并 data_ready；复位前的观测不能证明复位后的状态。重启应用和覆盖安装不会自动清理登录、权限、数据库或服务端状态。无法建立和观察关键状态时写具名缺口。

scripts 为具名分支生成版本2骨架：`{"schemaVersion":2,"branches":[{"id":"B1","verify_preconditions":[],"navigate":[{"op":"route_step","args":["S1"]}],"verify_target":[],"scenarios":[]}]}`。每分支四段分别填写：真实复位并 data_ready → 全部 route_step → 只读目标核验 → trigger_branch、读取触发后的实际值并 check、target 采集。无截图的功能例也要 trigger_branch，再观测结果；不得用触发前保存的值或预期常量作为实际结果。非空复位状态和 check 的各实际值必须来自 tree/require_visible 等观测的 $ref。

执行器为每分支重新启动应用，执行冻结路线并核验每一步锚点，登记独立 dataState、导航步数、时间和状态。分支受阻后继续其他独立分支；功能 FAIL 保留断言并继续采证。审计按 assertion.branchId 读取回执，不能把兄弟分支的成功复位或截图当成本分支的证据。旧无 branches 的用例继续使用版本1。

### 现有布局预查

将已观察的布局按实际执行时点写入 runtime 目录的 `target-layouts.json`。`layout` 是相对于清单的文件路径，`phase` 填布局实际来自的 `before` 或 `after`。

| 检查位置 | 条目字段 | 对应布局 |
| --- | --- | --- |
| `preconditions.startAnchor` | `caseId`、`phase`、`layout`、`check: "start-anchor"` | 应用已到用例起始页，尚未执行业务导航 |
| 导航目标或完成锚点 | `caseId`、`branchId`、`phase`、`layout`、`routeStep`，`check` 填 `target` 或 `anchor` | `target` 用操作前布局，`anchor` 用该步完成后布局 |
| 分支触发目标 | `caseId`、`branchId`、`phase`、`layout`，多步触发可填从 0 开始的 `actionIndex` | 对应触发动作开始前的布局 |
| 功能断言取值 | `caseId`、`branchId`、`phase`、`layout`、`assertionId`、`check: "assertion"`。旧无分支用例省略 `branchId` | 产生断言实际值的读取发生时的布局 |

起始锚点为用例级字段。定位需要限定容器时，在用例的 `preconditions` 加 `startScope`，例如按真实容器 `key` 定位。`seal-spec`、`check` 和 CLI `freeze` 与正式执行使用相同的可见性及作用域规则。预查报错包含阶段、用例字段和匹配数，便于区分零匹配与同名歧义。`checkedTargetLayouts` 统计已登记并通过的条目数。尚无相应布局时，由正式运行核对。

断言预查从脚本的 `check` 追溯到实际取值操作。支持直接引用 `require_visible`、`wait_visible` 或 `observe.node` 保存的节点结果，以及经 `locator` 取得的阶段定位。预查核对节点、作用域和读取字段是否存在。依赖运行中数据生成的选择器交由正式执行核对。功能通过仍依据正式断言结果。

执行 `assemble <runtime目录>` 生成 plan.json，再用 `scripts <runtime目录>` 生成 `scripts/<caseId>.json` 骨架。按[测试设计](runtime-case-generation.md#json-操作清单)填写四段操作，复核计划后 freeze，保存用例与操作清单的完整快照。运行后改动原计划不会改写历史证据。

### 修改前冻结测试语义

COMPARE 在第 6 步原包归档后生成并完成用例，移除 draft，再执行 seal-spec --before。AFTER_ONLY 在修改前执行 seal-spec。新 smoke 授权携带 testContract:3（历史 2 按原契约读取），并要求 semanticBaselineRequired:true，不能通过删除字段降级。命令核对真实任务授权，将逐行必要分支、路线语义、阶段预期、状态策略、采集关联和允许变化写入只写一次的 semantic-baseline.json，保存原始调用/白盒源码哈希及依据原文副本。尚未取得的设备定位可在第 8 步补充；业务预期、必要分支、状态和允许差异不能随 after 表现改写。seal-spec 写入前核对原始源码片段、目标页和组件链物理路径，输出 requiredBuildInputs。before 构建前按第 6 步使用 before-inputs 汇总上述文件，seal-spec 回读当前输入再校验。新 COMPARE 授权记录原阶段目录；已有 after 归档时沿用原基线定点复验。需要改变冻结业务路线或判据时，返回第 5 步记录差异和真实的新确认来源，作为独立恢复批次交付。仅非独立基线允许 draft 页面用例，语义字段与状态策略须已完成；assemble/freeze 仍要求完成执行草稿。

新任务允许变化在 `test-spec.json.allowedChanges` 定义：`{id,rowRefs,approvalId,description,specSource:{path,sha256},officialSource:{path,sha256}}`。specSource 指向 record-approval 保存的实际批准快照，哈希与对应批准一致；officialSource 指向已读取并保存的官方原文。工具读取两份文件校验哈希并归档副本，语义是否确实支持变化仍由宿主核对。断言及相关测试点通过 allowedDifferenceIds 引用这些编号；功能断言两阶段预期不同也须有绑定。pageChecks 的 EXPECTED_CHANGE、checks 的 ALLOWED_CHANGE 必须引用本分支允许的编号，不能只填写任意来源文本。

新 COMPARE 先归档 before，再独立冻结业务判据；after 配置引用独立基线。AFTER_ONLY 只归档 after，该阶段凭据携带修改前的内嵌语义基线。新 COMPARE 基线须早于 after 构建，冻结时核对 before 构建输入与原始源码哈希。AFTER_ONLY 基线同样须早于 after 构建。freeze 对照归档副本核对最终计划，缺失或改变时保留不可执行原因。独立的新语义设计使用新目录，保留原基线和变更原因；涉及业务预期或批准变化时返回第 5 步，不覆盖历史 run 或重贴旧包。复验可以选择获授权行的子集，不能删除所选行原来的必要断言。

**独立原包流程。** 归档原包后执行 `seal-spec <runtime目录> --before <packages目录>`。命令返回 `checkedBranches`，统计已通过执行器语法检查的分支。用于页面定位的 `wait_visible` 可在操作脚本的核验段使用。冻结路线使用导航锚点表达等待，分支触发使用执行器支持的触发动作。现场核实优先复用同原包、同设备的既有观察回执和对应布局，按需补查缺少证据的页面。封存时可传 --observed 绑定原包观察。原始源码、状态、操作语义、阶段预期及必要分支在修改前冻结。

封存前会核对已有操作清单中的功能实际值、状态与复位顺序，检查可确定的观测类型，如 `observe.present` 对应布尔预期。留待第 8 步完成的操作、断言或布局在 `pendingChecks` 列出。启动遮挡声明使用 `preconditions.startupPopups`，每项为 `{id,container,button}`。声明与原始判据一同冻结，before 和 after 独立记录实际动作。

`observe-before` 一次启动应用并采集三次布局，采集间隔为 2 秒。变化前的布局写入 `startup-1.json` 或 `startup-2.json`，最后一帧写入 `layout.json` 并采集对应的 `screen.jpeg`。命令摘要的 `layouts` 列出可读取的末帧与早期帧。该观察只采证，隐私和权限仍由授权决定。

提供 `--observed` 时，封存器核对各观察布局的哈希，再离线用末帧检查各用例，返回 `startupLayoutChecks`。起始锚点和各分支首个 `launch` 完成锚点均唯一可见时为 `READY`。只见起始锚点、识别到未声明的弹窗、已核对允许关闭的弹窗但缺少关闭后现场，或该帧缺少足以确认页面的证据时，分别记录原因并列入 `pendingChecks`。明确的同名歧义及不可操作的关闭按钮会在封存前报错。缺少启动证据时保留正式执行检查。`checkedTargetLayouts` 统计人工登记的相应步骤布局。历史单帧回执继续可读。

恢复批次准备前执行 `check-recovery <原正式run目录> --source <来源> --row-id <完整原始行ID>`，只读核对该行调用、原白盒路线和 before 归档的源码基础。`ORIGINAL_SOURCES_BLOCKED` 给出不一致原因，此时保留该行未验证，无需准备新用例或重建 after。`ORIGINAL_SOURCES_VERIFIED` 只确认原路线的源码，拟新增的文件与白盒事实仍须在封存时核对。

### 风险路径检查

每批 merge-parts 基于全部已收路线重新计算自动页面缺口，后续可达入口可消除自动缺口。保留人工缺口，若与显式关联冲突则先复核。check-plan 汇总路线和白盒证据问题。封存前运行 seal-spec --check-only，保留所有错误，修正后再正式封存。

定位修订使用 `revise-locators <runtime目录> --input <修订数组文件> --output <新用例文件>`。准备目录保留原 semantic-baseline.json。每项形如 `{"caseId":"page1","trigger":"act","phase":"after","step":0,"arg":0,"key":"submit","type":"Button"}`。序号从零开始，只给已有 key 的 phaseActions 选择器补充 type。将新文件作为后续草稿的 test-cases.json，重新检查并沿用原基线冻结。业务预期、触发条件、授权或允许差异变化须返回第 5 步，禁止重封覆盖旧判据。

`check-plan` 的 coverage 与 `seal-spec --before <阶段包目录> --check-only` 按来源和原始行统计。completePlanRows 为具备功能断言且无已知缺口的行，partialPlanRows 为仍缺部分判据的行，gapOnlyRows 为无可执行功能断言的行。risks 给出需人工核对的分支。--check-only 执行同样的离线校验，不写基线、不采正式证据。使用已有观察时同样传 --observed，补充布局用 target-layouts.json。

优先复用布局。仅在授权内对已归档 before 的高风险路径预演可复位导航，核对启动遮挡、前台窗口、转场后唯一锚点、延迟渲染、滚动容器、输入后键盘及登录态。不能复位或缺少登录、清数据、支付授权时保留缺口。预演不计通过，不触发未授权动作，不为 AFTER_ONLY 新增原包。误入其他应用时停止分支，不按猜测坐标继续。

按初始状态组织分支。相同前置失败后等待状态变化，独立路径继续。重试记录来源、修订、受影响分支和新增通过行。涉及冻结触发参数、滑动、边界坐标、业务输入、收键盘动作、路线或预期变化的，按 check-recovery 新建恢复批次，重新封存并重跑两个阶段。定位或等待修订须保持业务身份唯一且通过原校验。

修改前执行 `ready-before <after配置JSON>` 校验原包身份和原始输入。默认省略 beforeTrials；历史配置显式提供该字段时沿用原分支准入规则。定位或导航锚点可以在当前准备目录修订，再 assemble/freeze 为新 run。生成页面分支按 routeStep 引用路线步骤，只填写实际锚点，完整导航由工具写入 plan。

## 阶段包

第 6、7 步使用构建入口的 `--inputs`、`--artifacts` 和 `--phase-archive <配置JSON>`，同一次调用完成真实构建和归档。配置示例中的目录和基线路径换成本次绝对路径，包身份填写项目实际值。

```json
{"packagesDirectory":"实际 packages 目录","phase":"before","deviceKind":"physical","original":true,"evidenceVersion":2,
 "product":"default","module":"entry","package":"example.app","ability":"EntryAbility",
 "target":"5.0.1(13)","compatible":"5.0.1(13)","sourceDescription":"修改前原始源码和 SDK 配置"}
```

COMPARE 的 after 使用相同 packagesDirectory 和 evidenceVersion，phase 改为 after，target 填实际升级目标，并传入 `semanticBaseline` 路径（默认省略 beforeTrials）。独立语义基线存入新 run 的 inputs 目录。

AFTER_ONLY 直接使用 phase: "after" 和实际包身份，`semanticBaseline` 填修改前 `seal-spec <runtime目录>` 返回的文件，省略 original、evidenceVersion 和 beforeTrials。构建命令仍提供 `--inputs`、`--artifacts`，基线副本随 after 归档供 freeze 核对。历史 COMPARE 的内嵌基线继续按对应历史契约读取。

真机构建前按工程根 build-profile.json5 中的目标 product 核对签名引用。优先读取 .sign/sign-config.json5，文件不存在时兼容 .sign/sign-config.json。独立文件中该 product 的 signingConfig 优先，同名 signingConfigs 方案优先使用独立文件，其余沿用根配置。只读检查，不复制独立签名文件到构建输入或报告。构建后核对 HAP 签名块。签名块检查只确认签名存在，设备信任与可安装性由实际安装回执确认。使用 `--skip-install` 复用现有依赖且编译成功时，before 和 after 均可归档，归档回执保留安装状态 `SKIPPED`。阶段归档成功返回 `result.archive.status: ARCHIVED`。如果构建成功但归档失败，返回 `BLOCKED` 和非零退出码，并保留真实构建回执。

未显式设置 target 的原始 before 可用 `"target":"FROM_PACKAGE"`，仅接受绑定根配置、唯一 product、真实构建回执及 pack.info 的原包，归档中保留 targetSource 和原始编码。after 必须声明目标。原包的配置记录继续注明未显式配置。对比按原始编码与 API 级别分别判断，同级异码显示 SAME_API_DIFFERENT_TARGET，缺少级别时不推断跨级。包内字段冲突或身份不符时停止相关对比。

构建输入和原始输出仍在时，可运行 `archive-receipt <构建回执JSON> <阶段配置JSON>` 完成归档。复用已有原工程构建时，传 `--inputs <before-inputs返回的完整数组>` 核对回执是否覆盖当前验证所需文件。工具校验原始物理路径和哈希，归档完成后再切换源码或执行下一次构建。保持原 before 归档，源码状态按[断点继续](troubleshooting.md#断点继续)核对。

恢复历史阶段归档时，在第 6 步修改前执行`archive <packages目录> before <真实构建凭据JSON>`；after在第 7 步完成最终构建后归档。凭据必须来自真实工具操作：

```json
{
  "phase":"before","original":true,
  "product":"default","module":"entry","package":"实际bundleName","ability":"实际Ability",
  "target":"实际原target","compatible":"实际compatible",
  "sourceDescription":"原始源码/配置及HAR消费依据",
  "inputs":["实际源码文件","实际构建配置","实际消费的HAR文件"],
  "artifacts":[{"path":"实际本次HAP路径","signed":false}],
  "build":{"command":"真实完整构建命令","cwd":"真实工程根","log":"实际日志文件","exitCode":0}
}
```

工具保存输入哈希、原始文件副本、构建日志和包副本，阶段目录只写一次；先在临时目录完成校验，再发布有效阶段，失败清理本次临时产物，不删除既有成功阶段。inputs 必须对称列出前后相关业务源码、helper、模块/根配置、实际消费的 HAR 与 SDK 元数据，不能 before 只列配置、after 才列源码。新冒烟构建使用[构建输入绑定](verification.md#完整构建与产物)的 --inputs 和 --artifacts；阶段凭据的 build.receipt 指向真实 receipt.json。archive 核对构建前输入、构建后产物与当前归档的一致性，保存 buildBinding；构建后变过的输入或包拒绝归档。freeze 要求新冒烟包均有该绑定，核对前后输入集合及原始白盒片段与 before 源码。未提供绑定的旧包可历史报告，不能支撑新冒烟通过。从包内module.json读取原始target/compatible/版本/模块/Ability，安装后与设备返回的原值核对。它不证明 original 声明是否真实；模型必须按第 6 步实际时序构建归档。HAR文件不是可安装宿主。

两个实际包 target 相同时，manifest/audit 的 comparisonBasis 为 SAME_TARGET_REPAIR，报告明确这是修复前后对比，不证明 target 升级效果。target 不同为 TARGET_CHANGE；同设备同系统仍不能验证系统整体切换带来的变化。配置缺省值不代替包内事实，发现与评估前提冲突时先修正版本记录、方案预期及受影响决定，不强行制造低 target 基线。

## 冻结、执行与交付

规格或用例补全后重新 assemble。scripts、check 和 freeze 会拒绝与当前来源、路线、规格或用例不一致的 plan.json。分支 wait 参数以秒计，范围 0 至 30。

`assemble`、`check`、`seal-spec` 和 `freeze` 核对已完成用例的导航字段。`tap` 和 `input` 都需要定位器，`input` 的 `text` 单独填写要输入的内容。搜索框的 `hint` 属于定位器。错误会指向具体用例、分支和字段，例如 `navigation.S5.text`。修订路线时按 `routeId` 和稳定的 `S<n>` 步骤 ID 对齐，修改后回读 assemble 展开的步骤再冻结。

先运行 `check <runtime目录> --python <解释器>`，仅验证 JSON 操作、声明及观测引用，不导入 Hypium、不连接设备。freeze 命令也执行这项检查，失败不发布新 run；预检查成功不代表业务通过。版本1和版本2操作的非空 data_ready 实际值均须来自设备观测的 $ref，不能填写 CLEARED_NOT_LOGIN 等状态常量；check 同样拒绝预期常量和动作前的失效观测。空 state 只适用于有依据的无状态场景，不代表登录、权限或数据库已清理。

执行配置：

```json
{"mode":"COMPARE","packagesDirectory":"实际packages目录","device":{"serial":"明确序列号","api":"实际API字符串","kind":"emulator","instance":"已核实的实例或真机归属"},"python":"独立环境Python绝对路径","hdc":"真实HDC路径"}
```

模式为 COMPARE 或 AFTER_ONLY，设备 kind 为 emulator 或 physical。运行 `freeze <runtime目录> <执行配置JSON>`，使用返回的绝对路径执行 `run <run目录> --python <本地Python> [--hdc <本地HDC>]`。显式传入的可执行命令必须与冻结配置一致；run/trial 省略 --python 或 --hdc 时沿用 manifest 中的值。已安装 worker 在连接设备前校验各例操作清单。缺少阶段包时保留具名 packageIssues 和可生成报告的快照，不启动设备、不补造 before。不得另行安装 after 抢跑。包级失败停止。单例受阻继续独立例，同一阶段连续两例所有分支都因同一共用起始锚点无法唯一定位时停止批跑。安装签名冲突时保留回执；清数据或卸载另征用户明确同意。

需要程序化调用时使用 `freeze <runtime目录> <执行配置JSON> --json` 并检查退出码，只消费成功返回的 runDirectory。直接执行模式且阶段包齐备时，nextArgs 给出正式运行的参数数组。生成、check、freeze 任一步失败立即停止，不用 ls 最新目录、输出截断管道或旧 run 代替本次结果。前台运行或通过任务工具持续接收进度；禁止用长时间 sleep 和 PID 存活代替执行状态监测。

直接执行 `run <run目录>` 进行正式配对采证。新建的直接对比 run 只接受正式执行。受阻时依据本轮现场修正定位，在新 run 中正式复验。旧 run 保留其冻结的准入规则。

`timing <区间JSON>` 接受数组，字段为 phase、startedAt、finishedAt 和可选 timeoutMs，时间为 ISO 时间或毫秒时间戳。用单独阶段标注答复等待、连接中断、跨轮等待。相同阶段的并发区间取并集，recordedMs 为全部已知区间并集，跨阶段可能重叠，不要相加。超预算项进入 anomalies，未取得时间的记录列入 unknown。只使用阶段名称与时间，不传命令参数或账号。没有宿主排队或回传证据时不推断停顿原因。

每次试跑和正式执行的 `case-end` 给出用例进程耗时 `durationMs` 和失败断言数。存在失败时从 `failures` 读取分支、断言编号、预期和实测值，按阶段与同例 result.json 核对。一条断言可关联多行，交付时采用 audit.acceptance 的行数。正式执行用 execution.json 的 startedAt / finishedAt 统计预检、安装和用例执行的总耗时；旧回执缺失的时间项保留未知。

分支阻断时，worker 在重启应用前尝试保存现场和布局。完整覆盖、验收计数、页面判定和 CSV 验证引用使用正式采证。旧准入模式的试跑诊断按原回执展示。

导航锚点成立、场景步骤受阻时，先用触发前与阻断现场的布局核对业务对象是否出现、是否位于正确容器，再修订实际触发或定位。动态搜索按可复现的业务对象定位。仅命中公共单位、占位文案或任意结果不足以确认对象；保留具体缺口并点选受影响分支复试。

运行每15秒输出当前用例及最近进展；worker 输出不含输入值的操作进展，60秒无进程输出按 PROCESS_IDLE_TIMEOUT 停止并回收进程树，单例总预算仍受 timeoutMs 限制。锁屏10106102、设备离线、进程异常或超时立即停止本轮，保存已取得证据，不继续切包或重放全套。普通单例定位受阻仍允许独立例继续。FINISHED 只表示调度结束；命令另列 blockedCases、blockedBranches、failedAssertions，正式运行存在受阻或失败时退出码为 2。双阶段试跑取得准入回执时仍可能含有失败断言，须逐项核对。

阶段安装使用[共用安装判据](verification.md#单次设备验证)，完整记录每件附件的 stdout 和 stderr。所有附件取得成功回执并核验阶段主包身份后才运行用例。

每例的前置操作必须实际复位、读取并调用 data_ready，与 state 比较，无法复位即受阻。进程记录功能断言、采集点、时间、清单和证据哈希。截图和布局树顺序采集，瞬态场景必须核对文件的实际内容。阶段结束与切包之间有顺序记录。

run 保存 inputs/plan.json、scripts、内置 Python 封装快照、阶段包与日志。before/after 各自保存用例 attempt 目录。新用例或重试使用新的 run，保留旧 attempt 和原始 before 归档。历史 Python 用例可用于生成报告，重新实测需填写 JSON 操作清单并重新冻结。报告和 CSV 取证使用当前安装的解码器，不执行归档中的代码。

修复或补测使用 `regress <原run目录> <新执行配置JSON> <runtime目录>`。配置沿用原 mode，packagesDirectory 指向原始 before 和新归档 after；可给 caseIds 明确范围，缺省区分需要设备重跑与仅缺宿主判定的项。证据完整且只缺判定时返回 JUDGMENT_REQUIRED 及原run和caseIds；直接补 judgments 后 report/csv。混合情况返回 pendingJudgmentCaseIds，其余项创建新run；显式 caseIds 仍可要求重测。工具复用原用例与 JSON 操作，按共享行展开必要兄弟分支，并在返回值及 inputs/regression.json 明示展开范围。页面批准仍核对当前任务；预期或路径已变化时重新设计，不修改旧 run。新 run 不复制旧截图、执行或判定，也不继承旧 PASS；重新执行两个阶段。原始 before 的附件哈希不一致即拒绝。

有视觉项时先按[视觉判定](runtime-visual-judgment.md)登记实际观察。每轮用下述 `csv` 命令从同一次审计写出 run 内的 `audit.json`、`screenshots-by-source.json` 和单轮 HTML，并登记审计引用。缺少判定时行级结论保留 UNVERIFIED。

当前 after 构建和各轮审计登记完成后，执行 `report --task <taskFile> --project <工程>`。命令校验已登记的扫描、冻结运行和证据摘要，在 `upgrade/` 根部生成或原子更新该工程的测试报告，与 `api-adapt-report.html` 同目录。首个登记的工程使用 `test-report.html`，其他工程使用 `test-report-<工程键>.html`。命令返回实际地址和精简 `rows`，其中包含该行采用的 run、覆盖、验收状态和未完成原因。页面、断言、截图及链接按采用的行级证据来源解析。前后对比只汇总相同源、冻结基线、设备和阶段包的结果。局部缺证时继续引用已有完整结论。未验证行已有实测或阻断证据时，后续未执行该行的轮次不覆盖现场。同一行的两个阶段不可跨 run 拼接。不同条件、被替代或证据失效的运行在历史中注明。工程任务的旧式 `report <run目录> <交付目录>` 仅供单轮内部审计。独立使用的单轮报告入口沿用原交付行为。

`csv <run目录> <sourceId> --task <taskFile> --project <工程> [--output <实际输出CSV>]`重新审计、登记runtime验证引用，直接读取当前分组投影并附加截图，不再传逐行处理JSON。冻结分类只表示当时测试范围，不能覆盖当前评估分类。任务中的冒烟测试以 `purpose: SMOKE` 登记。修改前按授权行确定测试预期，冻结运行和正式执行时只允许授权范围内实际修改的行。未实施行排除并记录原因，保留原修复决定和处理结论。验证按逐行状态投影，单行失败不扩散到整个引用；包级阻断仍影响全部相关行。后续源码变化按阶段输入快照标 STALE，不能用登记时的新哈希包装旧结果。用户编辑过的输出自动另存，返回路径写入progress供后续报告和verify使用；第 9 步再次生成保留同一审计截图，未选或无有效业务图留空。旧四位置参数保留独立输入兼容；任务目录内必须核对当前分组，冲突拒绝。

覆盖、功能、视觉、可比性分别统计。业务失败可属于完整实测，前后共同失败可以可比；必测点/分支有缺口则该行不完整。有效截图只关联其声明断言的行，不能把首页、诊断或相邻分支的图填到其他行。

新冻结 JSON run 的 report 和 csv 图片解码优先使用 manifest.python，与本轮执行保持一致；历史归档仍使用本地 RUNTIME_PYTHON 或系统解释器，归档目录内的可执行文件不得作为解码器。错误同时显示解释器与具体 stderr，不把缺 Pillow 统称为图片损坏。视觉判定先通过 judgments 命令取得草稿，新契约在 reviews 的每张目标图条目填写 targetFullyVisible，填写 observationsFile 后用 judgments --observations 登记；按[逐图审阅规则](runtime-visual-judgment.md)填写；缺图、缺审阅、缺判据均保留 UNVERIFIED。

audit.acceptance 与 CSV 验证引用使用同一逐行判据，分别列出 selected、passed、failed、unverified；不能用完整实测数或进程退出0替代通过数。csv 命令已按全部选中行登记逐行状态，无需再拆分“通过行”手工重复登记，不直接改 progress.verification 冒充通过。第 9 步核对报告和 CSV 待办，结构与投影校验通过只证明一致性。范围缩小、无法触发或无代码修改的行仍保留在原授权分母和未验证项中。

生成 `judgments <run目录>` 后，填写返回的 observationsFile，再用 `judgments <run目录> --observations <JSON>` 只提交本次观察。输入包含 runId、reviewer，以及需要填写的 reviews、checks、pageChecks。逐图 reviews 用 phase、caseId、captureId 指定，写 imageObservation、layoutObservation 和目标图的 targetFullyVisible。页面用 caseId、branchId 指定，写 difference、reason，确认两个阶段分别满足判据后才填 stageExpectationsMet:true。工具从本轮模板保留路径、哈希及证据关联并登记审阅时间，再按完整提交的同一规则审计。由正式审计生成报告和 CSV；各阶段只补录尚无来源的业务判断。

新独立基线（schemaVersion 3）分别保存两个阶段业务触发的控件、所属列表对象、输入和点击位置。相同稳定 key 可补充控件类型，导航锚点和脚本中的滚动定位可按现场修正。替换触发控件、所属对象或边缘判别位置时，保留原证据并回到第 5 步确认新的测试设计。历史基线沿用归档时的比较规则。

正式 run 的摘要给出 `firstIssue` 和 `repeatedIssueCount`。先读该阶段和分支的原因、实际值或布局。用 `run <新run> --retry-from <原run> --case <用例> [--branch <分支>]` 将自动复验限制在指定范围，回执保存来源和实际复验分支。用例及分支范围与行级范围择一。沿 `--retry-from` 连续两轮出现相同问题时，在修正分支执行输入后定点复验。如果变化发生在设备端，先让设备显示分支预期状态。运行 `capture-retry <原run目录> --case <用例> --branch <分支>`。采集器核对分支的 `retryAnchor`，未指定时使用最后导航步骤的 expectAnchor。把返回的 file 原样传给新运行的 `--retry-evidence`，不得手写文件名或用描述替代。执行器在启动前校验原回执、应用、设备、分支、采集时间、文件摘要和当前状态。普通复验将尚无变化的重复分支列入 `deferred`，有独立进展的分支继续；补齐整行时等该行所需分支具备复验条件。后续处理暂缓分支时从记录该失败现场的原 run 发起行级复验。

正式执行的 `case-end.diagnostics` 保存阶段、用例、分支、步骤或断言、原因码及原始回执；整轮或阶段阻断随 `blocked` 事件保存。CLI 摘要给出诊断总数和代表问题。审计核对后输出 `issues`，包含原始行关联。工程报告按行显示采纳 run 的诊断。「运行记录」沿已登记审计的 `retryFrom` 追溯任务证据目录内的历史执行，核对回执摘要、冻结计划、来源、基线、设备及阶段包。未登记 CSV 的轮次可查看历史诊断，缺失或失配的归档会在相应链路标注。验收、截图和断言取自已登记且实际采纳的证据。

**失败后的定点复验。** 先读 case-end 的 blocked（分支、阶段、原因）或 failures（断言、预期、实际值）。共享起始页受阻时只选一个代表分支，已知只有 after 受阻时只诊断 after。修正定位后在同一准备目录重新 assemble，用成功输出的 planSha256 传给 `freeze … --plan-sha256 <摘要> --json`。新直接执行 run 可用 `run <新run目录> --case <caseId> [--branch <branchId>]` 正式复验所选范围，before/after 各跑一次。未执行分支和原分母保留，涉及共享路线或需要完整验收的行须覆盖全部必要分支。旧 run 的通过结果不能拼入新 run。

导航受阻时，`case-end.blocked` 和 `firstIssue` 中的 `navigationFailure` 给出 `stepId`、动作、失败字段、实际使用的定位器与预期完成锚点。`check: "action"` 表示动作阶段受阻，`check: "anchor"` 表示动作结束后未通过完成锚点核验。

`check` 为功能断言列出 caseId、branchId、assertionId、阶段预期、观测操作、定位器和实际读取字段。按目标控件读值，到页锚点另用于导航。精确匹配了节点文本又读取同一文本、且与两个阶段的相同字符串预期必然冲突时，检查会在设备执行前失败。动态属性、阶段差异及业务目标仍按实际判据核对。

`judgments` 输出 reviewPairs，同一 case 和采集点的 before/after 图片及布局路径并排给出，路径相对当前 run。结合分支判据一次查看同点证据，再用 --observations 提交。交付先读 report 的 compared、acceptance 及任务 `csv validate --summary` 的 runtimeScope：pendingSelected 是设备授权范围内的任务待办，pendingOutside 是设备范围外的任务待办，二者相加为任务 pendingCount。pendingExamples 最多展示十条，完整列表用 --details。
