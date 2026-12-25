# uni-app 元服务账号登录

## 平台范围

目标为 MP-HARMONY 元服务，采用 uni.login()，不传 provider。provider: 'huawei' 属于 APP-HARMONY 场景，不能混入元服务调用。

## 接入步骤

1. 读取当前页面及已有账号 UI，在原有“我的”或业务关联入口改造，保留位置、样式和组件层次，不另建一套简化账号区域。
2. 核对 manifest.json 的 mp-harmony 身份与签名。该场景不要求配置 Client ID，也不默认要求用户手工配置指纹；出现 11000101 / Fingerprint verification error 时再按真实证书和账号配置排查。
3. 鸿蒙专属逻辑使用 MP-HARMONY 条件编译，调用 uni.login({ success, fail, complete })，在成功回调读取实际 openID/unionID/code，不把 has.login 原样放进 Vue 源码。
4. 隐私已同意后静默调用或在合规关联入口触发，复用原有状态与重试；按[登录工作流](workflow.md)处理失败和凭证边界。
5. 用户要求后端且已提供契约时用 uni.request 衔接原始 code。后端未就绪时说明只完成真实客户端调用，不静默 mock 用户信息。

## 验证

通过 build_package 的 mp-harmony 目标调试，检查条件编译覆盖、已有其他平台逻辑和账号页面状态。签名衔接按[元服务签名](../../../references/signing.md)处理，不能把中间工程签名成功等同于 manifest 已配置。

参考：[uni-app 鸿蒙元服务登录](https://uniapp.dcloud.net.cn/tutorial/mp-harmony/login.html)。

## 代码示例

读取[本场景华为账号登录示例](../examples/uniapp.md)，将客户端登录回调合入现有账号入口。
