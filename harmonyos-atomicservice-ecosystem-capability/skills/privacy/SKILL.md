---
name: privacy
description: 为基于 ASCF 框架的鸿蒙元服务工程接入或排查隐私协议托管、授权查询与变化监听、设备权限声明一致性。不适用于原生 ArkTS 元服务工程。
---

# 隐私托管

本技能适用于基于 ASCF 框架的鸿蒙元服务工程，覆盖原生 ASCF 工程、Taro 的 ASCF 目标和 uni-app 的 MP-HARMONY 目标。不适用于原生 ArkTS 元服务工程。

> **编译前检查签名**：按[签名检查](../../references/signing.md)只读核验当前构建目标的签名配置。缺失或无效时暂停，由开发者在 IDE 中手动配置，复查通过后再编译。不得自动生成签名或修改签名配置。

## 技能目标

完成隐私协议托管、授权查询与变化监听、设备权限声明一致性。先检查现有实现并复用业务入口，核实云侧与服务端条件，再修改对应源码并验证。

## 场景分流

按[源码工程识别](../../references/project-context.md)确认生成来源，在以下三种流程中选择一项：

| 工程场景 | 实现入口 | 执行资料 |
| --- | --- | --- |
| 原生 ASCF 元服务 | has.getPrivacySetting / onPrivacyStateChanged；修改 ascf/ascf_src | [原生 ASCF](references/native.md) |
| Taro 转换后的元服务 | Taro 隐私 API；修改 Taro 源码，限定 ASCF 编译分支 | [Taro](references/taro.md) |
| uni-app 转换后的元服务 | uni 隐私 API；修改 uni-app 源码，使用 MP-HARMONY 条件编译 | [uni-app](references/uniapp.md) |

## 核心规则

- 云侧设备权限调用协议与工程相关权限声明必须一致，运行时校验不通过时不能认定已接入。
- 隐私托管由平台提供，用户同意后才进入处理个人信息或申请敏感权限的业务；不重复新增协议弹窗。
- 业务代码只修改对应框架源码，权限和 metadata 修改维护配置，不把修复写进生成目录。
- 正式云侧接入的前置核验与本地 Debug 模拟分别判断；uni-app 的占位链接例外不套到原生/Taro。

## 工作流与资料

按[三模块接入流程](references/workflow.md)执行：

1. **开场、HarmonyOS开发者中心 云侧权限配置与门禁**：展示[云侧具体操作](references/cloud-setup.md)，主动收集并校验实际协议链接和权限清单，缺项时说明补齐方法。
2. **声明工程侧同一组设备权限**：按[权限声明与一致性检查](references/permission-declarations.md)增量修改维护配置；权限标识按需查阅[参考表](references/permissions.md)，不默认增加权限。
3. **源码入口接入隐私组件（搭配示例代码）**：读取当前场景资料和[原生 ASCF](examples/native.md)、[Taro](examples/taro.md)或[uni-app](examples/uniapp.md)示例，随后核对[Debug／发布分支](references/debug-release.md)，完成对应构建与验证；元服务签名问题按[公共签名流程](../../references/signing.md)处理。

分别报告云侧配置、权限声明、授权状态、业务放行和未验证项；必要前置未完成时给出具体操作步骤，补齐后从受阻步骤继续。
