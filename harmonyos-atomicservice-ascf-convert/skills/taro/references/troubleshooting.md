# 排障内容收录规范

元服务签名、证书或 Profile 问题由开发者在 IDE 中手动处理。完成后回到当前项目脚本继续验证。

问题记录必须以证据为中心：

| 字段 | 要求 |
| --- | --- |
| 问题现象 | 用户可观察到的准确失败描述，或已脱敏的错误片段 |
| 影响范围 | Taro 编译、ASCF 构建、元服务签名或设备安装 |
| 待收集证据 | 用于区分原因的命令、生成文件、配置字段或日志 |
| 可能原因 | 有边界的可能性；不得断言未经验证的根因 |
| 修复动作 | 在权威层实施的最小安全修改 |
| 重新验证 | 能证明修复有效的精确构建或设备检查 |

不得在问题记录中写入凭证、证书、用户数据或生产日志。

## 构建卡在 Hvigor daemon 启动或连接

按 [Hvigor daemon 卡住的预防与恢复](../../../references/hvigor-daemon.md)串行执行当前工程构建，核验空闲或中断后的注册状态。`run:ascf` 等脚本卡住时，检查原构建日志、注册 PID 和监听端口，按流程恢复；仍通过已确认的项目脚本验证，不重复转换或直接运行 Hvigor 构建，不清空整个用户缓存。

## Hvigor / ASCF 内部 Node 与依赖不兼容

出现 `ERR_REQUIRE_ESM`、`Unsupported engine`，或终端编译成功而 Hvigor 内部编译失败时，按 [Node 运行时与构建依赖匹配](../../../references/node-runtime-compatibility.md)收集实际 Node 路径、版本、调用栈及已安装依赖信息，再选择配套工具链或兼容依赖组合。`@types/node@26` 不代表 Node 26 在执行；pnpm 硬链接不代表缓存损坏。修复后仍通过当前项目脚本验证完整链路。

## Taro HarmonyOS / OpenHarmony 常见问题

官方排障入口：[Taro 常见问题](https://docs.taro.zone/docs/harmony/troubleshooting)。以下条目适用于 Taro 4.x HarmonyOS / OpenHarmony 工程；若当前问题发生在 Taro → ASCF 元服务链路中，先确认错误来自 Taro/HarmonyOS 模块构建，而非 ASCF 生成产物或元服务签名。

### ERROR: Failed to get ModuleInfo properties 'meta.pkgPath'

| 字段 | 内容 |
| --- | --- |
| 影响范围 | HarmonyOS/OpenHarmony 模块由 IDE 或构建工具解析依赖时失败 |
| 待收集证据 | `build-profile.json5`、`obfuscation-rules.txt`、当前模块的混淆开关，以及清理缓存后的完整构建日志 |
| 可能原因 | 本地启用了属性、顶层、文件名或导出符号混淆，导致 IDE 无法正确解析依赖元数据 |
| 修复动作 | 在确认这些规则仅服务于当前问题模块后，关闭相关混淆规则；清理 IDE 缓存，再重新编译。不要为排障删除与其他模块或发布流程有关的混淆配置 |
| 重新验证 | IDE 能完成依赖解析，且完整构建不再出现该错误 |

需重点检查下列规则是否被启用：

```text
-enable-property-obfuscation
-enable-toplevel-obfuscation
-enable-filename-obfuscation
-enable-export-obfuscation
```

### ERROR: Cannot resolved import statement

| 字段 | 内容 |
| --- | --- |
| 影响范围 | 编译 `library` 模块时，外部依赖导入无法解析 |
| 待收集证据 | 发生错误的 library 模块 `build-profile.json5`、`useNormalizedOHMUrl` 配置位置、无法解析的依赖名称及完整构建日志 |
| 可能原因 | library 模块启用了 `useNormalizedOHMUrl`，导致外部依赖无法被正确解析 |
| 修复动作 | 仅在报错的 library 模块中将 `useNormalizedOHMUrl` 设置为 `false`，或移除该配置；不要未核对模块范围就全局修改其他模块 |
| 重新验证 | library 编译成功，外部依赖导入恢复解析 |

### ERROR: Duplicated files found in module default

| 字段 | 内容 |
| --- | --- |
| 影响范围 | 从“不使用核心库”切换为“使用核心库”后，默认模块出现重复文件 |
| 待收集证据 | `build-profile.json5` 的 `buildOption.externalNativeOptions`、当前核心库方案、重复文件的完整构建输出 |
| 可能原因 | 旧方案遗留的 SO 包 / CMake 外部原生构建配置仍被保留，与核心库引入的同名文件冲突 |
| 修复动作 | 确认已切换到核心库后，仅移除旧方案遗留的 `externalNativeOptions` SO/CMake 配置；若工程仍有自研 C/C++ 模块依赖该配置，先区分其归属，禁止直接删除 |
| 重新验证 | 清理后重新构建，默认模块不再报告重复文件，且仍需使用的原生模块可正常编译 |

典型待清理配置如下；仅在确认它属于旧 SO 包方案时移除：

```json5
{
  "apiType": "stageMode",
  "buildOption": {
    "externalNativeOptions": {
      "path": "./src/main/cpp/CMakeLists.txt",
      "arguments": "-DCMAKE_JOB_POOL_COMPILE:STRING=compile -DCMAKE_JOB_POOL_LINK:STRING=link -DCMAKE_JOB_POOLS:STRING=compile=8;link=8",
      "cppFlags": "",
      "abiFilters": [
        "arm64-v8a"
      ]
    }
  }
}
```

## 启动白屏与第三方依赖兼容性

首次安装前的导入链检查、条件加载原则及修复后验证，统一执行[转换工作流第 5.2 节](conversion-workflow.md#52-启动白屏与第三方依赖兼容性)。适用对象包括 polyfill，以及启动时访问浏览器对象的统计 SDK、存储库和其他第三方组件，不限于某一个库。

排障时收集已脱敏的冷启动首个异常、调用栈、入口导入链、依赖实际版本和目标运行环境；先区分异常阶段，再定位根因。安装成功后的用户运行验收不改变转换安装流程的收尾要求。

## 附录：入口 polyfill 导致白屏的案例

以下为用户提供的案例材料，不代表所有 ASCF 或该依赖版本的统一行为；具体版本与目标环境信息尚待补充。

| 字段 | 内容 |
| --- | --- |
| 问题现象 | 启动白屏，入口执行中断 |
| 案例根因 | `yet-another-abortcontroller-polyfill` 在模块求值时访问该案例执行上下文中不可用的 `EventTarget` |
| 待核验证据 | 冷启动首个异常与调用栈、入口导入链、polyfill 与 React Query 等传递依赖的实际版本、目标 ASCF 服务侧环境及相关 API 可用性 |
| 适配方向 | 在 Taro 源码或构建配置中按平台控制依赖加载本身，避免仅对初始化函数加条件而仍保留无条件静态导入 |
| 未闭环风险 | 条件加载可避开该启动异常，但仍须检查 React Query 等传递依赖对 `AbortController` 的后续使用；跳过 polyfill 不等于功能完整可用 |
| 验收 | 检查生成产物并重新编译安装；由用户冷启动、执行相关查询、取消、重试及异常路径，分别记录启动和功能结果，未验证项不得写成通过 |
