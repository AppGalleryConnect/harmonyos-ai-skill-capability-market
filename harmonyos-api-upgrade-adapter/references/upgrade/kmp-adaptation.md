# CPF KMP/CMP 既有 API 适配与构建验收

行为升级遇到 Kotlin 调用时，在 [第 4 至 7 步](upgrade-workflow.md) 内执行本专题。先按[补扫范围与证据](kmp-scan.md)读取同一批次的原始 CSV 和扫描 JSON。宿主、原生和其他框架的独立工作照常进行。未修改 Kotlin 或其发布链时，无需单独启动 Gradle。只读评估不执行构建。

## 适用范围

- 以 CPF 2.2 工程实际使用的 Kotlin/Native、CMP、HAR、绑定、应用 product 和 ABI 为准。当前按 API 17 为 CPF 兼容下限，知识盘点覆盖 (17, 26]。实际工程从已核实的 compatible 检查到目标版本。compatible 高于 17 时保留工程下限。低于 17 或下限未知时保留扫描事实，说明本期无法为该配置验收 Kotlin 修复，继续独立的宿主工作。禁止替用户抬高下限。
- 工程升级扫描仍按主流程确定 (原 target 或回退值, 目标]。例如原 target 22、compatible 17、目标 26 时，升级扫描取 (22, 26]，兼容性复核考虑 17 至 26。原 target 以前的变化用于检查旧保护和实现前提，不能直接当成本次新增问题。需要全区间盘点时用单独的只读任务，保留原批次及其 rowId。
- 只适配已有调用。保持已支持版本上的业务契约和体验。排除新增 API 26 能力、通过新参数或枚举启用的新功能、CPF 2.4 或未来绑定迁移。遇到只能引入这些能力才能解决的情况，说明约束及影响，保留待办。target 升级本身不改变 Kotlin 绑定或最低可运行版本。

## 第 4 步 逐行取证

1. 从 `csv inspect --group` 的 `result.kmp` 取得发布模块、根、产物、模型和缺口。逐行读取 `physicalFile`、`codeLocation`、`detectionSource`、`kotlinBinding`、`compilationModule`、规则 ID 和精确版本。区分绑定命中的 ABI 与源码参与编译的 `compilationAbis`，修改共享源码须覆盖后者。只接受能定位到同一物理文件的命中。缺源文件、绑定版本、可用 ABI 或唯一解析依据时，记录具体证据缺口。
2. 按第 4 步的定位规则核对 `localReference`、规则 ID 和精确版本，阅读完整官方正文。区分设备版本生效、依赖 target 生效、工具链变化和声明变化。核对本工程真实 Kotlin 声明、C 头文件、实参、返回值、错误码、线程及资源所有权。确认对应 ABI 的符号、签名、结构布局、回调及调用方式。仅有文档同名、包名推断或新 SDK 声明不足以证明当前绑定可用。
3. 从调用沿 `actual`、共用封装、cinterop、C/C++、N-API 到 ArkTS 查找业务出口。核对旧保护与单位换算的位置、默认值、失败退路及调用者。桥接双方均命中时逐行评估，指向同一修复责任点。第三方库内部、动态注册或只有 `JsObject` 线索时，保留待核查范围。可独立证明的自有调用层按其实际影响评估。
4. 未触发或已有等价保护，记“无需适配”。明确破坏编译或业务契约，记“必须适配”。两种体验均可接受，记“可选适配”，优先提出保持旧体验的方案。仅涉及未来能力，记“范围外”。条件不明时按[评估分类](../../agents/upgrade-assess-change.md#分类依据)保留待定。变更背景放在 `group.changeSummary`，调用点条件、证据、结论和未决项写入 `rowResults`。

### 变更查阅表

依据本地 DevEco 26.0.1.450 规则快照与 CPF 2.2 盘点。先执行第 4 步派发前筛选，已按 changelog 标记登记的分组跳过评估。下表含 18 个变更、43 个规则与符号组合、39 个去重符号，含函数、常量及枚举。排除 C++ `condition_variable::wait_for`，由原生路径核对。映射可用性看本轮扫描的版本、ABI 及声明证据。表内列出复核方向，不能由数量推导必改行数。规则包更新时重新比对 ID、版本、原文及绑定索引，保留未覆盖项。

| 官方章节与规则 ID | 相关符号 | 触发条件与处理方向 |
| --- | --- | --- |
| 18 Release · [CH2025041189292](../changelogs/CH2025041189292.md) | `OH_AudioRoutingManager_GetAvailableDevices`、`OH_AudioRoutingManager_GetDevices` | 核实 target 和 USB 设备分类。只在旧逻辑仅认 USB_HEADSET 且确需包含 USB_DEVICE 时补齐分支。 |
| 18 Release · [398](../changelogs/398.md) | `OH_JSVM_CreateWasmCache`、`OH_JSVM_CompileWasmFunction`、`OH_JSVM_CompileWasmModule`、`OH_JSVM_RunScript` | 核实 JIT 权限和失败处理。签名与证书单列，应用代码不得伪造授权或吞掉失败。 |
| 18 Release · [403](../changelogs/403.md) | `OH_HiTrace_CountTrace`、`OH_HiTrace_StartAsyncTrace`、`OH_HiTrace_FinishAsyncTrace` | 追踪是否自定义解析 trace 输出格式。仅调用打点且不消费格式时通常无需改。 |
| 20 Beta1 · [170](../changelogs/170.md) | `ptrace`、`PTRACE_DETACH` | 核对线程停止状态及 ESRCH 的处理，保留原调试状态机，不自行补发信号。 |
| 20 Beta1 · [CH2025040675033](../changelogs/CH2025040675033.md) | `ptrace` | 单独核对调试条件与开发环境，记录外部限制。 |
| 20 Beta1 · [336](../changelogs/336.md) | `OH_Usb_SendPipeRequest`、`OH_Usb_SendPipeRequestWithAshmem` | 按第 4 步派发前筛选结果登记。当前条目标记为无需适配。 |
| 20 Beta1 · [CH2025033190005](../changelogs/CH2025033190005.md) | `mincore` | 检查是否依赖 pagecache 或 swapcache 的特定返回值。 |
| 20 Beta1 · [CH2025040107071](../changelogs/CH2025040107071.md) | `OH_ArkUI_UIInputEvent_GetAction`、`OH_ArkUI_UIInputEvent_GetDeviceId`、`OH_ArkUI_UIInputEvent_GetType` | 按第 4 步派发前筛选结果登记。当前条目标记为无需适配。 |
| 23 Beta1 · [CH2025112072187](../changelogs/CH2025112072187.md) | `OH_Drawing_SetTypographyTextWordBreakType`、`ARKUI_WORD_BREAK_HYPHENATION`、`WORD_BREAK_TYPE_BREAK_HYPHEN` | 对照官方列举的语言和断词回退，涉及版式选择时列为体验取舍。 |
| 26 Beta1 · [CH2026031127532](../changelogs/CH2026031127532.md) | `OH_JSVM_CompileWasmModule`、`OH_JSVM_CompileWasmFunction`、`OH_JSVM_CreateWasmCache` | 核对 jitless 环境。即使 JSVM_OK 也要核实可用缓存，沿用无缓存退路。 |
| 26 Beta1 · [CH2026031760265](../changelogs/CH2026031760265.md) | `execve`、`fexecve` | 核对被启动文件与权限要求。签名和外部授权单列，保留失败处理。 |
| 26 Beta1 · [CH2026042449863](../changelogs/CH2026042449863.md) | `NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL` | 检查 `data[3].f32` 的长度及历史补偿，避免新系统重复换算。 |
| 26 Beta1 · [CH2026031815681](../changelogs/CH2026031815681.md) | `ARKUI_LAYOUTPOLICY_MATCHPARENT` | 核对父 Row、Column、Flex 的方向和尺寸约束，按旧布局预期评估。 |
| 26 Beta1 · [CH2026010926267](../changelogs/CH2026010926267.md) | `NODE_LIST_ITEM_GROUP_NODE_ADAPTER`、`NODE_WATER_FLOW_NODE_ADAPTER`、`NODE_LIST_NODE_ADAPTER`、`NODE_SWIPER_NODE_ADAPTER`、`NODE_GRID_NODE_ADAPTER` | 核查挂载回调提前后的时序。需要布局完成的逻辑在已有可用生命周期处理，防重复和泄漏。 |
| 26 Beta1 · [CH2025112446948](../changelogs/CH2025112446948.md) | `OH_ArkUI_MouseEvent_GetRawDeltaX`、`OH_ArkUI_MouseEvent_GetRawDeltaY` | 跟踪 px 和历史缩放到最终使用者，按窗口上下文和目标单位换算一次。 |
| 26 Beta1 · [CH2026031811135](../changelogs/CH2026031811135.md) | `OH_JSVM_CloseEnvScope` | 这是 V8 变更的排查入口。须证明具体脚本或引擎契约受影响，保持作用域成对释放。 |
| 26 Beta1 · [CH2026022422576](../changelogs/CH2026022422576.md) | `NODE_CUSTOM_SHADOW`、`OH_ArkUI_CustomDialog_SetCustomShadow` | 确认半径 0 的原始意图。区分无阴影与无模糊阴影，核对 -1 在旧版本的含义，排除 textShadow。 |
| 26 Release · [CH2026072798462](../changelogs/CH2026072798462.md) | `access`、`faccessat`、`fstatat`、`fstat`、`fstat64` | 追查实际路径是否为 `/storage/Users/currentUser/appdata` 下无权限目录。仅在业务有权访问时修正路径，保留拒绝与不存在的区别。官方描述提到 `stat`，本机规则未单列该符号，反馈上游，不自建匹配规则。 |

## 第 5、6 步 方案及修复

- 在现有 spec 中绑定所有相关 rowId、真实文件、发布模块、ABI 和桥接双方。写清原行为、触发条件、修改位置、低版本路径、预期结果和验证手段。共享 helper、宿主、配置等跨文件项通过 `sharedItems` 和 `requiresSharedItems` 关联。批准范围不足或方案实质变化时回第 5 步。
- 优先在自有鸿蒙 `actual` 或共用桥接的单一位置修复。能用现有能力统一处理时保持单一实现。确需差异化时，核实已有的运行时判断能隔离行为，并保证低版本加载不会引入不可解析的强引用。禁止用 target 当设备版本。跨端 `commonMain` 需证明不破坏其他平台或单列待验平台。保持资源释放、错误传递、回调顺序和线程契约。禁止直接编辑生成声明、缓存、第三方二进制或以改 ABI、放松告警掩盖失败。
- 例如 `shouldFilpHorizontally` 仅在另一版绑定更名，当前工程仍可用时，登记未来迁移范围外。当前绑定确实报具名参数错误时，对照真实声明、重载、实参与默认值。可等价表达才改位置参数或现有封装。原求值次序不同则先按原序保存实参。原生符号、签名、布局或导出发生变化时须重新评估 ABI。
- 按物理文件实施获批修改。逐一比对原调用、受影响的其他调用者和 diff。扫描仍命中可能是保留了原 API。对具体触发条件和保护措施给出证据，不能用“复扫零行”替代验收。

## 第 7 步 构建与逐行验收

以宿主为 `--project`，其父目录为已核实的 Gradle 根。确认 Wrapper、JDK、Kotlin/Native、依赖、发布任务、宿主 product、变体和全部消费 ABI。沿用[完整构建与产物](../common/verification.md#完整构建与产物)的真实工具环境。仅在需要 Kotlin 产物取证时增加 `--kmp-build`。下面展示一个 debug 单 ABI 示例，所有路径和任务按工程核对后填写。

```json
{
  "product": "default",
  "variant": "debug",
  "outputs": [
    {
      "module": ":composeApp",
      "abi": "arm64-v8a",
      "hostModule": "entry",
      "publishTask": ":composeApp:publishDebugBinariesToHarmonyApp",
      "gradlePath": "composeApp/build/bin/ohosArm64/debugShared/libkn.so",
      "hostPath": "entry/libs/arm64-v8a/libkn.so",
      "hap": "<目标 HAP 绝对路径>",
      "strip": "--strip-all"
    }
  ]
}
```

- `gradlePath` 相对 Gradle 根，`hostPath` 相对宿主。按 ABI、发布库和 HAP 逐项填写 `outputs`。支持 `ohosArm64` 与 `ohosX64`。默认按模块和变体定位 `linkDebugSharedOhosArm64` 等任务。可传匹配的 `linkTask`。Wrapper 需要不同 JDK 时可在顶层提供 `javaHome` 绝对路径，仅作用于 Gradle。
- 对每个 `compilationAbis` 中的 ABI，选取 `artifacts` 内 `sourceModules` 包含该行 `compilationModule` 的全部发布库。同一 ABI 有两个库使用该源码时，两个库都须证明本轮编译、链接和打包。缺少任一项，该行记为 `UNVERIFIED`。同 ABI 的无关库不参与该行验收。旧扫描未记录依赖关系时，保守核对该 ABI 的全部已记录产物，可重新扫描以确定准确范围。
- 直接复制省略 `strip`。明确存在裁剪时，用同一 SDK 的 `llvm-strip` 复算 `--strip-all`、`--strip-debug` 或 `--strip-unneeded` 并核对字节。包内改名在该项填写 `packagedName`。其他转换缺少可复核依据时保持未验证。
- `--inputs` 为文件路径 JSON 数组，含本轮相关 Kotlin 和桥接源码、根及模块 Gradle 配置、settings、Wrapper 脚本和 jar、版本目录、依赖锁、绑定 .def 和头文件、资源、宿主配置及 CMake 等。编译任务另记生成源码与实际 .klib 输入。将构建会覆盖的输出与输入分开。`--artifacts` 为本轮目标 HAP 的绝对路径 JSON 数组。

```console
node "<skill-root>/scripts/toolchain/cli.mjs" build --project "<宿主>" --environment "<环境JSON>" --evidence-dir "<本轮目录>" --inputs "<输入JSON>" --artifacts "<产物JSON>" --kmp-build "<发布映射JSON>" -- --mode project -p product=default -p buildMode=debug assembleApp --analyze=normal --parallel --no-incremental --no-daemon
```

1. 工具冻结输入，调用工程 Wrapper，禁用构建和配置缓存并重跑所选任务。临时 Gradle 初始化脚本记录本轮发布、链接、编译依赖及实际输入。检查共享库新鲜度、ELF 架构和宿主库来源。编译或发布失败先停止本次联合构建，记录实际失败阶段，独立宿主验证可继续。
2. 运行原有 OHPM 和 Hvigor。核对 HAP 的模块、target、compatible、每个 `libs/<abi>/<库名>` 和 SHA-256。验收看本轮输入、重新生成的输出及打包字节之间的关系。两轮哈希相同或不同都不能单独证明结果。
3. 用现有 `record-verification` 登记 `phase=final`、本轮 `receiptPath` 与覆盖的 rowIds。`BUILD_SUCCEEDED` 只说明宿主编译成功。Kotlin 行另需 `kmp.status=VERIFIED`、匹配扫描的发布关系、编译任务真实读到对应文件及所有相关 ABI 进入 HAP。未覆盖的行保留待验，输入变化需重新构建。模型工程重新发布后，冻结的旧扫描模型仅用于复核原位置与映射，新扫描须重新导出当前模型。
4. 构建证据不证明低版本加载、交互或业务结果。即使构建成功，也需查看日志。报告单列 Gradle 未链接或缺失符号的提示行数，检查涉及的依赖及业务路径。按用户已选验证方式把目标 HAP、哈希、product 和 ABI 交给既有第 8 步。仅编译时明确记录未运行设备验证。
