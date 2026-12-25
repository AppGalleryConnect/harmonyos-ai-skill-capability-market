---
name: taro
description: 将 Taro React 或 Vue 小程序源码编译为基于 ASCF 框架的鸿蒙元服务工程，处理项目脚本、编译验证与构建排障。禁止对 Taro 源码使用 ascf convert。 本技能不适用于原生 ArkTS 元服务工程。
---

# Taro 转 ASCF 元服务

本流程的目标是基于 ASCF 框架的鸿蒙元服务工程，不适用于原生 ArkTS 元服务工程。

## 技能目标

本技能用于 **Taro 专属链路**：由 Taro 将源码编译至 ASCF 壳工程的 `ascf/ascf_src`，再由 ASCF 构建元服务安装包。不得对 Taro 源码工程执行 `ascf convert -i`。

## 资料路由

- 修改 Taro 或 ASCF 构建配置前，阅读[转换工作流](references/conversion-workflow.md)。
- 首次构建、工具链或依赖变更，以及出现 `ERR_REQUIRE_ESM` 时，阅读 [Node 运行时与构建依赖匹配](../../references/node-runtime-compatibility.md)，分别检查 Taro 脚本与内部 Hvigor/ASCF 编译环境。
- 元服务签名缺失或报错时，提示开发者在 IDE 中手动完成签名配置后再继续。
- 出现构建、转换或设备错误时，阅读[排障规范](references/troubleshooting.md)。

## 执行规则

1. 从工程与 lockfile 识别实际包管理器和 Taro 版本；保持当前项目的 Taro 版本线，禁止单独升级任意 `@tarojs/*` 包。
2. ASCF 壳工程固定为 `<Taro工程根>/ascf-project`，目录名必须为 `ascf-project`，直接父目录必须为已确认的 Taro 源工程根。本版本不允许用户指定其他位置或目录名。生成或复用后按转换工作流第 2.3 节核验实际路径与唯一目标相等、产物结构及输出和脚本一致性，失败时禁止继续。完整路径不得含中文。
3. 只要下一次 Taro 构建会覆盖 `ascf/ascf_src`，就应修改 Taro 源码或配置，而不是手改生成目录。
4. `build:ascf`、`dev:ascf` 本地编译不要求真实元服务 ID，生成壳工程可用占位 appId；仅在执行 `run:ascf` 真机安装前确认开发者已手动完成真实元服务关联与签名配置。不得读取签名配置或材料，不得复用本会话早前读取的签名状态，也不得执行签名命令；前置条件缺失时报告具体阻塞并停止安装。
5. 同时验证 Taro → ASCF 编译与 ASCF 构建。通过 Taro 工程根的项目脚本执行；构建安装用 `npm run run:ascf`，pnpm 工程用 `pnpm run run:ascf`。不得直接执行 `ascf build assembleHap` 或调用 `ascf_build` 代替项目脚本；进度说明也必须使用实际脚本命令。

Taro 转换验证默认包含真机安装验证：build:ascf、dev:ascf 成功后，Agent 应执行 `hdc list targets`；目标真机明确且 appId、签名就绪时，自动在 Taro 根运行 `npm run run:ascf`（pnpm 工程使用对应命令），不把装机命令交给用户自行执行。用户明确仅需代码/编译或禁止装机时除外。run:ascf 退出成功且输出确认安装成功后，立即报告“真机验证：已成功安装到真机，请在手机上运行并确认调试效果”，结束本次转换安装流程；不继续启动应用、抓日志或等待业务操作。设备、签名或安装阻塞单独报告；不能只凭编译成功宣布安装完成，也不能把安装完成表述为业务验证成功。

## 扩展约定

新增材料应写入其职责对应的资料文件：

- 可复用命令与产物目录约定 → 转换工作流；
- 问题现象、证据、原因与修复动作 → 排障规范。

不得向本技能包写入厂商 API 快照、密钥、真实业务数据、证书或大段复制的官方手册。应链接权威文档，仅保留对本工作流有决策价值的指导内容。
