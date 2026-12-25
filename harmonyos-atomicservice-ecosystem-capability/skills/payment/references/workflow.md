# 华为支付接入流程

## 业务分支

先询问未明确的业务路径，区分两个维度：

| 维度 | 分支及约束 |
| --- | --- |
| 业务链路 | 基础支付：预下单 → orderStr → 客户端拉起 → 服务端查单/回调；签约代扣：预签约 → contractStr → 客户端签约；平台类合单：平台统一预下单并按合单契约处理 |
| 收银/跳转方式 | 华为支付、混合支付、外部三方支付；接口 payload 与支付类型匹配，不用“签约代扣”等业务分类代替收银方式 |

## 前置条件

1. 企业实名认证与商户入网就绪：[企业认证](https://developer.huawei.com/consumer/cn/doc/start/edrna-0000001062678489)、[商户入网](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-merc-regist-apply)。
2. 商户号 mercNo 正常，确认对应应用绑定：[商户号](https://developer.huawei.com/consumer/cn/doc/pay-docs/hwzf-shanghuhao-0000001725982508)、[应用绑定](https://developer.huawei.com/consumer/cn/doc/pay-docs/hwzf-appidguanli-0000001757041165)。
3. HarmonyOS开发者中心 已开通支付并完成配置：[支付服务配置](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-config-agc)。
4. 商户公私钥、上传公钥所得 authId、华为支付证书等由服务端保管：[证书准备](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-certificates-config)。元服务调试签名不替代商户证书或订单签名。
5. 确认服务端预下单/预签约接口、HTTP 方法、字段映射、响应中的 orderStr/contractStr 路径；回调为可达 HTTPS 地址，服务端具备验签、幂等与查单能力。
6. 明确沙盒或生产环境，应用、商户、证书、域名、金额和回调使用同一环境。必要云侧或商户服务未就绪时提供缺项指导，暂停真实支付接入。

实物商品与服务支付按 Payment Kit 接入；虚拟商品先明确是否属于 IAP 场景，不套用实物支付接口。[IAP 开发指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/iap-kit-guide)。

## 客户端实现

基础支付接入时，读取对应[原生 ASCF](../examples/native.md)、[Taro](../examples/taro.md)或[uni-app](../examples/uniapp.md)的前端示例，实现请求业务服务端预下单、取得 orderStr 后发起支付。不新增服务端实现，不强制替换用户既有接口契约。

通过当前框架的 request API 请求既有服务端，检查 HTTP 状态、业务状态和返回类型，再将非空字符串 orderStr 传入支付 API。客户端不拼接订单签名串，不持有商户私钥，也不将示例预下单地址或 mock 订单当成真实可支付订单。

按当前元服务接口约定，混合支付 payload 为空字符串，外部三方跳转为 'AP'；具体接口与运行时支持先按场景核实。基础支付不要无依据附加跳转参数。

签约使用支持的 requestContract 和服务端 contractStr；框架没有公开对应方法时确认适配能力，不猜测函数名或任意改用 ArkTS Payment Kit。平台类合单保留服务端字段与订单关系。

## 验证与排障

- 分别确认预下单成功、拉起成功、用户取消、失败恢复、服务端最终支付状态；客户端 success 不能作为发货、发券或交易完成的唯一依据。
- 支付结果由服务端可信回调或查单最终确认，回调验签、防重放与幂等不放在客户端实现。
- 网络失败检查调试环境与业务域名，接口错误检查真实服务端响应；原样保留脱敏错误，不重复发起可能扣款的操作。
- 真机验证需明确测试订单、金额与环境，只有用户已授权实际交易才提交真实支付。发布签名由用户手动配置，不用调试证书冒充。

API 依据：[Payment Kit 开发指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-introduction)、[支付业务规则](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-common-pay-introduction)。路径不确定时从官方文档检索当前对应接口，不根据示例补造字段。
