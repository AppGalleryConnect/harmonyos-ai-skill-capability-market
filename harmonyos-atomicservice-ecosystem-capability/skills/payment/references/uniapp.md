# uni-app 元服务支付

## 平台适配

该场景是 MP-HARMONY 元服务。客户端网络与支付入口使用 uni.request、uni.requestPayment，不套用 APP-HARMONY 的原生 Kit 调用或直接复制 has 对象。

## 接入步骤

1. 在既有订单/付款页面中保留业务与布局，按[支付工作流](workflow.md)确认商户、环境、真实预下单接口及字段映射。
2. 仅在 MP-HARMONY 条件编译分支调用 uni.request 获取服务端 orderStr；按 uni-app 当前 mp-harmony 支持的支付参数调用 uni.requestPayment。不要从其他小程序平台机械复制 provider、timeStamp 等参数。
3. 特殊收银、三方支付或签约需求先核对当前 uni-app 平台适配支持，不能把原生 has 扩展方法简单更名就宣称 uni 已支持；支持不足时明确缺口。
4. 处理成功、取消、失败与恢复，保留既有防重复提交；最终支付状态由服务端回调验签或查单确认。
5. 商户私钥、订单签名和真实凭证交换在服务端。示例 URL、金额或测试订单须明确用途，不能无授权触发真实交易。

## 验证

通过 build_package 的 mp-harmony 目标构建，在已确认设备上验证；调试与发布签名从 manifest.json 核对。签名问题按[公共签名流程](../../../references/signing.md)处理，发布签名需用户手动配置。

其他平台构建仍沿用原分支，不在 dist、unpackage 或 .mp-harmony 生成目录修复支付业务。

## 代码示例

读取[本场景预下单与发起支付示例](../examples/uniapp.md)，按用户已有业务接口的请求字段与响应路径合入当前工程。
