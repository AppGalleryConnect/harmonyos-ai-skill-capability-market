# DevEco CLI 构建与运行

用于采用 DevEco CLI 的 ASCF 构建与运行任务。执行前先确认当前工程的构建入口，再按需读取安装、构建或排障章节。

## 适用范围

| 工程类型 | 构建入口与本资料的使用方式 |
| --- | --- |
| 微信、支付宝原生小程序转换后的 ASCF 工程 | 使用 devecocli，构建前读取本资料。 |
| Taro 工程 | 使用项目 build:ascf、dev:ascf、run:ascf 脚本；仅当项目脚本明确调用 devecocli 时，参考本资料准备对应工具环境。 |
| uni-app 工程 | 使用 build_package 的 mp-harmony 目标；由构建集成管理底层工具，构建入口保持不变；元服务关联与签名配置由开发者手动完成。 |

DevEco Studio、HarmonyOS SDK 等底层环境与 devecocli 命令是不同层次的依赖，不能因共用工具链就替换框架规定的构建入口。

## DevEco CLI 安装与环境检查

### 检查运行环境

首次构建前执行：

```bash
node --version
npm --version
devecocli --version
```

- 使用已安装的 DevEco CLI 时，确认其运行所需的 Node.js 版本；命令可用且满足项目要求时直接复用。
- 本资料不提供安装、升级、降级或查询新版 DevEco CLI 的操作，也不得为尝试元服务自动签名而调整 CLI 版本。
- Windows 和 macOS 均需安装兼容的 DevEco Studio 及项目要求的 HarmonyOS SDK。DevEco Studio 推荐 6.1.0 或更高版本，最终以 CLI 与项目要求为准。
- CLI 自身运行的 Node 与它调用 Hvigor、ASCF 编译器时使用的 Node 可能不同。CLI 可以在满足其要求的 Node 22+ 下启动，而内部构建使用所选 Studio 自带的 Node 18；不能将 CLI 的 Node 要求直接套给内部构建，也不能为兼容内部构建而用 Node 18 启动要求 Node 22+ 的 CLI。
- 首次构建及工具链、依赖版本变更后，执行 [Node 运行时与构建依赖匹配](node-runtime-compatibility.md)。内部依赖不支持实际 Node 时，先选择配套工具链或兼容依赖组合，不能只切终端 PATH 后重试。

### 已安装 CLI 的验证

仅当 DevEco CLI 已由开发者自行安装并可用时，执行：

```bash
devecocli --version
devecocli help build
devecocli help run
```

确认终端可直接执行 `devecocli` 后再进入构建。命令不可用时，报告环境阻塞并由开发者自行处理；不得安装、更新、降级或替换 CLI、Node.js 和系统环境。

### 检查构建环境

1. 将工作目录设为已确认的 ASCF 工程根，核对 `AppScope/app.json5`、`build-profile.json5`、`hvigorfile.ts` 和 `ascf/`。
2. 按 [原生小程序执行流程](../skills/native/SKILL.md)确认开发者已手动完成元服务关联与签名配置；本资料不读取、检查或修改签名材料及配置。
3. 从工程级和模块级 `build-profile.json5` 确认实际可用的 product、模块、target 和构建模式，示例名称不能直接当成当前工程配置。
4. 默认使用 CLI 发现的 Studio 和 SDK；只有发现失败时才检查 `DEVECO_CLI_STUDIO_PATH`、`DEVECO_SDK_HOME` 和 PATH。不因可选环境变量为空而拒绝构建。
5. 需要诊断底层调用时，可临时设置 `DEVECO_CLI_DEBUG=1`，完成后恢复；诊断输出不得包含签名口令和凭据。

查询包和命令定义可使用 [DevEco CLI npm 包](https://www.npmjs.com/package/@deveco/deveco-cli)及本机 `devecocli --help`，具体选项以所安装版本的帮助为准。

## DevEco CLI 构建参数与验证

Windows 自动执行 CLI 前阅读 [Windows 命令执行与日志判定](windows-command-execution.md)，使用隐藏进程与文本日志，减少 `.cmd` 包装。`Ensure the project source is trustworthy before proceeding.` 的 stderr 提醒及 PowerShell `NativeCommandError` 不单独作为构建失败依据，须核对实际退出码、日志和产物。

执行前按 [Hvigor daemon 卡住的预防与恢复](hvigor-daemon.md)检查是否存在上一轮未结束的构建。长时间空闲后恢复、异常中断或工具链切换时核验 daemon 状态；执行期间监测日志和进程进度，不能将卡住的 `build/run` 反复并行启动。

### 执行构建

完成环境、工程路径和签名检查后，在 ASCF 工程根执行默认 debug 构建：

```bash
devecocli build
```

按任务选择实际存在的 product、模块或构建模式；以下名称仅为示例：

```bash
devecocli build --build-mode release
devecocli build --product default
devecocli build --modules entry
devecocli build --product default --modules entry --build-mode release
```

模块构建按模块类型生成 `.hap`、`.hsp` 或 `.har`，并解析所选模块依赖；product 构建可生成 `.app`。需要安装到设备时核对当前可运行模块生成的 signed HAP，不能把 product 级 `.app` 当作 HDC 安装包。

只有报错表明旧产物或缓存可能影响结果时，才先清理再构建：

```bash
devecocli build clean
devecocli build
```

两条命令依次执行；清理失败时先处理错误，不继续构建。不要将清理作为每次构建的默认步骤。

### 检查构建结果

- 进程退出码为 0，输出没有被忽略的构建错误。
- 用户要求产包时，从本次命令输出定位产物，核对文件实际存在且由本次构建生成或更新。
- 产物一般位于工程或模块的 `build/` 目录，具体路径由配置和工具链决定，不硬编码唯一位置，也不使用历史 HAP 代替当前产物。
- 报告实际命令、退出状态、产物路径与剩余告警；代码审查或 `convert` 成功均不等于构建成功。

### 构建并安装运行

仅在用户要求设备运行且完成 [原生小程序执行流程](../skills/native/SKILL.md)阶段三的包名、签名与设备检查后使用：

```bash
devecocli device list
devecocli run --module entry --device "<deviceId>"
```

将模块名和设备占位符替换为已确认的实际值。`run` 包含构建、安装和启动，不能用于替代用户仅要求的编译检查。多设备选择与定向 HDC 安装按 [原生小程序执行流程](../skills/native/SKILL.md)阶段三和[设备安装示例](../skills/native/examples.md#ascf-device-install)执行；每次使用包名前重新读取配置。只有存在与当前源码、product、模块和模式一致的最新产物时才考虑 `--skip-build`。

`run --uninstall` 会卸载已有应用并可能清除数据，仅在确认签名冲突且用户接受数据清除时使用，不作为安装失败的默认重试。

用户要求真机运行或调试时，须取得启动结果。改用 HDC 安装只是安装步骤：必须对同一设备继续执行 `hdc -t <deviceId> shell aa start -a <abilityName> -b <bundleName>`，执行前现场重读实际 product 的包名和当前运行模块的启动 Ability；不得只按 `modules[0]` 或写死 `EntryAbility`。安装和启动分别核验，启动失败时报告“已安装、启动受阻”，不重复构建或卸载。CLI 已确认启动成功时不重复启动；用户仅要求安装时按其范围结束。

元服务关联、调试签名和发布签名均不在本资料支持范围内，须由开发者手动完成。

## DevEco CLI 故障处理

| 现象 | 处理方式 |
| --- | --- |
| 找不到 devecocli | 检查全局安装结果、`npm config get prefix` 和 PATH；修正后重新验证版本。Windows 可用 `Get-Command devecocli`，macOS 可用 `command -v devecocli` 定位命令。 |
| CLI 启动即报正则标志等语法错误 | 检查实际 Node.js 版本与 PATH 顺序；使用满足已安装 CLI 要求的运行时，不把启动错误当作源码编译错误。 |
| 内部编译出现 ERR_REQUIRE_ESM / Unsupported engine | 按 [Node 运行时与构建依赖匹配](node-runtime-compatibility.md)定位实际子进程和依赖版本；不直接归因于终端 Node 太新或缓存损坏，不通过清空全部 Hvigor 缓存重试。 |
| 找不到 Studio 或 SDK | 核对本机安装、SDK 完整性及 CLI 发现信息，必要时设置 Studio 或 SDK 路径。 |
| build/run 停在 daemon 启动或连接、长时间无进展 | 按 [daemon 预防与恢复](hvigor-daemon.md)核验注册 PID、监听端口及启动日志；停止本次挂起调用，优先工具管理，必要时备份隔离确认失效的记录，再从原入口重试一次。`build clean` 不能代替 daemon 状态恢复。 |
| product、模块或 target 不存在 | 重新读取工程配置，改用真实名称，不猜测。 |
| 依赖解析或编译失败 | 根据原始输出定位依赖声明、转换源码或配置问题，修复后仍通过 devecocli 构建，不改走 hvigor/ohpm 平行链路。 |
| 签名或 Profile 错误 | 停止依赖签名的构建或装机操作，提示开发者在 IDE 或规定的平台流程中手动处理；不得读取材料、修改配置或执行签名命令。 |
| 无设备或存在多个候选 | 列出设备并确认目标，使用完整 deviceId；无设备不影响仅构建任务。 |

环境问题修正后重试原命令；同一错误没有新证据时不连续重试。用户侧配置或权限阻塞时，报告已完成步骤、原始错误和具体处理动作。
