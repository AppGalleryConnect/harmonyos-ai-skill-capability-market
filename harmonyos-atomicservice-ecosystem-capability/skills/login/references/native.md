# 原生 ASCF 账号登录

## 源码与配置

在真实 ascf/ascf_src 的 App/Page 入口合入 has.login，复用隐私同意后的业务初始化，不重复注册 App 或 Page。

不要求配置 Client ID，也不向 module.json5 新增 client_id。核对当前元服务身份及有效签名，签名指纹问题按实际构建证书和云侧配置排查。

## 调用与结果

调用形态为 has.login({ success, fail, complete })。在 success 中检查当前运行时实际返回的 code、openID、unionID、idToken；业务使用哪个字段就校验哪个字段，缺失时进入可恢复错误路径。complete 仅用于收尾，不能用来认定登录成功。

原生页面若提供“关联”按钮，在 hxml 通过 bindtap 绑定 Page 方法，不套用浏览器 onclick。隐私同意后可按现有生命周期静默登录，不为静默登录额外搭建注册页。

需要后端联调且用户已明确授权时，使用 has.request 按现有 HTTPS 契约提交 code 原值；不用 has.fetch、浏览器 fetch 或其他端的网络对象。未要求后端时保持客户端范围。

## 验证

按[登录工作流](workflow.md)核对前置和结果，再从 ASCF 工程根构建。出现 11000101 时对照实际证书指纹、云侧目标应用与当前签名，不盲目生成新的应用标识。签名问题按[元服务签名](../../../references/signing.md)处理。

官方依据：[签名与指纹](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/account-sign-fingerprints)。接口参数以当前 ASCF 账号说明为准，不擅自添加 silent、scope 等未确认字段。

## 代码示例

读取[本场景华为账号登录示例](../examples/native.md)，将客户端登录回调合入现有账号入口。
