# Hvigor daemon 卡住的预防与恢复

适用于 `devecocli build/run`，以及 Taro、uni-app 原构建入口内部调用 Hvigor 时的 daemon 启动、连接或状态冲突。始终保留所选场景的构建入口。

## 一、构建前尽量避免冲突

1. **同一工程串行构建**：记录本次命令、工程根和进程标识。前一轮编译、装机或热更新未结束时，不再从另一个终端、IDE 或脚本启动同一工程的构建。中断后先确认本次客户端及其构建子进程已结束，不能因终端停止输出就重复启动。
2. **复用前检查 daemon 状态**：首次构建、长时间空闲后恢复、异常中断或工具链切换后，按下节核对当前工具链的 daemon 状态。其他构建正常且环境未变时，不要求每轮清理或重启 daemon。
3. **核对 Java 工具链**：记录 Hvigor 实际使用的 JDK 路径、版本和启动日志，不以终端 `java -version` 代替内部 JDK。启动即退出时先检查实际 JDK、JVM 参数、权限和 daemon 日志；注册文件本身不能证明启动成功。
4. **有界等待**：启动前保存日志位置和进程标识，每 30～60 秒检查一次进度。连续约 120 秒无输出时，结合日志更新时间、进程、端口和下载/编译活动判断；仅无终端输出不能认定卡死。连接 daemon 阶段持续无进展时应中断本次等待并诊断。整轮构建按项目历史耗时设置总时限，无基线可先设 10 分钟；有真实进度时说明依据后调整，不能无限续等。
5. **按需避免复用异常 daemon**：重复出现 daemon 复用问题、且当前入口支持时，可在当前工程 `hvigor/hvigor-config.json5` 中最小合并 `execution.daemon: false`，仍从原入口构建。保留其他字段，记录原值和是否需恢复。此项不能保证禁用工具链内部独立的 Java daemon，必须通过实际日志验证；若入口显式传入 `--daemon`，先核对覆盖关系。不要向 `devecocli`、Taro 或宿主工具猜传 `--no-daemon`。

Hvigor 命令和配置的官方说明见 [daemon 参数](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-hvigor-commandline/)与 [hvigor-config.json5](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-hvigor-set-options/)。工具版本和运行方式不同，具体支持情况以本机帮助及实际调用为准。

## 二、识别失效注册记录

保留当前构建日志、daemon 日志及实际工具链版本，检查最后停在启动、连接、依赖下载、编译还是装机。必要时临时启用 `DEVECO_CLI_DEBUG=1` 取得底层调用，完成后恢复原值。

使用当前构建实际的 Hvigor 用户目录；默认通常为用户主目录下 `.hvigor`，如果环境或日志显示其他目录则以实际值为准。Java daemon 注册记录常见于 `daemon/cache/java-daemon.json`；不同版本结构可能不同。仅提取 PID、端口和文件更新时间，不输出 `sessionId`、密钥或整个注册文件。

Windows PowerShell 的只读检查示例：

```powershell
# 替换为日志确认的 Hvigor 用户目录，不沿用其他机器的路径
$taskHvigorRoot = Join-Path $env:USERPROFILE '.hvigor'
$taskRegistry = Join-Path $taskHvigorRoot 'daemon/cache/java-daemon.json'
$taskInfo = Get-Content -LiteralPath $taskRegistry -Raw | ConvertFrom-Json
$taskDaemonPid = [int]$taskInfo.pid
$taskDaemonPort = [int]$taskInfo.port
if ($taskDaemonPid -le 0 -or $taskDaemonPort -le 0 -or $taskDaemonPort -gt 65535) {
    throw '注册记录字段无效，需核对当前版本结构。'
}
Get-Item -LiteralPath $taskRegistry | Select-Object FullName,LastWriteTime
Get-CimInstance Win32_Process -Filter "ProcessId = $taskDaemonPid" |
    Select-Object ProcessId,Name,ExecutablePath,CreationDate
Get-NetTCPConnection -State Listen -ErrorAction Stop |
    Where-Object LocalPort -eq $taskDaemonPort |
    Select-Object LocalAddress,LocalPort,OwningProcess
```

macOS 先从实际注册文件提取 PID 和端口，再将以下占位符替换为核实的整数：

```bash
ps -p <实际PID> -o pid=,lstart=,comm=
lsof -nP -iTCP:<实际端口> -sTCP:LISTEN
```

两端均须在本机核对进程命令行是否确为当前工具链的 `hvigor-java-daemon.jar`，以及监听端口的所属进程；对外只保留脱敏结果。查询权限不足或字段无法解析，记为“尚未确认”，不能当作 PID 不存在。

| 观测结果 | 判断和后续动作 |
| --- | --- |
| 注册 PID 不存在、端口未监听，构建持续连接该记录 | 失效注册记录的证据；按第三节恢复。PID 和端口每次现场读取，不使用案例固定值。 |
| PID 存在，但为其他进程；或端口被其他进程占用 | 可能发生 PID/端口复用；不得终止该无关进程，先确认 daemon 日志及记录归属。 |
| 匹配的 Java daemon 存活且监听正常 | 不能按“死 PID”清记录；检查是否忙于其他构建、握手失败或实际编译任务停滞。 |
| Java daemon 启动后立即退出 | 检查退出码及启动日志中的 JDK、JVM 参数、资源或权限错误；只清记录可能再次复现。 |
| 新记录或端口正在变化 | 可能正在启动或重启；短时复查，不能在初始化过程中移动注册文件。 |

“整个系统没有 Java 进程”与“该记录失效”不是同一检查。以记录指向的实际进程和端口为依据；仅观察到旧 PID 不足以证明一定由 idle 退出清理缺陷导致。

## 三、发生后如何恢复

1. **停止本次挂起调用**：先取消本次 CLI / 项目脚本任务，记录退出或取消结果；确认它不会继续重试连接或并发启动。必要时仅结束已确认属于本次任务的进程树，不按进程名批量结束所有 Node/Java，不影响其他项目。
2. **优先使用工具管理 daemon**：在当前 ASCF 工程根，使用与失败构建相同版本、相同 Node/JDK 和 Hvigor 用户目录的 wrapper 查询 `--status-daemon`，必要时执行 `--stop-daemon`。例如 Windows 已有匹配 wrapper 时用 `& .\hvigorw.bat --status-daemon` / `& .\hvigorw.bat --stop-daemon`，macOS 用 `./hvigorw --status-daemon` / `./hvigorw --stop-daemon`。无 wrapper 时可用日志中已确认的 Node 和 `hvigorw.js` 执行同一管理参数。每条管理命令设约 30 秒时限，不因管理命令也卡住而无限等待；不默认执行 `--stop-daemon-all`。这些是诊断/管理命令，不是改走直接 Hvigor 构建。
3. **复核 Java daemon 状态**：管理命令成功不等于 Java daemon 注册记录已清理；再次核对记录 PID、监听端口和日志。普通 Hvigor daemon 状态列表也不能替代独立 Java daemon 的核验。
4. **仅隔离确认失效的记录**：工具未修复记录且 PID 已不存在、端口未监听时，确认使用同一 Hvigor 用户目录的其他工程和 IDE 没有正在构建或启动 daemon。该文件可能跨工程共享，不能仅凭当前工程失败就处理。满足条件后重新读取记录并核对内容、更新时间及进程/端口未变，再将实际 `java-daemon.json` 改名为带时间戳的备份，交给工具重建。重命名前验证目标绝对路径属于已确认目录，保留原备份且不覆盖；发现并发变化立即停止。无法排除其他构建时说明阻塞，不强行清理。
5. **不扩大清理范围**：不删除整个 `.hvigor`、`daemon`、`project_caches` 或依赖缓存，不删除 `daemon-sec.json`、`key.txt` 等认证材料，也不伪造 PID、端口或 session。此类问题不默认通过重装依赖、改业务源码、重新签名或卸载应用处理。
6. **恢复原入口一次验证**：仍通过原生 `devecocli build/run`、Taro 已确认的项目脚本或 uni-app `build_package` 执行；确认新的 daemon 成功启动或连接、记录指向真实进程，且构建继续推进。不能要求新端口一定不同，端口可复用。若同样卡住或 daemon 再次退出，保留本轮证据，报告具体阻塞，不反复清记录或重试；按启动日志进一步处理 JDK、端口或工具链问题。

用户级记录的改名隔离是失效状态下的恢复措施，不作为每轮构建前的常规动作。需要改工具链、配置或修复依赖时，在确认实际原因后最小处理。

## 四、验收与交付

分别说明“失效记录已隔离/新 daemon 已正常启动”“编译完成”“产包完成”“安装完成”“业务验证结果”，未执行或未取得证据的项明确标记。进程存活、端口监听或命令不再卡住，仅证明恢复有进展，不代表构建、安装或业务已经成功。
