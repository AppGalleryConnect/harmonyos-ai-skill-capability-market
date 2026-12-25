# 源码工程与配置

## 工程识别

先定位实际应用目录。框架源码特征优先于生成目录中的 app.json 或 has 调用；只有 ASCF 产物时，追溯其生成来源。多个应用或来源不明确时向用户确认目标。

| 场景 | 识别依据 | 权威修改位置 | 鸿蒙配置 |
| --- | --- | --- | --- |
| 原生 ASCF 元服务 | AppScope/app.json5、build-profile.json5、ascf/ascf_src；不存在维护它的框架源码 | ascf/ascf_src 中 App/Page、hxml、页面脚本 | 实际 entry 模块的 module.json5、根 build-profile.json5 |
| Taro 转换后的元服务 | package.json 中 @tarojs/taro、@tarojs/cli 等依赖，结合 Taro 配置与 src/app.tsx 或 src/app.vue | Taro 源码与配置，API 使用 Taro，鸿蒙分支 TARO_ENV === 'ascf' | 已确认 ASCF 壳工程，通常为 Taro 根下 ascf-project；核对 outputRoot 与项目脚本 |
| uni-app 转换后的元服务 | 根目录或 src 下 manifest.json、pages.json、App.vue，结合 @dcloudio 依赖或 HBuilderX 工程结构 | App.vue 与业务页面源码，API 使用 uni，鸿蒙分支 MP-HARMONY | manifest.json 的 mp-harmony；工程根 harmony-mp-configs/entry/src/main/module.json5 |

Taro 与 uni-app 都可能使用 Vue，不能仅凭 App.vue 判断。HBuilderX 可视化项目可能没有 package.json。框架工程的 dist、unpackage、ascf_src 或 rawfile 均不能作为长期修改业务的入口。

## 配置检查

云侧身份从 [HarmonyOS开发者中心](https://developer.huawei.com/consumer/cn/hdc-console#/home/)的“应用管理”进入当前元服务核对；涉及项目级能力时，按对应能力资料切换至所属项目：Push Kit 在应用名称栏切换项目，服务动态按其独立流程进入“开发与服务”的项目列表。元服务 appId、项目 ID 和团队身份分别核验，不因平台入口迁移而更改客户端 API 字段、JWT 的 project_id 或既有业务标识。

- 确认包名、真实元服务 appId、当前 product 与云侧目标应用对应，按[签名检查](signing.md)核验本次构建的签名配置。
- 原生 ASCF / Taro 核验实际 entry 模块的 metadata 与 requestPermissions，并检查当前 product 引用的 signingConfigs。
- uni-app 在 manifest.json 中核对身份与签名配置；harmony-mp-configs 只增量调整，保留已有 metadata、abilities、依赖和宿主维护字段。
- 账号指纹和隐私调试链接按具体场景要求处理，不把一个框架的配置缺省规则机械套到另一个框架。
