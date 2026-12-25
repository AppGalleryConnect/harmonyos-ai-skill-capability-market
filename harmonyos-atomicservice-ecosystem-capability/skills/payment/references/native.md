# 原生 ASCF 支付

## 接入位置与方法

在真实 ASCF 页面源码中接入，hxml 使用 bindtap 绑定 Page 的支付方法。按[支付工作流](workflow.md)明确业务链路和收银方式后再编码。

| 动作 | 元服务 API / 约束 |
| --- | --- |
| 请求用户预下单接口 | has.request，确认 HTTP 与业务状态，提取服务端真实 orderStr |
| 拉起支付或支付跳转 | has.requestPayment({ orderStr, success, fail, complete })；payload 仅按支付类型和当前接口定义设置 |
| 签约 | has.requestContract，contractStr 来自服务端预签约；核对当前接口定义 |
| 通用收银与三方能力 | cashierPicker / createThirdPayClient 仅在业务明确要求且当前 ASCF 支持时按对应官方契约使用，不与 requestPayment 参数混写 |

## 实现与验证

复用已有订单与防重复提交状态；客户端不直接调用华为商户预下单签名接口，不持有商户私钥。用户取消或失败后恢复页面，是否允许重试由服务端订单状态决定，不新建无限订单。

调用成功与最终交易状态分开。接入后先验证获取 orderStr 与拉起路径，实际付款需已获用户授权；服务端回调验签与查单结果作为最终业务依据。

从 ASCF 工程根构建，需要真机时先核对元服务签名及设备。发布签名由用户手动配置，商户签名另由服务端维护。

官方依据：[Payment Kit 开发指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/payment-introduction)。

## 代码示例

读取[本场景预下单与发起支付示例](../examples/native.md)，按用户已有业务接口的请求字段与响应路径合入当前工程。
