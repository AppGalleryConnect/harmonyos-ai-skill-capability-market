---
name: pushkit
description: 为基于 ASCF 框架的鸿蒙元服务工程接入或排查 Push Kit 服务通知订阅、服务动态、Push Token 与端云发送联调。不适用于原生 ArkTS 元服务工程。
---

# 消息推送

本技能适用于基于 ASCF 框架的鸿蒙元服务工程，覆盖原生 ASCF 工程、Taro 的 ASCF 目标和 uni-app 的 MP-HARMONY 目标。不适用于原生 ArkTS 元服务工程。

> **编译前检查签名**：按[签名检查](../../references/signing.md)只读核验当前构建目标的签名配置。缺失或无效时暂停，由开发者在 IDE 中手动配置，复查通过后再编译。不得自动生成签名或修改签名配置。

## 技能目标

完成Push Kit 服务通知订阅、服务动态、Push Token 与端云发送联调。先检查现有实现并复用业务入口，核实云侧与服务端条件，再修改对应源码并验证。

## 场景分流

按[源码工程识别](../../references/project-context.md)确认生成来源，在以下三种流程中选择一项：

| 工程场景 | 实现入口 | 执行资料 |
| --- | --- | --- |
| 原生 ASCF 元服务 | has.requestSubscribeMessage；修改 ascf/ascf_src | [原生 ASCF](references/native.md) |
| Taro 转换后的元服务 | Taro.requestSubscribeMessage；修改 Taro 源码，限定 ASCF 编译分支 | [Taro](references/taro.md) |
| uni-app 转换后的元服务 | uni.requestSubscribeMessage；修改 uni-app 源码，使用 MP-HARMONY 条件编译 | [uni-app](references/uniapp.md) |

## 工作流

1. 先按[接入工作流](references/workflow.md)完成第零步开场说明及第一步开发准备引导，保留 HarmonyOS开发者中心 操作步骤、官方链接、服务账号准备和实际模板 ID 收集要求；不能只输出配置结论。用户已提供的内容不重复询问。
2. 读取所选场景资料，检查源码、配置和依赖。缺少必需信息时主动向用户询问，得到明确答复后执行依赖该信息的步骤。
3. 根据实际业务修改既有入口和最小配置，保留其他平台逻辑，不编辑框架生成物。
4. 元服务签名问题按[公共签名流程](../../references/signing.md)处理；按[构建与验证](../../references/environment.md)执行对应入口。
5. 交付源码与配置变更、实际验证结果、云侧或服务端待办；未执行的联调不标记为已完成。

## 客户端代码示例

- [原生 ASCF：模板订阅与按需获取 Push Token](examples/native.md)。
- [Taro：ASCF 分支的模板订阅与 Push Token](examples/taro.md)。
- [uni-app：MP-HARMONY 条件编译的订阅与 Push Token](examples/uniapp.md)。
- [服务动态：原生场景按钮、code 校验与框架适配边界](examples/service-dynamics.md)。

先确认消息类型，不能把服务通知的模板订阅接口用于服务动态；取得授权、发送受理和设备收到分别验证。

## 服务端鉴权与发送资料

- [JWT 生成流程](references/jwt-generation.md)与[完整 Java 生成示例](examples/java-jwt.md)：服务账号字段、PS256、依赖、编译运行和 Bearer 用法。
- [官方服务通知 Java Demo](references/java-server-demo.md)与[发送、自助测试](references/delivery.md)：按实际发送方式读取。
- [服务动态接入](references/service-dynamics.md)：按[场景索引](references/service-timeline-scenes.md)读取对应状态字段，再使用[请求体、响应及错误码](references/service-timeline-send.md)，包含外卖制作中和待支付的完整示例。
