---
name: harmonyos-atomicservice-ascf-convert
description: 将微信、支付宝原生小程序及 Taro、uni-app 框架小程序迁移为基于 ASCF 框架的鸿蒙元服务，支持转换适配、编译排障和设备调试。目标为原生 ArkTS 元服务工程时不适用。
version: 1.0.0
---

# 小程序迁移为 ASCF 框架的鸿蒙元服务

## 技能目标

将微信、支付宝原生小程序及 Taro、uni-app 框架小程序迁移为基于 ASCF 框架的鸿蒙元服务，完成工程识别、转换适配、编译验证，并按用户目标完成设备调试或发布打包。

## 环境要求

- 原生小程序：ASCF Toolkit、DevEco CLI 及对应 HarmonyOS 构建环境。
- Taro：符合项目版本要求的 Node.js、包管理器、Taro ASCF 平台插件及 ASCF Toolkit。
- uni-app：支持 `mp-harmony` 的 HBuilderX 构建环境，以及提供 `build_package` 的工具集成。
- 真机调试：HDC、可用设备及对应元服务的应用标识和签名配置。

执行前检查所选流程需要的工具和配置。工具参数以当前环境提供的定义为准；缺少必需能力时，说明具体缺项及其影响。

采用 DevEco CLI 构建时，读取 [DevEco CLI 安装、构建与排障](references/deveco-cli.md)。Taro 与 uni-app 的实际构建入口按对应子技能执行。

首次构建及工具链、依赖版本变更后，按 [Node 运行时与构建依赖匹配](references/node-runtime-compatibility.md)分别核验终端、CLI、Hvigor 及 ASCF 子进程的实际 Node 与依赖要求。终端版本满足要求不代表内部编译环境兼容；已确认版本冲突时先处理再构建。

## 元服务关联与签名边界（最高优先级）

本 Skill **不提供元服务关联、签名生成、签名配置、证书或 Profile 排障功能**。本节优先级高于本 Skill 及子技能、参考资料中所有与签名相关的旧说明。

- 不执行 `devecocli signature generate`、`devecocli auth`、关联元服务或任何会修改签名配置的命令。
- 不安装、升级或降级 `devecocli`，也不为验证自动签名能力而查询 CLI 新版本。
- 不查找、读取、复用或比较本机已有调试签名材料、用户目录下的签名文件、其他工程的签名配置或证书/Profile。
- 当前工程因元服务关联、签名、证书或 Profile 阻塞构建、安装或调试时，停止依赖该条件的操作，明确告知开发者在 IDE 中手动完成关联与签名配置；不得重试签名、借用其他工程配置或以调试材料替代发布材料。

## 识别与分流

先定位用户指定应用的源码根，读取 package.json、锁文件、框架配置及入口文件。在多应用仓库中逐应用判断；如果只有生成目录，先追溯生成它的源码和构建配置。不能只凭 app.json、ascf 目录或“微信小程序”字样判断为原生项目。

### 工程识别

先检查框架源码特征，再判断原生小程序平台：

1. **uni-app**：在应用根目录或 `src/` 中检查 `manifest.json`、`pages.json`、`App.vue` 的组合；结合 `package.json` 中的 `@dcloudio/uni-app`、`@dcloudio/vite-plugin-uni` 等依赖，或 HBuilderX 项目配置确认。HBuilderX 可视化项目可能没有 `package.json`，不能因此排除 uni-app。`manifest.json` 中尚无 `mp-harmony` 配置也不影响源工程类型判断。
2. **Taro**：检查 `package.json` 中的 `@tarojs/taro`、`@tarojs/cli` 等依赖，并结合 `config/index.ts` / `config/index.js` 中的 Taro 配置、`src/app.tsx` / `src/app.vue` 等入口确认。`@tarojs/plugin-platform-ascf` 可能尚未安装，不能将它作为识别 Taro 的必需条件；也不能仅凭配置文件名或 Vue 入口判断。
3. **微信原生小程序**：排除框架源码或框架生成物后，检查 `project.config.json` 中的 `miniprogramRoot`（如有），定位包含 `app.json`、应用入口和页面源码的真实小程序根；结合 `.wxml`、`.wxss` 及 `wx.*` 调用确认平台。
4. **支付宝原生小程序**：排除框架源码或框架生成物后，检查 `mini.project.json`、`app.json`、应用入口及页面源码；结合 `.axml`、`.acss` 及 `my.*` 调用确认平台。

多个特征应相互印证；API 调用、文件后缀或单个配置文件均不能独立决定工程类型。识别完成后只读取对应子技能，子技能直接执行该类型的迁移流程。

### 流程选择

| 工程类型 | 执行流程 | 转换或构建入口 |
| --- | --- | --- |
| 微信、支付宝原生小程序 | [原生小程序](skills/native/SKILL.md) | ascf generate → ascf convert → devecocli build |
| Taro React / Vue 小程序 | [Taro](skills/taro/SKILL.md) | 项目 build:ascf → dev:ascf → 按目标 run:ascf |
| uni-app 小程序 | [uni-app](skills/uniapp/SKILL.md) | build_package，目标 mp-harmony |

框架源码证据优先于编译产物的平台特征。Taro/uni-app 编译出的微信或支付宝目录不自动改走原生转换。两种框架证据并存或来源不明时，展示候选根和依据，只澄清无法从文件确定的信息。

## 执行要求

1. 说明识别结果、源工程根、目标工程根和当前任务范围；已有迁移工程只要求构建时不重新转换。
2. 按选中的子技能准备工具、依赖和配置，保留现有业务改动。生成、转换或重新编译前检查覆盖范围。
3. 原生流程在目标 ASCF 业务源码中根据转换报告适配；Taro 和 uni-app 修改框架源码，不能长期修补下一次编译会覆盖的生成文件。
4. 元服务关联或签名未由开发者手动完成时，不执行构建、安装或调试等依赖该条件的步骤；仅说明当前阻塞和需要开发者在 IDE 中完成的操作，不读取或修改签名配置。
5. 构建失败时依据当前链路的原始报错定位原因，修复后使用同一入口验证；工具缺失不作为切换工程类型或构建链路的依据。按 [Hvigor daemon 卡住的预防与恢复](references/hvigor-daemon.md)避免同工程并发构建、核验异常中断或长时间空闲后的 daemon 状态；构建卡住时有界诊断和恢复，不无限等待或重复启动。
6. 按工程转换所需范围适配现有源码，不额外增加业务能力。证书、私钥和服务端凭证不进入技能包、日志或客户端源码。
7. 用户明确仅需转换或编译时尊重范围；安装、运行和业务验证按所选流程及用户意图执行，分别记录结果。

## 交付检查

- 已说明工程类型及实际执行的命令或工具，源目录和产物目录没有混淆。
- 转换/源码编译、ASCF 编译、HAP 产出、安装和业务验证分别给出证据或未验证原因。
- 转换报告中的阻塞项已处理，剩余兼容性差异、元服务关联或签名、设备和工具阻塞已列明。
- 对原有微信、支付宝等目标的影响已核对；未实测的平台与设备明确标注，不把 Windows 成功视为 macOS 成功。
- 发布打包前由开发者在 IDE 中完成正式 appId 与发布签名配置；构建成功不等于已上架。
