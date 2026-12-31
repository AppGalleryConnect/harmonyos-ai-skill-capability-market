# 真实验证与工具操作

本页提供环境、检查、构建、产物和设备操作方法，由所选功能主流程确定执行时机、授权与完成判据。工具提供事实，模型组织任务和解释结果；固定构建取证入口仅顺序执行已选定命令并保存真实回执，不负责适配判断或选择任务。每次验证记录完整参数、cwd、所用版本、退出码、日志和对应输入/产物。

## 环境与依赖

### 找到并核对工具

直接运行内置环境检查。工具分别从 `--sdk`、`--deveco-home` 读取用户提供的 SDK 和 IDE 路径，每项显式参数优先于其对应的环境变量 `DEVECO_SDK_HOME` 或 `DEVECO_HOME`。两项都有时分别使用。只有 SDK 时，工具接受根目录或 `default`，从 SDK 根的上一级定位 IDE。只有 IDE 时，工具使用该安装自带的 SDK，macOS 的位置是应用包内的 `Contents/sdk`，Windows 的位置是安装根内的 `sdk`。推导成功就继续。

用户未给路径且两个环境变量都缺失时，macOS 只检查 `/Applications/DevEco-Studio.app` 是否存在。该目录存在时核对这套安装，缺失时返回 `SDK_PATH_REQUIRED`。Windows 直接返回同一错误。收到该错误立即进入下方的 ask 分支，禁止为补路径枚举目录、搜索 `PATH` 或查询注册表。已经选定路径且验证失败时，按实际路径和错误处理。

```console
node "<skill-root>/scripts/scanner/bin/harmony-api-scan.mjs" inspect-environment --task "<绝对taskFile>" --mode "<upgrade或deprecated>" --project "<已登记工程>" --to "<目标>" --output "<本次环境JSON绝对路径>"
```

用户给出 SDK 路径时，在上述命令补上 `--sdk "<实际SDK路径>"`。`--to` 使用已确认的精确扫描终点，仅知道目标 API 等级时可先传等级检查 IDE 门槛，SDK 覆盖按实际扫描终点核对。后续复用返回的 `sdkRoot`、`sdkDefaultRoot`、`sdkPackagePath` 和 `contentsRoot`，分别对应 SDK 根、default 目录、SDK 元数据文件和 IDE 实际根。保存的环境 JSON 绝对路径可传给主 agent 和子 agent。

目标未定时省略 --task、--mode 和 --to，仅以实际编译 SDK 检查工具链覆盖，不因此替用户确定 target。IDE 可传 macOS .app 或 Contents，以及 Windows 安装根；SDK 可传根或 default。命令只读固定元数据/工具候选，并行查询 Node、Java、ohpm、Hvigor 版本，每项最多10秒，返回路径、原始输出、退出码及 AVAILABLE/MISSING/FAILED/TIMED_OUT；不加载规则、不扫描源码、不执行 install。优先复用该结果，同一工具链不重复多轮查找；未传 --project 时使用调用者 cwd，不默认进入 IDE 安装目录。失败或成功但空输出时 version 为 null，异常在 stderr/error 中保存。--output 由工具创建父目录并写入与标准输出相同的完整 JSON，后续构建直接复用，不通过 shell 重定向或反复探测生成。SDK根及default目录按scanner真实help支持输入；API26需实际能覆盖目标的IDE26+，API24需6.1.1+。Node20+，Java17+。编译SDK可以高于配置target，二者分别记录。

环境预检、规则检查和扫描使用同一套目标校验。内置发布阶段或已选 SDK 与规则资源足以确认目标时，直接核对本机覆盖，跳过发布状态查询。需要补证时，默认通过华为知识库核对[官方发布清单](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/overview-allversion/)和对应版本概览。环境回执的 `targetResolution` 保留实际版本、证据来源和所需 DevEco 版本，使用官网时同时记录查询时间和链接。设置 `HARMONYOS_KNOWLEDGE_OFFLINE=1` 时使用本地证据，证据不足则标记为发布状态待核实。扫描阶段的变更资料继续按任务的资料来源设置读取。

兼容状态为 `TOO_OLD` 或 `UNRESOLVED` 时，返回的 `message` 说明原因。工具链过低时附[华为官方下载中心](https://developer.huawei.com/consumer/cn/download/)。按[工具链不满足目标时的提问](#工具链不满足目标时的提问)处理。

每次检查在调用时传独立的 `--output` 绝对路径。按任务、功能、工程和尝试区分文件，例如首检用 `environment-initial.json`，复检用 `environment-recheck.json`，同名已存在时另存。命令报错且未生成环境 JSON 时，在进度保留本次 IDE/SDK 路径、实际命令、退出码和完整 stderr。

下表列出已定位安装内的固定工具候选。候选执行前必须确认文件实际存在。

| 工具 | macOS DevEco安装内候选 | Windows安装内候选 |
| --- | --- | --- |
| Java | `jbr/Contents/Home/bin/java` | `jbr/bin/java.exe` |
| Hvigor | `tools/hvigor/bin/hvigorw` | `tools/hvigor/bin/hvigorw.bat` |
| ohpm | `tools/ohpm/bin/ohpm` | `tools/ohpm/bin/ohpm.bat` |
| HDC | 实际SDK的toolchains内hdc | 实际SDK的toolchains内hdc.exe |

由 inspect-environment 在工程目录检查 Node、真实Java、ohpm和Hvigor版本；记录DEVECO_SDK_HOME，并将选定Java/ohpm/Node目录放入本次进程PATH、设置对应JAVA_HOME，不永久改用户环境。路径带中文/空格/引号时使用参数数组与node:path，不拼接shell命令；Windows .bat/.cmd可复用保留的platform/process安全封装，不能把JSON.stringify当shell转义。

scanner 的 index 后端不必然支持 scanFilePaths；无法准确限定请求目录时停止并报告范围不受支持，不删除参数扩大扫描。

IDE 内构建与命令行构建分别核对实际 SDK 路径/元数据、编译器及构建工具版本，确认是配套工具链且与任务目标一致。不能因命令名称相同或 IDE 已升级，就推断流水线/终端也切换了 SDK；设置环境后回读实际使用路径与构建日志。此配套要求提炼自 2026-08-28 [官方工具链升级指导](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/upgrade-tool-chain)，不固定沿用其中面向 API20 的旧安装版本。

### 目标未列出或发布状态待核实

- **官网未列出目标。** 收到 `TARGET_VERSION_NOT_LISTED` 后，在同一条提示里说明当次官网总表的最高 SDK（`error.details.latestListedSdk`）、已核实的本机 DevEco Studio 和 SDK 版本。已有环境回执可直接复用。只有 SDK 信息时，可补做一次无 `--to` 的本地环境检查。当前已核实安装无法覆盖用户可改选的已发布版本时，说明所需的配套工具链并给出[华为官方下载中心](https://developer.huawei.com/consumer/cn/download/)。其他已安装的工具链可在用户提供路径后复检。把 `JAVA_HOME` 一类路径作为线索，候选安装的版本和覆盖以复检为准。
- **发布状态待核实。** 收到 `TARGET_RELEASE_UNVERIFIED` 后，说明离线、查询失败或具体证据缺口，保留原目标和已核实的本机版本。可展示随包清单的最高已知版本并标明来源，提示用户恢复网络后复检、明确改选已有证据的目标或停止。官网最新版本以实际查询为准，安装要求以已核实的目标和工具链覆盖结果为准。
- **输入无效或改选。** 收到 `TARGET_VERSION_INVALID` 时说明输入问题，使用现有目标选择方式。允许用户在同一答复给出新目标和安装路径。收到改选后沿用同一 taskFile、mode 和 project，以用户确认的新目标和实际安装联合复检。目标确定后才能按下节的工具链不足分支处理。用户选择停止时结束执行。这些目标错误不登记为工具链阻断。

### 工具链不满足目标时的提问

首次检查或扫描遇到工具链阻断时，逐个说明受影响工程及实际原因，按以下顺序处理。

1. **路径待补正。** 收到 `SDK_PATH_REQUIRED` 时，立即调用宿主 ask 展示 `error.details.question` 和 `error.details.options`（「提供 SDK 路径」「提供 DevEco Studio 安装路径」「停止本次任务」）。用户可直接在自定义回答中填写路径。只选了路径类型时再询问对应路径，选择停止时结束任务。没有 ask 工具时在对话中展示同一问题和选项。收到 `SDK_ROOT_INVALID` 时报告已检查的 SDK 路径，请用户更正。`devecoCompatibility.status` 为 `UNRESOLVED` 且 `metadataPath` 为空时，请用户提供实际 IDE 安装路径。已确认的独立 SDK 可配合补充的 IDE 路径使用。收到答复后再检查。
2. **版本不足或无法读取。** `devecoCompatibility.status` 或 `sdkCompatibility.status` 为 `TOO_OLD`，或 `devecoCompatibility.status` 为 `UNRESOLVED` 且有 `metadataPath` 时，展示返回的 `message` 和已知版本、目标及要求。用宿主提问工具一次收集决定和路径，说明「请提供覆盖目标的 DevEco Studio 安装路径。若使用独立 SDK，请一并给出 SDK 路径。如暂无新安装，请选择『停止本次任务』」。选项依次为「停止本次任务」「指定其他安装重新检查」，后者提示用户在自定义回答中填写路径。宿主没有提问工具时直接在对话中询问。

扫描以 `DEVECO_VERSION_UNRESOLVED` 失败时，用错误 `details.metadataPath` 判断走哪一条。`DEVECO_TARGET_NOT_COVERED`、`SCAN_TARGET_NOT_COVERED` 和 `SDK_TARGET_NOT_COVERED` 按版本不足处理。

目标校验错误按[目标未列出或发布状态待核实](#目标未列出或发布状态待核实)处理。已确认发布的目标缺本地规则时，按实际扫描终点或规则包错误报告。

提出提问后结束本轮，等用户答复。任务索引中的工具链阻断会暂停该功能的扫描与交付。源码搜索、changelog 和手写报告都不能作为当前工程扫描评估的替代。用户另外明确请求查询版本差异或核对已有 CSV 时，可在证据范围内用只读入口单独回答。

- 答复为「停止本次任务」：终止本次任务。
- 答复提供替代安装路径时，沿用首检已有的 `--task`、`--mode`、`--project` 和 `--to`，显式传 `--deveco-home` 和 `--sdk` 复检一次。SDK 使用用户为这次复检指定的独立 SDK，或按新 IDE 的固定布局显式传入自带 SDK，以覆盖进程中可能仍指向旧安装的环境变量。
- 选择「指定其他安装重新检查」但未附路径时，追问一次安装路径，收到后复检。

```console
node "<skill-root>/scripts/scanner/bin/harmony-api-scan.mjs" inspect-environment --task "<同一taskFile>" --mode "<同一功能>" --project "<同一工程>" --to "<原目标>" --deveco-home "<新IDE路径>" --sdk "<新SDK路径>" --output "<本次复检JSON绝对路径>"
```

两项兼容状态都是 `COMPATIBLE` 时，解除对应工程的阻断，后续使用复检的环境 JSON。复检命令报错或任一兼容状态未达 `COMPATIBLE` 时，记录结果并直接终止本次任务。

终止本次任务时，先停止仍在运行的后台基线构建，然后直接回复用户。答复写明终止原因、每次检查使用的路径和结果、用户的选择及已保留的文件（taskFile、实际生成的环境 JSON 和进度证据），并说明安装满足要求的工具链后可从同一 taskFile 继续。

默认由内置 build 在对应工程真实根执行 ohpm install，即使 oh_modules 已存在也执行；源码、依赖清单或本地 HAR 更新后应重新安装。版本查询不属于构建。依赖下载失败时自动重试一次（共两次尝试，各自保留完整日志），重试仍失败即停止该工程构建，不自动反复重试——内源仓等连不上的依赖重试无意义；此时向用户提问，由用户决定：继续尝试下载依赖（重跑构建入口）、跳过下载直接编译（`--skip-install` 重跑，回执记录 SKIPPED，构建使用现有 oh_modules）或停止本次构建任务。不自动安装或下载新的开发工具/MCP，不改签名、证书或依赖源码。ohpm 参数以实际 help 为准，确认前只用基本 install；只有工具明确支持 keep-lockfile 时才考虑保留锁文件的清理，不擅自丢锁或换依赖。锁文件变化要说明是否由真实安装产生；依赖下载失败或跳过的事实保留在回执与报告中，不能隐去，也不能在依赖可能未更新时把构建通过说成依赖完整。网络/环境问题归排错，不算源码修复尝试。更多Hvigor选项见[工具手册](../toolchain/hvigor.md)。

## 通用静态复核

按当前主流程核对实际diff、原始行及SDK声明，理解准确接收者、参数、重载、返回/回调、默认值与官方行为触发条件。此节承担代码及语法/类型正确性；行为另按[target升级兼容](../upgrade/upgrade-compatibility.md#记录与验证边界)复核新旧行为语义，不新增通用接口版本可用性匹配任务。

修改ArkTS/ArkUI前按[编码规范](arkts-coding-standards.md)复核必要差异，不开展无关风格整改。检查公开接口、可空来源、异常/Promise、回调次数与同身份on/off、资源释放和生命周期；原生按准确头文件、真实ABI、宏与构建上下文检查。

回读所选 product 的完整 target 和 compatible。例如实际选定 SDK 是 `26.0.1(26) Release` 且用户只要求 API 26 时，配置写 `26.0.1`，扫描终点用 `26.0.1(26) Release`。构建后保存包内 `targetAPIVersion` 原值及 SDK 提供的细分版本字段，按该 SDK 的实际编码核对完整 target。API 级别或构建成功本身只能证明对应验收项。保留真实命令、输出、历史及新增诊断。真实编译错误依所属流程修复，必要的跨系统行为处理仍按行为专题复核。

行为任务对本次新增或替换的SDK调用，按[新增调用规则](arkts-coding-standards.md#新增调用的废弃状态)逐项核对准确声明、废弃标记、替代接口及获取链，不引入废弃API。将新增废弃告警与实际diff对应；构建成功或仅无新增错误不能代替核查。原有无关废弃调用和历史告警单独记录，不扩展为全量迁移；缺少满足原compatible的替代或无法确认时保留缺口/待决策，评估时记录在已有 reason/evidence；修复后按第 7 步追加 resolution.review 及验证结果，不覆盖原评估。

## 废弃迁移兼容复核

废弃任务另按[兼容指南](compatibility.md)逐准确接收者/重载核对接口与参数since、辅助链、真实版本保护和回退，不用错误码或跨平台标签代替since。同步复核通用静态检查、成对on/off与未保护残留。模型评估、SDK检查、编译与设备结论分开记录，不以消除诊断替代语义安全。

## 完整构建与产物

涉及 CPF Kotlin 源码或其发布链修改时，按 [KMP 构建与逐行验收](../upgrade/kmp-adaptation.md#第-7-步-构建与逐行验收)添加 `--kmp-build`、输入和产物清单。工具先执行 Gradle 编译与发布，再执行下述宿主流程。仅宿主构建成功时，Kotlin 修改保留待验。

每轮源码或构建配置修改后必须执行真实完整构建，验证本轮最终输入。构建后相关源码、配置或SDK再次变化时，旧相关通过标为待复核，必须重新构建。缺工具可保留有依据的修改，但进度、结果说明及报告只能标部分完成/待编译；编译失败保留实际原因。MODIFIED、模型检查、提示性扫描、废弃复扫或旧产物不能关闭本轮编译待办。

在所选构建工程目录、明确工具环境下调用内置 build。工具先执行 ohpm install（失败自动重试一次），成功后启动 Hvigor；before/after、HAP/HAR及原生构建均遵守此顺序。占位符必须替换为已核实的实际路径与product；模块target按根注册和模块build-profile读取，不以模块目录名猜测。

```console
node "<skill-root>/scripts/scanner/bin/harmony-api-scan.mjs" inspect-environment --project "<工程>" --output "<环境JSON>"
node "<skill-root>/scripts/toolchain/cli.mjs" build --project "<工程>" --environment "<环境JSON>" --evidence-dir "<本阶段取证目录>" -- --mode project -p product=<product> assembleApp --analyze=normal --parallel --no-incremental --no-daemon
```

内置工具使用环境 JSON 中的真实 ohpm/Hvigor 路径，先安装，再构建；RNOH 可在两者之间执行工程打包命令，并在回执记录真实输出与 HAP 内容的核对结果，见[RNOH 构建与验证](../upgrade/rnoh-upgrade.md#构建与验证)；安装失败、启动失败、超时均停止后续阶段。-- 后按参数数组传入已核实任务；HAR 改为 --mode module、module=<模块>@<target> 和 assembleHar。每次创建独立 build-* 目录，标准输出的 `result.receiptPath` 指向本次实际 `receipt.json`，安装或构建失败时同样返回。回执保存两阶段真实退出码/异常/超时、命令、cwd 和版本，完整输出运行中持续保存到 install/build 的 stdout/stderr.log；回执分别记录真实启动参数、PID、spawn/exit/close 时间、输出字节数和终止结果。日志写入失败停止构建，安装和构建各自保留运行结果，显式跳过安装时记录 SKIPPED。不得用 `| tail`、`| grep` 后的 `$?` 代替构建退出码，也不以分号无条件串联安装与构建。工具整体非零退出表示安装或构建失败；BUILD_SUCCEEDED 表示 Hvigor 构建成功。显式选择 `--skip-install` 时也可归档正式 before/after 包，归档时核对本次构建输入和产物。

行为新冒烟的阶段构建在 `--` 前增加 `--inputs <输入文件数组JSON> --artifacts <产物文件数组JSON>`。两份 JSON 都是实际文件路径数组；输入列出本轮修改闭包、测试调用链、相关根/模块配置、消费的 HAR 与选定 SDK 元数据，产物列出预定的真实 HAP 集合。不要遍历并冻结整个仓库。工具在安装前保存输入副本与哈希，构建结束后再次检查，并保存产物哈希；期间输入变化返回 INPUT_CHANGED，即使 Hvigor 退出0也不能作为当前输入的有效通过。后续登记验证沿用构建时哈希，相关 helper 或配置变化后标 STALE。原包归档的 inputs 必须与该回执一致，build.receipt 使用返回的 result.receiptPath；不能把旧构建与登记时的新源码组合。一般构建仍可省略这两个参数，但缺少绑定的回执不能支撑新冒烟阶段包。

工具在启动依赖安装和 Hvigor 前检查产物路径数组格式。格式错误属于参数问题。Hvigor 成功但产物缺失或无法读取时，回执保留编译子阶段退出码并返回 `ARTIFACT_UNAVAILABLE`。

Windows关闭daemon；不要等待长期运行的守护/模拟器启动进程退出。HAP完整项目构建使用assembleApp；库与宿主的组织顺序由实际功能流程及其专题确定。原生需要时使用工程真实compileNative/Ninja上下文，不改变ABI以躲避失败。

构建前记录当前源码diff/必要配置、目标模块和既有产物情况。构建后读取完整输出特别是ANSI错误后的日志尾部，核对真实退出码、任务是否执行及本次实际生成的产物，不能仅看前段成功任务/WARN或目录中存在旧包。

HAP/HAR一般在模块 `build/<product>/outputs/<target>/`，以真实工程输出为准。多入口、多target、多产物必须明确选择，核对AppScope/module身份、大小和SHA-256，保存可回读副本与构建日志。按实际目标选择包：模拟器直接安装明确的未签名HAP；真机使用已有有效签名HAP。不得因模拟器产物未签名而生成证书或自动签名，是否可安装以实际回执为准。相同产物字节可能来自确定性重构建，仍须有本次生成/构建证据；没有产物或仅旧包不能通过。

分别记录编译、产物、签名/安装、库和宿主结果。真实新增编译问题修复后重跑必要步骤，依赖/签名/超时等按[排错](troubleshooting.md)。构建失败时按[构建错误分析登记](../../templates/assessment-results.md#构建错误分析登记)逐条登记每处报错的原因与解决方案。构建失败保留当前源码，不自动回滚；不得将根本没启动Hvigor写为编译失败或成功。

## 基线构建（适配前）

行为升级按 [第 2 步前置构建选择](../upgrade/upgrade-workflow.md#2-核对环境目标与验证方式)在环境检测通过后单独询问，默认选项为直接扫描。废弃迁移按第 2 步在预检后启动基线，用户明确要求不构建时跳过。基线记录原工程在当前 IDE/SDK 下的编译事实。

构建方法与[完整构建与产物](#完整构建与产物)完全相同：先 ohpm install 后 Hvigor、assembleApp、产物核对与签名规则一致，复用主流程已保存的环境 JSON。启动、原生扫描与依赖安装的互斥、回执收集时机按对应功能流程安排；同一工程多轮构建仍然串行，多工程按功能流程顺序（如先库后宿主）逐一构建，不并发两个 Hvigor。

废弃流程按[迁移验证记录](../../templates/progress.md#废弃迁移验证记录)保存两阶段回执和分析。行为流程按任务级验证登记：`csv record-verification` 使用 `kind=build`、`phase=baseline`、`rowIds` 为空数组、`record` 指向本次 `result.receiptPath`、`name=基线构建（适配前）`。任务级登记只由回执与两阶段日志哈希自证，不锁定 build-profile.json5 或行文件，不随后续配置变化标过期；登记时机由功能流程确定（行为流程在 csv prepare 之后），回执未就绪先推进只读评估，完成后再登记。基线不用于关闭修复编译待办。登记命令只支持行为变更流程。登记返回带文件位置的报错（工程相对路径与行、列），模型据此逐条分析原因与解决方案，再用[构建错误分析登记](../../templates/assessment-results.md#构建错误分析登记)写回；带位置却没有登记的编译错误由报告列为缺口。

回执为 BUILD_FAILED（或旧回执 INSTALL_FAILED）时，先登记回执，按返回的报错位置逐条阅读源码与准确 SDK 声明，分析原因并给出解决方案，按对应流程登记分析（行为使用 record-build-analysis）；再带着每处报错的位置、原因和解决方案向用户提问：继续适配或迁移（基线问题照实进报告）、先修复基线问题（属工程既有问题修复，与本次适配修复分开记录，修完重跑基线构建并以新回执替换登记）或停止本次任务（保留扫描结果与环境 JSON，进度记录基线失败）。依赖下载重试后仍失败时先按上文依赖下载提问处理（继续尝试 / 跳过下载直接编译 / 停止），跳过下载后编译失败才进入本句基线失败提问；依赖下载失败但用户跳过后构建成功时，报告照常提示，不单独追问。构建成功不打扰用户。报告中的错误行由工具从回执日志确定性提取，命中错误签名的行连同其紧随的续行一并带回（如 ArkTS 报错写在下一行的缺失成员与 At File 位置），其中的文件与行号转成工程相对位置；install 阶段行与命中依赖签名（如 Cannot find module、oh_modules、registry）的编译错误行归入依赖下载相关，最终归因由模型结合回执 install 状态判断；模型不改动或筛选事实。

## 单次设备验证

只在废弃主流程收到用户明确要求时执行；使用本次构建的当前HAP，不要求原包、修改前采集或基线决定。未要求写未执行，不主动启动或安装。

用实际 HDC 核对设备序列号、系统、连接与实例归属。真机使用已有有效签名的当前 HAP。把已核对的构建产物路径和 SHA-256 传给独立安装入口。该入口只需 Node 和 HDC。

```console
node "<skill-root>/scripts/runtime/cli.mjs" install --hdc "<HDC路径>" --serial "<已确认设备>" --hap "<本次HAP>" --sha256 "<已核对哈希>" --evidence-dir "<证据目录>"
```

每次尝试在证据目录中保存独立 `receipt.json`，包含设备系统 API、HAP 哈希、命令、退出状态、双路输出和包身份核验。只有进程正常结束、取得明确安装成功回执、stdout 和 stderr 都无失败标记，且 `bm dump` 的包名、版本、target、compatible、模块与 Ability 均匹配本次 HAP，才允许启动。输出流中有失败标记时优先按失败处理，即使退出码为 0 或另一输出流报成功。手动安装采用同一判据，Windows 本地路径保持原生，设备端路径保持设备格式。

安装成功后在同一设备执行用户要求的真实功能、返回/回调/异常用例，按[通用功能取证](runtime-functional-tests.md#通用功能取证)保存证据。安装受阻时保存回执并交付实际结论。仅当请求覆盖低版本业务时按[废弃设备范围](runtime-functional-tests.md#废弃单次设备验证)记录实际覆盖及未验收项。

先持久保存hilog、布局、截图和原始行关联，再只清理本次启动的模拟器；已有实例/真机保留，清理失败单列，不覆盖业务事实。具体子命令先读真实help，布局/截图保留原格式，HDC远端路径不转成本地路径。

## 行为前后对比

明确选择前后对比验证后，先完成扫描评估和方案展示；到第 5 步方案决定及测试范围已明确、确实继续对比验证时，才按[运行环境](runtime-contracts.md#运行环境)检查本地环境，缺失时再独立征求下载安装同意。任务开头已明确 COMPARE 也不提前检查或提问。用户拒绝则警告无法验证，保留设备验证 NOT_RUN 及原因，跳过对比专用基线包归档和以下对比验证步骤；获批修复、完整构建和交付继续。仅编译构建、修改后设备验证及验证方式未明确时不触发这套环境准备；修改后设备验证使用显式配置的已有 Python。

需要询问验证方式时，严格按[行为主流程第 2 步](../upgrade/upgrade-workflow.md#2-核对环境目标与验证方式)逐字展示问题、选项名称和描述。已有明确选择时沿用，按真实答复映射为不运行、仅修改后验证或前后对比。第 5 步仅在选择设备测试时于方案决定登记后确认范围，首选「实施修改行（推荐）」。仅选择对比时在第 6 步任何相关源码、target、配置或测试辅助源码修改前，使用原源码/原配置真实构建并归档 before 包。原包归档后、修改前绑定并冻结业务预期，最终直接正式配对采证。仅修改后验证时只测试 after 包。跳过自动验证时执行完整构建，设备验证记为未运行。

归档使用[完整构建与产物](#完整构建与产物)的方法：保存本次真实命令、cwd、工具链、product/模块、日志/退出码、原源码/配置基线、包身份/实际安装条件及 SHA-256，并使用[阶段包契约](runtime-contracts.md#阶段包)保存可核对的日志和输入身份。原包复制到本批次 evidence 中不会被构建覆盖的位置，单 HAP 使用 before.hap，最终修改包使用 after.hap；多模块以 before/after 阶段目录保留实际包集合和身份清单，避免重名覆盖。路径按 node:path 构造。来源不明的旧包、仅目录中存在产物或未证明的签名不能作为有效基线。

HAR 归档原库、宿主实际消费依据和可运行宿主 HAP；HAR 文件本身不能代替宿主。联合任务先归档共同原始基线，再实施会影响它的共享修改。原包构建、签名或归档不足以支持对比时，暂停相关修改并等待补齐条件或用户明确改为仅修改后验证/不运行；不能自行降级。

第 7 步对修改后的真实输入完整构建并归档 after，不覆盖 before。修改前已用 seal-spec 将业务判据独立绑定到原包；第 8 步在修复后补全定位及操作清单，先测试归档 before 包，复位约定数据后再测试 after 包；同设备/系统、同语义用例及可复位数据才可比较。先核对两个包都支持测试方式，不能假定原包具有新增测试入口或埋点。包归档、包测试、业务断言和有效对比分别记录。

按[功能取证](runtime-functional-tests.md#行为前后对比)生成 test-report.html；缺包、换系统、零用例、不可复位数据、入口不兼容或模型中断均保留具体缺口。两个阶段表现相同仍要分别满足业务预期。源码/配置变化后重建 after 并重测受影响用例，before 归档保持不变，不回退源码补造。已有授权覆盖多个系统时分别记录，不将异系统运行当作同系统 before/after 对比，不自动增加最低设备或接口可用性验收。

清理与现场保存采用单次设备操作相同方法，测试报告使用[行为测试模板](../../templates/upgrade-test-report.html)。

## Windows 命令超时与同机对照

受控工具在 Windows 不分离启动，仍通过 cmd.exe 执行原厂 .bat/.cmd；macOS 保留进程组清理。超时收尾有界，父进程退出但后代占用管道记为 STDIO_CLOSE_TIMEOUT；退出码0不能覆盖该失败。默认版本查询10秒、安装10分钟、构建30分钟保持不变。零字节日志不能单独证明管道断裂，registry、缓存与 detached 仅按真实对照记录归因。

使用实际后台任务返回的 ID；查询不到时回读本次 receipt.json、完整日志及任务输出，不因延迟通知重复启动构建。失败尝试保留原件，环境修正后仍通过固定构建入口重试，成功使用新回执，不能以手动命令输出覆盖旧 INSTALL_FAILED。

在原 Windows 机器保存环境后执行以下只读工具对照（只在新目录生成离线夹具和诊断，不执行 install）：

```console
node "<skill-root>/scripts/maintenance/regression/windows-tools.mjs" --environment "<环境JSON>" --output "<诊断输出根>"
```

工具分别对离线 .cmd→Node 夹具及同一路径 ohpm -v 比较 detached=false/true，固定 cwd、参数和环境，保留原始事件、两路输出及时间。真实安装/构建随后使用上述固定取证入口；记录缓存是否相同，不自动更换 registry 或清缓存。尚无该机器对照结果时，明确 Windows 实机未验收，不把 macOS 或模拟结果写为已证实根因。

## Windows 临时命令与诊断边界

应用适配中的环境检查、CSV/JSON读取及待处理统计使用内置Node入口，主/子agent复用同一环境JSON与实际分组输入路径，不运行临时Python或内联脚本重建这些事实；这不移除设备runtime及开发测试的真实Python需求。Windows Store的python3别名不可执行时，不为上述读取任务修改别名、全局PATH或安装解释器。

排错仅保存实际失败调用的完整参数、cwd、stdout/stderr及真实退出码。分号后的命令不受前段&&失败阻断；空目录的ls通常返回0；被截断的命令、被隐藏的stderr或整体退出码不能证明具体失败位置。现有记录未提供完整计数表达式，CRLF归因仍未证实；不为此清洗原件或更改Git换行设置。
