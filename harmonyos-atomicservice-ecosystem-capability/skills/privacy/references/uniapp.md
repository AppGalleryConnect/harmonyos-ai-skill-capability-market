# uni-app 元服务隐私接入


## 接入步骤与必读资料

1. 按[云侧配置引导](cloud-setup.md)说明控制台操作，收集真实协议链接、权限集合与用途，按规则验证；正式接入所需资料不完整时先给出补齐方法；仅本地 Debug 可按调试例外先验证，不因缺真实链接暂停全部工作。
2. 按[工程权限声明](permission-declarations.md)将云侧相关权限映射到本场景的维护配置，只做增量合并；权限不一致不得视为已完成。
3. 按下文在当前框架的真实入口接入状态查询与监听，保留既有生命周期和业务初始化；不修改生成物。
4. 按[Debug 与发布](debug-release.md)选择地址与 metadata 规则，区分真实云侧配置与本地模拟。
5. 按[验收要求](workflow.md)重新构建并验证授权前后状态，报告实际结果与阻塞。

## 配置落点

按[隐私工作流](workflow.md)核对 HarmonyOS开发者中心 配置与真实敏感权限，在工程根 harmony-mp-configs/entry/src/main/module.json5 中增量维护 requestPermissions 和 metadata，保留已有 metadata、模块身份、abilities 与既有依赖。

没有敏感权限申请时，不因隐私接入额外增加定位、相机等权限。只有网络业务时，不额外要求填写不存在的设备权限调用协议。

## 源码实现

在实际 App.vue 或 src/App.vue 的生命周期中复用现有逻辑。所有鸿蒙专属隐私调用使用 MP-HARMONY 条件编译：uni.getPrivacySetting 查询 needAuthorization，uni.onPrivacyStateChanged 回调先 JSON.parse 再读取 resultType。

一次注册监听、前台复查并更新状态；失败时不放行业务，隐私同意后才进入需要个人信息或敏感权限的业务，不增加重复弹窗。不能去修改生成的 .mp-harmony/app.js，也不在 Vue 源码调用 has。

## 本地 Debug 与发布

未上架的 Debug 工程可在 module.metadata 预置：

| name | value |
| --- | --- |
| appgallery_privacy_hosted | 字符串 1 |
| appgallery_privacy_link_privacy_statement | 真实 HTTPS 隐私声明地址 |
| appgallery_privacy_link_user_agreement | 按需使用的 HTTPS 用户协议地址 |

缺少真实链接时可用 https://www.example.com/ 临时验证本机弹框链路，但须明确这是占位内容，不代表有效协议或真实云侧托管已完成，不反复索取链接来阻止该 Debug 验证。正式发布前移除预置字段，并使用真实协议完成 HarmonyOS开发者中心 核验。

## 验证

通过 build_package 的 mp-harmony 目标构建，分别验证同意、拒绝、撤回和切前台。核对 MP-HARMONY 条件编译没有影响原有其他平台，权限声明与实际业务保持一致。

## 源码示例

按[本场景入口示例](../examples/uniapp.md)合入已有应用，在完成云侧门禁和权限一致性检查后验证查询、监听及真实业务衔接。
