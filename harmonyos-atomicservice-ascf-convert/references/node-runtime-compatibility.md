# Node 运行时与构建依赖匹配

适用于原生、Taro、uni-app 转换后的编译环境核验，以及 `ERR_REQUIRE_ESM`、`Unsupported engine` 排障。保留各场景规定的构建入口；本资料不要求所有进程使用同一个 Node 版本。

## 构建前核验实际运行时

首次构建及 Studio、CLI、Hvigor、ASCF 插件或依赖版本变化后，检查以下各层；同一轮环境未变时复用已取得的证据。

| 层次 | 核验内容与证据 |
| --- | --- |
| 终端与框架脚本 | 记录 `process.execPath`、`process.version`，读取项目和包管理器的版本要求；检查脚本或命令包装器是否另选 Node。 |
| DevEco CLI 自身 | 定位 `devecocli` 命令及其启动脚本，核对已安装 CLI 的 `engines.node` 与实际启动 Node。`devecocli --version` 只证明 CLI 能启动。 |
| Hvigor 与守护进程 | 从当前构建日志或进程信息定位 Node 可执行文件、命令行及所选 Studio；不能以终端 PATH 推断。已有守护进程也须核对。 |
| ASCF 编译子进程 | 从构建日志中的 `node ... ascf.js compile ...` 等实际调用定位 Node 与 toolkit 路径；内部 toolkit 可能位于 `.hvigor/project_caches/<当前工程缓存>/workspace`，与全局 `ascf` 不同。 |
| uni-app 宿主 | 从 `build_package` / HBuilderX 的构建输出、工具配置核对内部运行时和依赖。未暴露的信息标为待核实；不强行套用 Taro 或 DevEco CLI 的内部实现。 |

终端检查（PowerShell 与 macOS shell 均适用）：

```bash
node -p 'JSON.stringify({execPath:process.execPath,version:process.version})'
```

定位命令：Windows 用 `Get-Command node,devecocli,ascf -All`，macOS 用 `command -v node devecocli ascf`。只查询当前场景需要的命令；uni-app 不因此增加 CLI 构建依赖。

取得日志中实际 Node 的绝对路径后，用该可执行文件查询版本。以下占位符须替换为已核实的路径，不执行占位值。

```powershell
# Windows：查询日志中实际使用的 Node，而不是 PATH 中的另一个版本
$taskNode = '<实际 node.exe 的绝对路径>'
& $taskNode -p 'JSON.stringify({execPath:process.execPath,version:process.version})'
```

```bash
# macOS：路径须包含实际 node 文件名
task_node='<实际 node 的绝对路径>'
"$task_node" -p 'JSON.stringify({execPath:process.execPath,version:process.version})'
```

DevEco CLI 必要时临时启用 `DEVECO_CLI_DEBUG=1` 后运行原构建命令，并读取当前 ASCF 工程 `.hvigor/outputs/build-logs/build.log`（若当前版本使用其他路径，以实际输出为准）。保留首个错误、完整调用栈和内部编译命令，诊断完成后恢复原环境变量；日志脱敏。

日志不足时再检查当前版本的工具实现：例如 DevEco CLI 1.3.4 使用所选工具链内的 Node 调用 Hvigor；ASCF Hvigor 插件 1.0.18 通过 `npm.dir` 定位编译子进程的 Node。该版本的 Hvigor 属性读取还会在缺少 `npm.dir` 时使用 `NODE_HOME`。据此检查当前工程 `local.properties` 与调用环境是否仍指向旧工具链；其他版本须重新核对，不能直接把这些字段当成通用覆盖开关。

若内部 Node 尚无法确定，可通过原构建入口取得首次诊断日志；失败后先定位，不继续安装或无依据重复构建。已确认版本冲突时，必须先解决冲突。

## 判断依赖是否支持该运行时

1. 从首个错误确认是 CLI 启动、框架编译、Hvigor 插件加载，还是内部 ASCF 编译失败。
2. 沿调用栈读取**实际加载文件所属包**的 `package.json`：版本、`engines.node`、`type`、`exports` 及调用方依赖范围；同时核对该依赖树的锁文件。不能只看项目根或全局安装的版本。
3. 分别计算各层 Node 与该层工具、传递依赖的支持范围是否相容，并核对 Studio、SDK、Hvigor 与 ASCF 的配套要求。声明满足只是必要检查，还需验证实际加载方式和完整构建。

### Node 18 与 ESM 依赖的典型冲突

例如实际子进程为 Node 18.20.1，`@rsdoctor/utils@1.6.5` 的 CJS 文件 `require()` 了 `rslog@2.3.0`。后者是 ESM 包，声明 Node `^20.19.0 || >=22.12.0`，Node 18 不满足要求；此时应优先判断为**内部运行时与实际依赖不兼容**，而不是“终端 Node 26 太新”。这些版本仅用于说明已知组合，不作为所有工程的固定依赖。

Node 的同步 `require(esm)` 能力与具体版本、启动参数及模块是否含顶层 await 有关；不是所有 Node 都禁止 CJS 加载 ESM，也不能据此保证升级 Node 后所有插件都兼容。机制见 [Node.js 模块文档](https://nodejs.org/api/modules.html#loading-ecmascript-modules-using-require)。

以下信息不能作为根因证据：

- `.pnpm/..._@types+node@26...` 中的 `@types/node` 是类型声明依赖，不是实际执行代码的 Node 版本。
- `oh_modules` 已存在，不代表 Hvigor 插件无需通过 npm/pnpm 安装依赖。
- pnpm 硬链接与共享存储是正常机制；出现 ESM 错误不等于缓存损坏。相同依赖图重新安装后仍可能复现。

## 按约束选择修复路径

### 可以调整工具链

优先使用经过配套验证的 Studio / SDK / Hvigor / ASCF 组合，使内部 Node 同时满足构建工具和实际依赖。Node 18 是部分 Studio 版本的内置运行时，不是 `devecocli build` 永远固定的要求。不能只因某个包支持 Node 22 或 26，就认定整个工具链支持。

已安装多套兼容 Studio 时，DevEco CLI 可通过其支持的 `DEVECO_CLI_STUDIO_PATH` 选择完整工具链。先核对目标 Studio、SDK 与工程要求，保留原环境值；仅在本次命令环境设置该变量并运行原 `devecocli build`，完成后恢复。Windows 指向实际 Studio 安装目录，macOS 按当前 CLI 的约定指向 `.app` 安装根。切换后重新检查内部命令、SDK 选择及 `local.properties` 中的旧路径引用，不以设置成功代表生效。

Taro 或 uni-app 仅使用其脚本或宿主明确支持的工具链选择方式；未调用 DevEco CLI 的链路不套用 `DEVECO_CLI_STUDIO_PATH`。单独更换 Studio 内的 `node.exe`、猜测 Node 覆盖参数、手改插件或缓存源码，都不能作为配套工具链方案。

### 必须保留 Node 18 工具链

选择**已证实支持 Node 18 的 ASCF 插件、toolkit 及传递依赖组合**：

1. 优先核对官方配套版本、维护者修复版本或该工程以前成功构建的锁定组合。逐项验证实际依赖的 `engines`、CJS/ESM 导出与调用方式；不能凭猜测固定某个旧版 `rslog`。
2. 在依赖的权威声明处记录经验证的组合。Hvigor 插件通常声明于 `hvigor/hvigor-config.json5`，其缓存 workspace 是独立依赖上下文；Taro 根目录的 overrides 不一定作用于它。仅使用当前工具版本明确支持的版本约束或覆盖机制，保证重新生成后仍生效。
3. 需要调整声明或锁文件时，只修改已定位的依赖范围并检查差异；不删除全部锁文件或随意升级所有依赖。经当前工具支持的同步或重新安装后，核对**实际解析版本**是否与目标一致，避免版本范围再次解析到不兼容包。
4. 无法取得受支持的组合，或工具不提供有效约束方式时，报告“Node 18 与当前依赖要求无兼容交集”、具体版本、声明位置及所需工具链升级或维护者修复，不继续盲目重试。

不通过关闭引擎检查、强制安装来宣称兼容；也不直接把第三方 CJS 的 `require` 改成异步 `import` 而忽略调用契约。

### 切换未生效或怀疑缓存问题

- 只改变终端 PATH 不会自动改变显式路径启动的子进程；重新读取内部命令确认新路径和版本。检查旧 `npm.dir` / `NODE_HOME` 的优先级，依据当前版本支持方式修正实际选择来源。
- 工具链变更后仍复用旧守护进程时，使用当前版本支持的停止或重启方式，再从原入口构建；不结束其他项目的全部 Node 进程。
- 仅在证据表明当前工程缓存保留旧依赖且受支持的同步未更新时，才考虑有针对性地重建该工程缓存。先保留日志、依赖版本与锁定信息，确认目标绝对路径及工程归属，优先使用工具提供的同步/清理方式。不得默认清空整个 `.hvigor`、`project_caches` 或 pnpm store；清缓存不能替代版本匹配。

## 修复验证与交付

通过原场景入口重新验证：原生使用 `devecocli build`；Taro 使用已确认包管理器的项目脚本，分别验证框架编译、ASCF 编译及按任务执行的构建安装；uni-app 使用 `build_package` 的 `mp-harmony` 目标。

确认本次日志中的实际 Node 路径、版本及依赖解析结果，原加载错误已消失，命令退出成功且生成本次产物。只用新 Node 加载单个模块成功，不代表完整构建或安装成功。

交付时说明实际版本组合、修改位置、验证命令及结果；无法确认的内部运行时、未执行的构建或设备步骤明确列为未验证。技能中的核验流程不能代替用户工程的实际构建验收。
