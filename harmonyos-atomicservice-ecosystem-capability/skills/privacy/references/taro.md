# Taro 元服务隐私接入


## 接入步骤与必读资料

1. 按[云侧配置引导](cloud-setup.md)说明控制台操作，收集真实协议链接、权限集合与用途，按规则验证；必要资料不完整时先给出具体补齐方法。
2. 按[工程权限声明](permission-declarations.md)将云侧相关权限映射到本场景的维护配置，只做增量合并；权限不一致不得视为已完成。
3. 按下文在当前框架的真实入口接入状态查询与监听，保留既有生命周期和业务初始化；不修改生成物。
4. 按[Debug 与发布](debug-release.md)选择地址与 metadata 规则，区分真实云侧配置与本地模拟。
5. 按[验收要求](workflow.md)重新构建并验证授权前后状态，报告实际结果与阻塞。

## 配置落点

按[隐私工作流](workflow.md)完成云侧核查，权限与 Debug metadata 修改在已确认 ASCF 壳工程的 entry/src/main/module.json5，通常为 ascf-project 下；保留已有 metadata、abilities 和其他模块配置。

## Taro 源码实现

1. 在现有 src/app.ts、src/app.tsx 或实际 Vue 应用入口合入隐私状态处理，不新增第二套应用入口。
2. 仅在 process.env.TARO_ENV === 'ascf' 分支调用 Taro.getPrivacySetting、Taro.onPrivacyStateChanged；先核对当前 ASCF 平台插件的类型和运行时能力，不直接使用 has 或猜测不存在的方法。
3. 监听仅注册一次；回调按 ASCF JSON 字符串解析并检查 resultType。查询在 success 中读取 needAuthorization；失败或未知状态不能放行。
4. React/Vue 生命周期内同步状态，使用幂等标记避免重复初始化业务，防止异步查询覆盖后到的授权事件。没有已核实的卸载监听 API 时不要编造。
5. 仅 Debug 调试需要时预置 appgallery_privacy_hosted、实际隐私声明 HTTPS 地址和可选用户协议。该场景使用真实链接，缺失时询问并说明配置步骤，不以占位 URL 放行。

## 验证

从 Taro 源根重新执行 build:ascf、dev:ascf，按需要 run:ascf。核对生成源码仅用于确认转译结果，不手改生成文件；验证不同授权状态与生命周期，正式发布前移除调试预置字段。

## 源码示例

按[本场景入口示例](../examples/taro.md)合入已有应用，在完成云侧门禁和权限一致性检查后验证查询、监听及真实业务衔接。
