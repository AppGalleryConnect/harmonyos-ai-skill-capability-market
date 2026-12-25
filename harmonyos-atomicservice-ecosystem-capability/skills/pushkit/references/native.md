# 原生 ASCF 消息推送

## 源码与 API

在 ascf/ascf_src 的实际业务入口接入；has.login 返回的真实 openID 由现有账号状态传入。hxml 事件使用 bindtap，Page 方法负责订阅，不使用浏览器 onclick。服务动态按钮使用 open-type="liveActivity"、activity-type 填 subSceneId，bindcreateliveactivity 成功事件读取 evt.detail.code，失败事件按 binderror 处理；不把原生 ArkTS 枚举复制到 hxml。

主要端侧入口为 has.requestSubscribeMessage / has.getPushToken。先按[推送工作流](workflow.md)选择服务通知或服务动态，复用[登录能力](../../login/SKILL.md)取得 openID，隐私缺口按[隐私能力](../../privacy/SKILL.md)处理。

## 服务通知

从已获批模板中选本次 1～3 个不同 ID，在明确业务入口请求订阅。成功回调逐模板读取 accept/reject/ban/filter，缺失状态按未知处理；拒绝不循环申请，不在每次 App.onShow 或页面进入时自动请求。

服务通知请求成功不保证每个模板同意，也不保证消息已发送或收到。客户端不携带服务账号密钥调用云侧发送接口。

## 服务动态与 Token

按[服务动态约束](service-dynamics.md)确认场景及 code 获取方式；初始化和更新使用同一服务进程 code，不能以订阅接口替代。仅后端契约确需 Token 时获取 pushToken，并与账号标识、模板授权分开存储和使用。

## 验证

按[构建与验证](../../../references/environment.md)运行本场景的构建入口，核对当前真机、应用和账号；再按[发送侧要求](delivery.md)进行已获授权的发送联调，分别报告端侧授权、发送受理、收到与状态更新结果。

## 代码示例

按[本场景订阅与 Token 示例](../examples/native.md)合入实际业务入口；服务动态按[code 示例](../examples/service-dynamics.md)核对来源与事件适配。
