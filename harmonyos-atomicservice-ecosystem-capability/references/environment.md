# 构建环境与验证

## 环境准备

按工程锁文件、packageManager 和实际版本准备依赖，复用已有可用环境。Windows 与 macOS 路径均以实际工程为准，带空格的路径加引号，不硬编码安装目录。

原生 ASCF 构建可使用已安装的 DevEco CLI。仅检查当前可用版本和构建命令帮助；命令缺失、版本不兼容或环境异常时，说明阻塞并由开发者手动处理。

```bash
node --version
npm --version
devecocli --version
devecocli help build
```

不得安装、升级、降级或以任何方式修改 `devecocli`；不得为验证自动签名能力而查找新版本。准备兼容的 DevEco Studio、HarmonyOS SDK 和 HDC；仅在工具发现失败时说明可能需要开发者检查 DEVECO_CLI_STUDIO_PATH、DEVECO_SDK_HOME 与 PATH。失败时保留原始错误，不改走未经确认的平行构建入口。

Windows 自动执行时按 [Windows 命令执行与日志判定](windows-command-execution.md)隐藏启动、保留 stdout/stderr 和子进程退出码，减少 `.cmd` 包装。CLI 的源码可信提醒可能被 PowerShell 显示为 `NativeCommandError`，不能据此直接判断编译失败或丢弃全部 stderr。

## 三种验证入口

执行前按 [Hvigor daemon 卡住的预防与恢复](hvigor-daemon.md)确认同一工程没有未结束的构建；长时间空闲、异常中断或工具链切换后核验 daemon 状态。构建期间监测日志与实际进度；停在 daemon 连接或启动时按该资料诊断、恢复，再从原入口重试一次，不把失败改写成“生态能力代码错误”或无限重复装机。

### 原生 ASCF

在已确认的 ASCF 根检查路径、当前 product 与签名，再执行：

```bash
devecocli build
# entry 替换为实际可运行模块；仅在需要设备验证时使用
devecocli run --module entry --device "<deviceId>"
```

需要 HAP 时可用 devecocli build --modules entry 选择实际模块；发布模式按真实 product 和发布签名配置执行，所需发布签名由开发者在 IDE 中配置。需要时先查询 devecocli help build/run；不要把 product 级 .app 当作安装 HAP。仅缓存或旧产物确实相关时执行 devecocli build clean。

用户要求真机运行/调试时优先使用指定实际模块、设备的 `devecocli run`。若改用 HDC，先以 `hdc -t <deviceId> install -r "<hapPath>"` 安装，确认成功后继续对同一设备执行 `hdc -t <deviceId> shell aa start -a <abilityName> -b <bundleName>`。启动前重读当前 product 生效包名及实际运行模块的 `module.json5`，结合 `mainElement`、`abilities` 和入口配置确定启动 Ability，不假定 `modules[0]` 或 `EntryAbility`。安装、启动分别核验，锁屏等导致启动失败时报告“已安装、启动受阻”；CLI 已确认启动成功时不重复启动。仅安装请求不额外启动。

### Taro

从源码工程根核对项目脚本和包管理器，依次执行已配置的 build:ascf、dev:ascf，按任务需要再执行 run:ascf：

```bash
npm run build:ascf
npm run dev:ascf
npm run run:ascf
```

pnpm 工程全程使用 pnpm run 对应脚本。先确认 outputRoot 与脚本进入同一 ASCF 壳工程；源码变化后重新生成，不用旧 rawfile 掩盖未生效的改动。不要绕过项目脚本直接运行内部 ASCF 构建命令。

### uni-app

检查 build_package 集成是否可用及其真实参数定义。使用 mp-harmony 目标，调试运行采用 debug，发布打包采用 release；不猜测工具 schema，不改走 hvigor、ascf build 或 HBuilderX shell CLI。工具不可用时明确说明阻塞。

## 结果判定

1. 真实构建的退出状态或工具返回成功，日志没有被忽略的错误；需要产物时定位本次生成的 HAP，核对时间与路径。
2. 需要安装时先枚举设备。多目标且用户未指定时列出完整 target，主动询问选择；安装命令使用已确认设备，不能代选或向所有设备发送。
3. 只有真实观察到安装成功才报告安装完成；要求运行/调试时还须核验启动结果，不能把安装成功写成已运行。登录、支付、授权、消息接收和广告展示各自提供业务证据。缺少设备或云侧条件时列明未验证项。
4. 设备网络请求失败时核查域名、授权、TLS 及调试环境；按设备实际设置检查“开发中元服务豁免管控”，不作为正式发布的网络配置替代。
