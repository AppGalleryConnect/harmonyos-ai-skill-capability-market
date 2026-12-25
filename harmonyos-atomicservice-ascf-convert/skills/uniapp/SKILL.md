---
name: uniapp
description: 将 uni-app 小程序通过 mp-harmony 编译为基于 ASCF 框架的鸿蒙元服务工程，处理条件编译、包名、运行打包及构建排障；元服务关联与签名由开发者手动完成。 本技能不适用于原生 ArkTS 元服务工程。
---

# uni-app 小程序转鸿蒙元服务

本流程的目标是基于 ASCF 框架的鸿蒙元服务工程，不适用于原生 ArkTS 元服务工程。

## 工作流

1. 在已确认的应用源码根读取工程依赖、锁文件及 manifest.json 的 mp-harmony 配置。
2. 阅读项目说明与调试流程，检查依赖、MP-HARMONY 条件分支及裸 wx API；列出需修改的位置与原因，按用户授权范围处理。
3. 以 manifest.json 的 mp-harmony.distribute 为包名依据；元服务关联与调试、发布签名均由开发者在 IDE 或规定的平台流程中手动完成。
4. 使用宿主 build_package 的 mp-harmony 目标：debug 用于调试运行，release 用于发布打包。先检查工具真实参数定义，不能把描述性参数直接猜成工具 schema。首次构建及工具链、依赖变更后，按 [Node 运行时与构建依赖匹配](../../references/node-runtime-compatibility.md)核验宿主实际使用的编译环境；宿主未提供内部信息时说明待核实项，不以终端 Node 版本代替，也不改走其他构建入口。
5. 只修改源码和 harmony-mp-configs 中有依据的增量配置，不修改 dist、unpackage 或 .mp-harmony 生成物；保留宿主字段。
6. 分别报告编译、产包、安装与业务验证结果。工具不可用时说明环境阻塞，不改走原生小程序或 Taro 构建链路。

禁止对 uni-app 源码执行 ascf convert，也不直接运行 hvigor、ascf build 或 HBuilderX CLI。**本子技能不提供元服务关联、签名生成、签名配置、证书或 Profile 排障**：不得执行或建议执行签名/关联命令，不得修改签名配置，不得安装、升级、降级或查询新版 DevEco CLI 以尝试自动签名，也不得查找、读取、复用、比较本机或其他工程的签名材料、配置、证书和 Profile。签名或关联未就绪时，停止依赖该配置的构建、安装和调试，并提示开发者在 IDE 或规定的平台流程中手动完成；后文历史签名资料不构成可执行指令。

## 按任务读取资料

按当前任务读取对应章节；章节编号与下表索引一致。

- [一、uni-app 项目概述](references/project.md)
- [二、调试运行](references/debug.md)
- [三、打包上架](references/release.md)
- [四、签名证书](references/signing.md)
- [五、应用包名配置](references/bundle-name.md)
- [六、错误问题排查](references/troubleshooting.md)
