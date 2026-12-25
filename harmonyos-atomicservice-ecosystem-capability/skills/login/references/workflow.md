# 华为账号登录接入流程

## 范围与默认行为

默认接入客户端静默登录，取得当前环境实际返回的 code、openID、unionID 等字段。保留现有账号页面、布局和关联状态；面向用户的文案采用“关联”“退出关联”，不实现退出系统华为账号。

code、openID、unionID、idToken 各有含义，不互相替代。code 原样处理，不截断、哈希或编解码后冒充新凭证；登录 code 与手机号授权 code 不混用。完整凭证和账号标识不写入常规日志。

## 前置核查

1. 确认真实元服务身份、当前 product 与签名，隐私协议已获同意。已有完整隐私链路时复用，缺口按[隐私接入](../../privacy/SKILL.md)补齐。
2. 原生 ASCF、Taro、uni-app 三种场景均不将配置 Client ID 作为登录前置条件，不新增 client_id 配置，不因缺少该字段阻塞登录。
3. 原生/Taro 按实际账号服务要求核对当前签名证书及指纹；uni-app 不默认要求手工配置指纹。出现 11000101 或 Fingerprint verification error 时，再核对实际构建证书、云侧登记指纹及调试/发布环境是否一致。
4. 多应用时确认当前工程、云侧目标应用与签名对应，缺少实际必需信息再询问用户，不臆造应用标识。

签名与指纹排障参考[配置签名和指纹](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/account-sign-fingerprints)；不把指纹排查扩展为 Client ID 配置要求。

## 源码开发

按实际框架读取[原生 ASCF](../examples/native.md)、[Taro](../examples/taro.md)或[uni-app](../examples/uniapp.md)代码示例，保留现有隐私确认与账号入口，使用对应框架 API。

- 优先复用现有 App/Page 或框架生命周期的隐私同意后入口；避免多处重复发起登录或重复显示账号状态。
- 成功回调按当前 API 的字段定义读取真实结果。需要字段未返回时报告状态，不能填充假昵称、假 openID 或伪造已关联状态。
- 失败时记录脱敏错误和阶段，反馈可恢复状态，保留原有重试入口；无网络、设备未登录华为账号、证书不一致分别排查。
- 用户未要求后端联调时不新增上传 code 的 HTTP 请求或服务端工程。用户明确要求时先确认已有接口 URL、请求与响应契约，再接入对应场景的网络 API。
- 明确要求 mock 时标注所有占位 URL 和字段，收尾列出替换位置；mock 响应不作为真实换票或鉴权成功证据。

## API 与验收

原生 has.login 接受 success、fail、complete 回调。结果可能包含 code、idToken、openID、unionID；只使用实际返回且经当前框架支持的字段，不猜测额外参数或凭证转换。

先验证源码编译和安装，再验证隐私同意后的登录、失败恢复和既有界面状态。后端未接入时明确仅完成客户端调用；回调得到 code 不等于服务端用户态已建立。
