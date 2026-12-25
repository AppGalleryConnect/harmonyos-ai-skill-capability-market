---
name: login
description: 为基于 ASCF 框架的鸿蒙元服务工程接入或排查华为账号静默登录、账号关联、openID/unionID 和登录配置排障。不适用于原生 ArkTS 元服务工程。
---

# 华为账号登录

本技能适用于基于 ASCF 框架的鸿蒙元服务工程，覆盖原生 ASCF 工程、Taro 的 ASCF 目标和 uni-app 的 MP-HARMONY 目标。不适用于原生 ArkTS 元服务工程。

> **编译前检查签名**：按[签名检查](../../references/signing.md)只读核验当前构建目标的签名配置。缺失或无效时暂停，由开发者在 IDE 中手动配置，复查通过后再编译。不得自动生成签名或修改签名配置。

## 技能目标

完成华为账号静默登录、账号关联、openID/unionID 和登录配置排障。先检查现有实现并复用业务入口，核实云侧与服务端条件，再修改对应源码并验证。

## 场景分流

按[源码工程识别](../../references/project-context.md)确认生成来源，在以下三种流程中选择一项：

| 工程场景 | 实现入口 | 执行资料 |
| --- | --- | --- |
| 原生 ASCF 元服务 | has.login；修改 ascf/ascf_src | [原生 ASCF](references/native.md) |
| Taro 转换后的元服务 | Taro.login；修改 Taro 源码，限定 ASCF 编译分支 | [Taro](references/taro.md) |
| uni-app 转换后的元服务 | uni.login；修改 uni-app 源码，使用 MP-HARMONY 条件编译 | [uni-app](references/uniapp.md) |

## 工作流

1. 阅读[接入流程与核验要求](references/workflow.md)，确认业务分支、云侧状态及待补信息；用户已提供的内容不重复询问。
2. 读取所选场景资料，检查源码、配置和依赖。缺少必需信息时主动向用户询问，得到明确答复后执行依赖该信息的步骤。
3. 根据实际业务修改既有入口和最小配置，保留其他平台逻辑，不编辑框架生成物。
4. 元服务签名问题按[公共签名流程](../../references/signing.md)处理；按[构建与验证](../../references/environment.md)执行对应入口。
5. 交付源码与配置变更、实际验证结果、云侧或服务端待办；未执行的联调不标记为已完成。

## 登录代码示例

- [原生 ASCF：has.login 回调与页面入口](examples/native.md)。
- [Taro：ASCF 目标下的 Taro.login](examples/taro.md)。
- [uni-app：MP-HARMONY 条件编译与 uni.login](examples/uniapp.md)。

三种场景均不要求配置 Client ID。示例只调用客户端登录 API，记录脱敏字段状态，不上传 code 或实现后端换票。
