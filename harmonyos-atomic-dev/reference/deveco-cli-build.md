# DevEco CLI 编译与打包

用于本地原生元服务源码的编译和包产物验证。只执行构建相关命令。开发者自行安装 DevEco CLI、准备 DevEco Studio 和项目要求的 HarmonyOS SDK，登录、账号关联、证书、Profile、签名及发布也由开发者自行处理。

## 环境与目标

1. 在目标工程根目录执行以下检查。Windows 可用 `Get-Command devecocli`、macOS 可用 `command -v devecocli` 定位命令。Node.js 版本按已安装 CLI 的要求选择。

   ```sh
   node --version
   devecocli --version
   devecocli help build
   ```

2. 核对 `AppScope/app.json5`、`build-profile.json5`、`hvigorfile.ts` 和所选模块的配置。从工程的 `products`、`modules`、模块的 `targets` 和 `buildModeSet` 确认真实名称。CLI 找不到 Studio 或 SDK 时再检查本机安装及 `DEVECO_CLI_STUDIO_PATH`、`DEVECO_SDK_HOME` 和 PATH。CLI 不可用时提示开发者按 [DevEco CLI 官方指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-deveco-cli-options/) 自行准备。
3. 使用工程现有的未签名构建目标。只检查 `products[].signingConfig` 及方案名称。目标已绑定实际签名方案时，由开发者自行使用 DevEco CLI 处理。未签名的 HAP 和 APP 可用于核验本地构建结果。

## 编译和打包

从工程根目录运行符合目标的命令。直接调用技能生成默认示例时，先构建入口模块 HAP，再构建整个 product 的 APP。两次调用依次执行并核验各自产物。下列示例使用模板中的 product、模块和模式，实际执行时使用工程配置中的有效名称。

| 目标 | 命令示例 | 核验 |
| --- | --- | --- |
| 编译并验证入口模块 | `devecocli build --product default --modules entry` | 入口模块生成 `.hap` |
| 构建整个 product | `devecocli build --product default` | 生成 `.app` |
| 构建 release 模式的包 | `devecocli build --product default --build-mode release` | 确认该构建模式存在且生成对应 `.app` |

模块可用空格分隔，也可用 `模块@target` 指定目标。模块构建会解析依赖，按模块类型生成 `.hap`、`.hsp` 或 `.har`。未指定构建模式时，DevEco CLI 默认使用 debug。

记录运行命令、退出码和首个有效错误。从构建输出定位产物，或在工程和所选模块的 `build/` 下检索，确认文件由本次构建生成或更新。退出码为零、日志无构建错误且目标产物已核实后，报告构建成功和实际产物路径。分别说明编译中断、退出成功但缺少产物、工具不可用等状态。

## 构建失败时

- 产品、模块、模式或 SDK 不匹配时，重新核对工程配置和本机工具版本。依赖、ArkTS、资源或路由报错时，依据原始输出修复当前工程后重试原命令。
- 日志明确指向残留缓存或陈旧构建产物时，可先执行 `devecocli build clean`，成功后再执行原构建。若 CLI 报告签名或账号阻塞，保留原有工程配置并将报错和命令交给开发者自行处理。
- 若环境缺失或无法执行命令，交付源码和可复现命令，并明确标记构建尚未验证。

[DevEco CLI 命令参考](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-deveco-cli-options/)
