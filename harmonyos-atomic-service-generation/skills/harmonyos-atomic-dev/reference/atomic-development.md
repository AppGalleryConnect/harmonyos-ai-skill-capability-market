# 原生 ArkTS 元服务开发

开发前阅读 [ArkTS 语言指南](arkts.md) 和 [代码检查清单](review.md)。按需从 [开发资料索引](../index.md) 查阅 ArkUI 组件、系统 Kit API、示例和排错经验。示例用于理解 API 和调用方式，实际以工程 SDK、权限、API 版本及元服务可用性为准。

## 新建

1. 检查目标根目录的 `AppScope/app.json5`、`build-profile.json5`、`hvigorfile.ts` 和模块配置。原生元服务使用 `app.bundleType: "atomicService"`，入口模块保持 `module.installationFree: true`。已有元服务壳直接复用。普通应用和含 `ascf/` 的转换工程沿用各自工作流。
2. 无现成工程时，从 [元服务模板](../assets/atomic-service-starter/) 复制工程文件，保留目录结构。优先使用空目录，目标已包含本次设计产物时先确认模板与现有文件无冲突。已有工程按任务目标复用或在独立目录创建新工程。模板默认使用 API 21 和本地示例包名。按项目 SDK 核对 `build-profile.json5`、`hvigor/hvigor-config.json5`、`oh-package.json5` 的版本配套。有实际元服务包名时以用户提供的配置为准。
3. 根据功能组织模块和页面。多页面或多 Tab 的工程可按业务聚合 `pages/`、`components/`、`models/`、`viewmodels/`，只将跨模块代码放入 `common/`。SDK 支持时，新页面使用 `@ComponentV2`、`@Local`，共享可观察状态用 `@ObservedV2`、`@Trace`。
4. 接通入口页面、返回和路由。核对 `EntryAbility` 加载的初始路径、`module.json5` 引用的页面配置及资源引用。多 Tab 使用与原型对应的 `Tabs` 和 `TabContent`，有分层跳转时按工程约定使用 `Navigation`。对明确延后的功能给出可见反馈，并在交付中标记。

## 增量和修复

1. 先读现有工程目录、导航、状态管理及设计资料。增量需求明确新增页面、状态和接入点。修复任务先基于症状、复现步骤和相关日志定位根因。
2. 沿用现有模块和依赖边界。检查旧组件和新增 V2 组件之间的状态传递方式。修复涉及的导入、资源、路由和权限变更。
3. 对照改动范围核对交互、空态、错误态和旧行为。检查静态类型、V2 状态更新、页面注册及套件支持情况，然后执行 [DevEco CLI 编译与打包](deveco-cli-build.md)。
