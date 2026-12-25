# Windows 命令执行与日志判定

用于 Windows 下自动执行 DevEco CLI、HDC 等命令时避免额外控制台窗口，并正确处理原生命令 stderr。macOS 保持原命令入口和日志/退出码核验，不套用 Windows 参数。

## 隐藏启动，减少 CMD 包装

- 自动执行构建时，不通过 `cmd /c start` 或新开可见终端运行。使用宿主进程 API 时设置不显示窗口，例如 Node 子进程的 `windowsHide: true`；通过 PowerShell 启动独立进程时使用 `Start-Process -WindowStyle Hidden`，保留 PID 与日志。
- npm 全局安装的 `devecocli.cmd` 是启动包装器。核对当前命令实际指向的包后，可用符合 CLI 要求的 `node.exe` 直接执行同一包的 `cli.js`，减少 CMD 包装；这仍是 DevEco CLI 入口，不是绕过它直接构建 Hvigor。不要硬编码他人机器的 Node 或全局 npm 路径，不用 Studio Node 18 启动要求 Node 22+ 的 CLI。
- 在目标 ASCF 工程根执行，继承当前已核验的工具链环境。不要为了隐藏窗口改系统 PATH、修改 CLI/Hvigor 安装源码或更换构建链路。

下例仅适用于已确认的 npm 全局命令布局；其他安装方式先读取启动器定位真实入口。`$taskRoot` 为已确认的 ASCF 工程根，product、模块和模式须按当前工程替换；示例不执行安装或启动。

```powershell
$taskNode = (Get-Command node -ErrorAction Stop).Source
$taskLauncher = (Get-Command devecocli -ErrorAction Stop).Source
$taskCliEntry = Join-Path (Split-Path $taskLauncher) 'node_modules/@deveco/deveco-cli/cli.js'
if (-not (Test-Path -LiteralPath $taskCliEntry -PathType Leaf)) {
    throw '未找到当前启动器对应的 cli.js，先核对安装布局。'
}
$taskRoot = '<已确认的 ASCF 工程根绝对路径>'
# 为本次命令创建独立日志目录，不覆盖旧日志
$taskLogDir = Join-Path ([System.IO.Path]::GetTempPath()) ('deveco-cli-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $taskLogDir -ErrorAction Stop | Out-Null
$taskOut = Join-Path $taskLogDir 'stdout.log'
$taskErr = Join-Path $taskLogDir 'stderr.log'
$taskArgs = '"' + $taskCliEntry + '" build --product default --modules entry --build-mode debug'
$taskProcess = Start-Process -FilePath $taskNode -ArgumentList $taskArgs `
    -WorkingDirectory $taskRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $taskOut -RedirectStandardError $taskErr
# 提前持有句柄，避免 Windows PowerShell 5.1 等待后 ExitCode 为空
$null = $taskProcess.Handle
$taskProcess.Id
```

启动进程并不代表完成构建。继续按 [daemon 预防与恢复](hvigor-daemon.md)有界监测该 PID、两份日志及构建活动；使用宿主等待能力或 `WaitForExit` 后刷新进程对象并读取其 `ExitCode`。超时按该资料取消本次调用，不留下未管理的后台构建，不启动第二份重试。通过 `Start-Process` 启动时不能用父 PowerShell 的 `$LASTEXITCODE` 代替子进程 `ExitCode`。

若仍闪窗，定位实际新建窗口的进程、父进程、可执行文件及工具版本：隐藏外层不能保证第三方工具主动创建的所有子窗口也隐藏。确认问题来自 CLI/Hvigor 内部时记录证据和工具版本，采用受支持的修复版本或启动选项；不能把外层隐藏启动未解决的情况报告为已修复。

## stderr 提示与真正构建失败分开判断

CLI 1.3.10 的 `Ensure the project source is trustworthy before proceeding.` 为构建入口主动输出到 stderr 的提醒，不是要求输入确认的交互提示。在部分 PowerShell 环境中，尤其 Windows PowerShell 5.1，原生 stderr 可能显示为红色 `NativeCommandError` / `RemoteException`；`2>&1` 本身不能证明命令失败，也不会抑制窗口。

- 将 stdout、stderr 分别保留为文本日志，避免把 PowerShell 对 stderr 的格式化结果当作编译错误或注入业务修复。
- 同步直接调用原生命令时，立即保存该命令的 `$LASTEXITCODE`；隐藏进程用该子进程的 `ExitCode`。同时核对日志中的真实编译错误和本次产物。
- 警告存在但退出码为 0、构建日志和产物正常时，可报告构建成功并说明必要告警；非零退出或有未处理编译错误时仍按失败处理。不得全局关闭错误处理、丢弃 stderr，或把后续失败也当作警告忽略。
- 出现真实交互请求时按实际提示处理；不依据上述固定提醒虚构确认输入，也不通过重试不断启动新的 CMD 窗口。

命令启动与输出行为参考 [Start-Process](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.management/start-process)及 [PowerShell 原生命令输出](https://learn.microsoft.com/en-us/powershell/scripting/learn/shell/running-commands)。
