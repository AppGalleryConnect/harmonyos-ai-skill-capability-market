# SDK 版本与扫描参数

## 配置、设备与打包字段

| 信息 | 工程字段 | 打包字段 | 判断用途 |
| --- | --- | --- | --- |
| 编译 SDK | `compileSdkVersion` | `compileSdkVersion` | 提供声明与工具链；核对实际使用的 SDK，不能仅看配置 |
| 目标版本 | `targetSdkVersion` | `targetAPIVersion` | 系统对明确按 target 隔离的行为选择新旧语义 |
| 最低兼容版本 | `compatibleSdkVersion` | `minAPIVersion` | 安装门槛；设备 API 低于包中最低要求时不能安装 |
| 设备 API | 不属于工程配置 | 不由应用包设定 | 当前系统实际提供的能力与行为版本 |

保持 `compatible ≤ target ≤ 实际编译 SDK`，按实际 API 版本顺序比较，不比较版本字符串的字典序。回读所选 product 和最终包，确认没有采用其他 product 或默认值。升级编译 SDK 不要求同步抬高 target；按主流程保留未要求改变的 compatible，不降低原 target/compatible。降低安装门槛不能补齐旧系统缺失的能力。

跨格式比较时使用已核实的 API 级别，例如 `26.0.0`（API 26）晚于 `6.1.1(24)`（API 24）。写入工程时使用下文的配置格式。

## API 家族与设备查询

按准确声明及 SDK 所属路径区分 OpenHarmony 底座与 HarmonyOS 专有接口。旧格式下，底座 `since N` 对应 `deviceInfo.sdkApiVersion`；专有 `since X.Y.Z(N)` 对应 `distributionOSApiVersion` 的平台版本。旧平台数值按 `X * 10000 + Y * 100 + Z` 编码，例如 `5.0.2` 对应 `50002`，不能与 API Level `14` 直接比较。此编码仅用于已核实采用该定义的字段和旧格式，不推广到 API26 及以后的字段或返回值。

设备“设置 → 关于本机”应查 **API 版本**，也可对明确设备使用 HDC 查询 `const.ohos.apiversion`、`const.product.os.dist.apiname`、`const.product.os.dist.apiversion`，或读取真实 deviceInfo 属性。面向消费者的 ROM 版本以及 `distributionOSVersion`、`displayVersion`、设备型号不能证明 API 版本。查询接口本身也须在工程最低版本可用。

废弃迁移的调用保护见[API 兼容保护](compatibility.md)；行为变化及设备边界见[target 升级兼容](../upgrade/upgrade-compatibility.md)，行为门槛不能从接口 since 推导。设备支持范围结合实际业务和设备证据决定；[设备支持查询](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/support-device)与[设备 API 分布查询](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/sdk-version-percentage)只作当次参考，记录查询时间。

以上版本背景提炼自 2026-08-28 官方快照：[兼容性介绍](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/app-compatibility-intro)、[兼容性关键信息](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/app-compatibility-influence-factor)、[API26 版本格式](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/version-number-26)。具体属性和工具能力仍核对实际 SDK。

## 配置与扫描

HarmonyOS 工程级 `build-profile.json5` 的 `targetSdkVersion` 和 `compatibleSdkVersion` 按各字段自身已核实的 API 级别选择格式。API 10–25 写入 `"X.Y.Z(N)"`，其中 `N` 是 API 级别。API 26 起写入 `"X.Y.Z"`。例如，使用 API 26 SDK 编译且目标为 API 24 时，`targetSdkVersion` 写 `"6.1.1(24)"`。OpenHarmony 配置中的 API 10–25 则使用数值 API 级别 `N`。 [Hvigor 错误码 00306042](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/ide-hvigor-errorcode-00306/)

配置值省略 SDK 通道。SDK 26.0.0 Beta1、Beta2、Release 对应的 `targetSdkVersion` 均为 `"26.0.0"`。配置覆盖、宿主覆盖和运行范围不得用 Beta/Release 排序拒绝同平台 target。

扫描参数保留精确通道。起点默认取同平台最早阶段；显式平台终点未指定通道时，选择规则包中不超过实际 SDK 的最晚阶段。数字终点与选定 SDK 的 API 级别相同时，采用该 SDK 的完整平台和阶段。显式指定了阶段的 from/to 原样核对，阶段缺失或超过 SDK 上限时停止对应扫描。

| SDK | 用户输入 | 配置 target | 精确 from | 精确 to |
|---|---|---|---|---|
| 26.0.1 Release | 22 → 24 | 6.1.1(24) | 6.0.2(22) Beta1 | 6.1.1(24) Release |
| 26.0.0 Beta1 | 22 → 26 | 26.0.0 | 6.0.2(22) Beta1 | 26.0.0(26) Beta1 |
| 26.0.0 Beta2 | 23 → 26 | 26.0.0 | 6.1.0(23) Beta1 | 26.0.0(26) Beta2 |
| 26.0.0 Release | 23 → 26 | 26.0.0 | 6.1.0(23) Beta1 | 26.0.0(26) Release |
| 26.0.1 Release | 23 → 26 | 26.0.1 | 6.1.0(23) Beta1 | 26.0.1(26) Release |

内置目录来自 DevEco 26.0.0.821 的规则目录和 project-api-change-assistant JAR，两份版本清单一致，共 30 个精确版本，来源清单和版本数据均带 SHA256。运行时使用选定 SDK 元数据及规则包中带有 API 级别的版本声明，解析同平台下省略 `(API)` 的目录、JAR 和规则清单版本。向 DevEco 后端传规则包的实际阶段名。SDK 平台版本、API 级别和 IDE 构建号分别读取。新版本沿用已有格式和后端接口时可直接发现，无需逐版增加代码。目标规则资源缺失时停止该范围的扫描。版本和通道已核验且内容为 `[]` 的资源记为该阶段零条 DevEco 规则。同阶段已有官方变更时逐条核对，仍缺证据的阶段保留资料缺口。API13 从 Beta3 开始，API20 包含 Beta5。只使用有证据的版本和通道。

运行记录和报告分别保留 `configuredTargetSdkVersion`、`scanFromSdkVersion`、`scanToSdkVersion`、`compileSdkVersion`、原始输入和解析依据。HAR 已配置 target26 时仍可提供原适配基线 `--from 22`，无需回退工程配置；通道展开后的 from 必须小于 to。

## 官方 SDK 发布阶段清单

下表列出本工具范围内从 API 13 起已核实的 32 个 HarmonyOS SDK 发布阶段，按 SDK 版本和通道排序。精确阶段可用于 `--from`、`--to`，区间为 `(from,to]`。实际可扫描范围取决于本机 SDK 和 DevEco 规则包。 [华为 26.0.0 版本概览](https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-2600) · [华为 26.0.1 版本概览](https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-2601)

新增目标可由已选 SDK 和规则资源核实。随包清单和本地证据均不足时，目标校验按需查阅华为最新发布清单及配套版本说明。 [目标核查](verification.md#找到并核对工具)

| 序号 | 精确扫描版本 | 说明 |
| --- | --- | --- |
| 1 | `5.0.1(13) Beta3` | API 13 Beta3 |
| 2 | `5.0.1(13) Release` | API 13 Release |
| 3 | `5.0.2(14) Beta1` | API 14 Beta1 |
| 4 | `5.0.2(14) Release` | API 14 Release |
| 5 | `5.0.3(15) Beta1` | API 15 Beta1 |
| 6 | `5.0.3(15) Beta2` | API 15 Beta2 |
| 7 | `5.0.3(15) Release` | API 15 Release |
| 8 | `5.0.4(16) Release` | API 16 Release |
| 9 | `5.0.5(17) Beta1` | API 17 Beta1 |
| 10 | `5.0.5(17) Release` | API 17 Release |
| 11 | `5.1.0(18) Release` | API 18 Release |
| 12 | `5.1.1(19) Beta1` | API 19 Beta1 |
| 13 | `5.1.1(19) Release` | API 19 Release |
| 14 | `6.0.0(20) Beta1` | API 20 Beta1 |
| 15 | `6.0.0(20) Beta2` | API 20 Beta2 |
| 16 | `6.0.0(20) Beta3` | API 20 Beta3 |
| 17 | `6.0.0(20) Beta5` | API 20 Beta5 |
| 18 | `6.0.0(20) Release` | API 20 Release |
| 19 | `6.0.1(21) Beta1` | API 21 Beta1 |
| 20 | `6.0.1(21) Release` | API 21 Release |
| 21 | `6.0.2(22) Beta1` | API 22 Beta1 |
| 22 | `6.0.2(22) Release` | API 22 Release |
| 23 | `6.1.0(23) Beta1` | API 23 Beta1 |
| 24 | `6.1.0(23) Beta2` | API 23 Beta2 |
| 25 | `6.1.0(23) Release` | API 23 Release |
| 26 | `6.1.1(24) Beta1` | API 24 Beta1 |
| 27 | `6.1.1(24) Release` | API 24 Release |
| 28 | `26.0.0(26) Beta1` | API 26 Beta1 |
| 29 | `26.0.0(26) Beta2` | API 26 Beta2 |
| 30 | `26.0.0(26) Release` | API 26 Release |
| 31 | `26.0.1(26) Beta1` | API 26.0.1 Beta1 |
| 32 | `26.0.1(26) Release` | API 26.0.1 Release |
