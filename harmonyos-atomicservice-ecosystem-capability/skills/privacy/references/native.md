# 原生 ASCF 隐私接入


## 接入步骤与必读资料

1. 按[云侧配置引导](cloud-setup.md)说明控制台操作，收集真实协议链接、权限集合与用途，按规则验证；必要资料不完整时先给出具体补齐方法。
2. 按[工程权限声明](permission-declarations.md)将云侧相关权限映射到本场景的维护配置，只做增量合并；权限不一致不得视为已完成。
3. 按下文在当前框架的真实入口接入状态查询与监听，保留既有生命周期和业务初始化；不修改生成物。
4. 按[Debug 与发布](debug-release.md)选择地址与 metadata 规则，区分真实云侧配置与本地模拟。
5. 按[验收要求](workflow.md)重新构建并验证授权前后状态，报告实际结果与阻塞。

## 配置与入口

按[隐私工作流](workflow.md)核对 HarmonyOS开发者中心 托管、实际协议地址及敏感权限集合，在真实 entry/src/main/module.json5 中增量维护 requestPermissions。reason 引用实际存在的字符串资源，usedScene 的 Ability 与业务一致，不默认增加定位权限。

在 ascf/ascf_src/app.js 现有 App 中接入，不重复注册 App 或自建协议弹窗：

- 在初始化中只注册一次 has.onPrivacyStateChanged。
- 回调字符串先 JSON.parse，resultType === 1 时更新同意状态；解析失败走错误处理，不能当作已授权。
- 在适当前台入口通过 has.getPrivacySetting 的 success 读取 needAuthorization，false 才可放行；查询失败不放行业务。
- 使用状态/版本标记避免较早查询覆盖较新授权事件，业务初始化做幂等处理；拒绝或撤回时停止需要个人信息或敏感权限的业务。

## 本地 Debug 预置

未上架且确需模拟托管时，在 entry 模块的 module.metadata 中增量加入 appgallery_privacy_hosted='1'、appgallery_privacy_link_privacy_statement 为真实 HTTPS 协议地址；用户协议按需要加入 appgallery_privacy_link_user_agreement。

此分支要求真实有效地址，无地址时说明取得协议的步骤，不用 example.com 充当原生调试的真实隐私声明。发布前移除 Debug 预置，使用实际云侧配置。

## 验收

按工作流验证首次进入、同意、拒绝、撤回、切前台与异常回调，并检查权限清单及业务是否抢跑。从 ASCF 根构建安装，不能把模板代码写入 rawfile。

## 源码示例

按[本场景入口示例](../examples/native.md)合入已有应用，在完成云侧门禁和权限一致性检查后验证查询、监听及真实业务衔接。
