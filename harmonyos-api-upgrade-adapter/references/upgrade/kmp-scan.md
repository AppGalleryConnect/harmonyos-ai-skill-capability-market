# KMP 补扫范围与证据

## 宿主识别与原生工程隔离

- 仅行为升级检查当前宿主。没有原生构建配置、范围内的 `.d.ts` 或显式 `--kmp-model` 时，直接跳过。普通 ArkTS 工程沿用原有扫描、评估和构建步骤。
- 原生模块先核对 CMake 导入、直接链接和已有 Ninja 链接记录。仅系统库、注释或同级 Gradle 工程不会触发 Kotlin 源码扫描。宿主链接 `libkn.so` 或按 ABI 引用本地共享库时，才反查 Gradle 发布关系。自定义库名还要核对实际发布路径，同名但发布到别的宿主时不生成 KMP 提示。明确引用 `libkn.so` 却缺少来源时保留补查说明。
- `.d.ts` 仅用于核对同名 JS 文件的 Kotlin/JS 生成特征。该检查独立于 Gradle 发现。显式模型仍需验证宿主消费关系。只有确认 Kotlin 编译范围后，才加载源码补扫和相关 CPF 绑定资料。
- 未识别出 KMP 时，报告不增加 KMP 章节，评估和修复不加载专项指南。补扫失败或超时时保留宿主结果。普通构建不启动 Gradle，Kotlin 产物验收由 `--kmp-build` 显式启用。

行为升级继续以鸿蒙宿主作为 `--project`，以 `--product` 选择产品。扫描器按宿主链接的共享库路径和 ABI 反查同级 Gradle 工程，支持自定义库名及同一 ABI 的多个 Gradle 发布产物。宿主的 CMake 导入路径、直接链接路径和已核实的 CMake/Ninja 链接输入均可提供消费证据。静态模式支持唯一赋值的 CMake 目录别名（如 `set(ROOT ${CMAKE_CURRENT_SOURCE_DIR})`），仍需核对 Gradle 的 `sharedLib` 库名、编译目标、发布任务和宿主接收路径。

- 按 ABI 合并已核实源集的默认目录和 `kotlin.srcDir(...)`、`kotlin.srcDirs(...)` 声明的模块内相对路径。计算参数和越界路径单独记录缺口，保留同一调用中能确认的目录。
- 仅在本次规则含可匹配的 C API 时，静态补扫才纳入源集明确声明的 `generatedKotlin` 或 `build/generated/<具体子目录>`。不遍历整个 `build` 或 `build/generated`。声明的生成目录缺失或发生重定向时记录缺口，可用 `--kmp-model` 提供真实编译文件清单。
- AKInterop 对应的 ArkTS 实现沿用宿主扫描范围。补扫不沿代理调用链追踪 ArkTS，也不展开 CMP 框架源码。代理中的方法名字符串不单独产生 API 命中。

## 按 Gradle 编译模型确定范围

静态配置和显式编译模型都按发布产物、目标 ABI 分别追踪本地依赖。扫描 JSON 的 `kmp.artifacts[].sourceModules` 记录该产物包含的发布模块及可核实的传递依赖。回读时按源码所属模块和 ABI 重算发布关系。关系变化的行需要重新扫描。

约定插件、计算路径或本地项目依赖导致静态范围不完整时，使用 `--kmp-model <模型 JSON 路径>`。模型放在包含宿主与 Kotlin 模块的同一 Gradle 根目录内。模型来自当前工程的真实 Gradle 编译和发布数据，由工程的构建流程导出。扫描器只读取证据。

模型使用 UTF-8 JSON。路径使用以 `/` 分隔的相对路径。哈希使用文件原始字节的 SHA-256 小写十六进制值。

| 字段 | 内容 |
| --- | --- |
| `schemaVersion` | 固定为 `1`。 |
| `hostProduct`、`hostModule` | 宿主实际 product 和消费共享库的模块名。 |
| `inputs[]` | 在 Gradle 根目录下的 `{path, sha256}`。记录用于导出模型的 settings、模块构建配置、参与解析的约定插件、属性、版本与依赖配置。使用 cinterop 时同时冻结定义文件和生成声明。 |
| `consumerArtifacts[]` | 每个已确认的共享库与 ABI 一条 `{module, target, abi, gradlePath, hostPath, sha256}`。`module` 是 Gradle 发布模块 ID，`gradlePath` 相对 Gradle 根，`hostPath` 相对鸿蒙宿主根。同一 ABI 可有多个发布模块及共享库。Gradle 输出须位于声明的发布模块内，两个文件字节须一致，且 ABI 须与二进制实际 ELF 架构及宿主消费路径一致。 |
| `modules[]` | 每个参与编译的模块提供 `{id, path, compilations}`，例如 `id` 为 `:composeApp`，`path` 为该模块目录相对 Gradle 根的路径。 |
| `compilations[]` | 每个已选目标提供 `{target, name, sourceSets, dependencies, interops?, kotlinNativeVersion?}`。支持 `ohosArm64` 和 `ohosX64` 的 `main`，`dependencies` 列该编译实际消费的本地 Gradle 模块 ID。`kotlinNativeVersion` 可记录实际解析的完整发行版本。 |
| `sourceSets[]` | 每个实际进入该编译的源集提供 `{name, files}`。`files` 列出真实参与编译的 `.kt` 文件，路径相对模块。 |
| `interops[]` | 可选。提供 `{definition, declarations, sdkHeaders}`。前两项分别是本次 cinterop 使用的 `.def` 和可读的生成 Kotlin 声明（`.kt`），路径相对模块。`sdkHeaders` 逐项记录绑定生成时实际使用的 `{family, path, sha256}`，其中 `family` 为 `openharmony` 或 `hms`，`path` 相对对应 SDK 原生 include 根。 |

模型的物理路径、配置哈希、宿主消费关系或 ABI 无法验证时，扫描器记录原因并回到可确认的静态范围。评估时会复核模型和证据，模型或输入失效的 Kotlin 位置保留为待核查。

## CPF 预生成 CAPI 绑定

CPF `2.2.21-1.0.0`、`2.2.21-1.1.0`、`2.2.21-1.2.0` 和 `2.2.21-1.3.0` 正式发行包共用已验证的绑定索引，覆盖 `ohosArm64` 和 `ohosX64`。各版本独立登记发行包 SHA-256 和 ABI。索引以发行包的 Kotlin 元数据、原生绑定、`.def` 和已核对的 SDK 头文件为来源。规则仍来自当次 DevEco 扫描，规则 ID、升级区间和原始 CSV 沿用原流程。

标准 Gradle Kotlin DSL 工程从模块插件和版本目录读取完整 Kotlin 版本。复杂模板可在已核验的模型中填写 `kotlinNativeVersion`。自定义 Kotlin/Native 安装、无法静态解析的版本或索引缺失时，保留具体未核实调用。证据齐全的 POSIX、项目自建 cinterop 和宿主扫描继续产出。

- 已核实的函数支持显式导入、别名和全限定名。显式业务导入与别名优先于平台通配导入。函数参数、局部变量和类成员只在可见范围内参与遮蔽。同包跨文件仅考虑对应 ABI 的非私有顶层声明。通配候选冲突、未知包或隐式接收者无法确认时保留核查依据。
- 常量读值、函数引用、可调用指针、已确认的结构体使用和回调创建均带用法证据。已验证的回调注册参数按明确的注册接口和位置匹配。复杂指针传播、结构体间接访问和动态回调目标继续保留为线索。
- 扫描 JSON 的 `kmp.cpf.coverage` 按模块和 ABI 记录版本及索引匹配状态，`kmp.cpf.releases` 记录实际使用的发行包哈希，`kmp.cpf.indexSha256` 记录共享索引摘要。命中行的 `kotlinBinding` 记录 Kotlin 名、SDK 头文件、C 符号、ABI、生成绑定来源和用法。SDK 拆分头文件时，沿原头文件的本地 include 核对实际声明，并在证据中记录声明路径。

使用 [CPF 正式发行包](https://maven.eazytec-cloud.com/nexus/repository/maven-public/org/jetbrains/kotlin/kotlin-native-prebuilt/2.2.21-1.3.0/kotlin-native-prebuilt-2.2.21-1.3.0-macos-aarch64.tar.gz) 的覆盖审计、平台元数据、stub 反汇编和 stdlib 元数据，可以离线重建索引。生成入口为 `node scripts/maintenance/build-cpf-capi-index.mjs <覆盖审计.json> <绑定取证目录> <stdlib 元数据> <输出索引.json>`。普通扫描直接读取内置索引。新增发行版时逐 ABI 对照平台库清单、`.def`、生成声明、原生符号引用和相关标准库导出。证据一致的版本可登记到 `scripts/scanner/kmp/cpf-platform-releases.json`，共用索引。登记与已核实的索引 SHA-256 绑定，重建索引后复核登记。

## 匹配与交付

所有发行版都按 LF 换行计算共享索引的 SHA-256，扫描期间另外核对文件原始字节。索引或登记文件缺失、摘要不符或在扫描期间变化时，已有可扫源码的结果标为 `PARTIAL`。仅撤销依赖该索引的 CPF 命中，保留独立核实的 POSIX、项目 cinterop 和宿主结果。修复索引后重新扫描。

- 工程总览带链接展示 KMP 状态。「变更扫描」在同一张表中按变更汇总宿主和 KMP 调用，表后展示 KMP 补扫范围、缺口和证据。区分已扫范围零命中、部分覆盖和已识别但未扫。未使用的扫描能力和需要进一步核对的互操作线索独立展示。
- 宿主扫描范围内的生成类型声明如果对应可辨识的 Kotlin/JS 产物，记录该 JS 实现的文件位置和未覆盖状态。宿主和类型声明保留原有扫描口径。
- POSIX 调用沿用显式导入、别名和全限定名匹配。自建 cinterop 支持在生成声明中具有唯一顶层 `external fun`、能对应 `.def` 包名和头文件、能与实际 SDK 声明核对函数名和参数数量的 C 函数。可变参数暂不纳入自建绑定匹配。
- 字符串模板内的 `${…}` 表达式及 `$名称` 引用按 Kotlin 源码扫描，保留原始行列号、导入和遮蔽关系。普通文本与转义后的字面量不计为调用。调用只有命中本次加载的 DevEco 规则才进入原始 CSV。Kotlin 命中沿用规则 ID，记录调用位置、ABI、绑定声明和头文件依据。后续由模型按[既有 API 适配与构建验收](kmp-adaptation.md)逐行评估和实施获批方案。
- Kotlin 对 `JsObject` 的可定位字面量成员调用记录在 KMP 的 ArkTS 互操作线索中。运行时注册选中的接收者需要进一步核对。可见的 ArkTS 实现在宿主侧照常扫描。
