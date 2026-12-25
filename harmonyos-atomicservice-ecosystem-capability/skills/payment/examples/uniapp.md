# uni-app 客户端支付示例

## 适用场景与位置

用于 MP-HARMONY 元服务。在现有 Vue 页面 methods 中合入以下方法，shoppingCartList 为页面已有购物车数据；鸿蒙专属方法或调用使用 MP-HARMONY 条件编译，其他目标保持原支付实现。不要修改 dist、unpackage 或 .mp-harmony 生成物。

预下单由 uni.request 请求用户业务服务端，响应按当前示例的 data.orderStr 读取，再调用 uni.requestPayment；不要求业务后台采用额外的 SUCCESS/data/orderStr 嵌套协议。实际字段和响应路径以用户接口为准。

## 预下单最小示例

以下为 methods 的方法片段。所有商户参数、URL、金额和回调地址按 todo 注释替换；日志接入时使用项目已有的脱敏能力，不输出完整服务端响应。

```javascript
// #ifdef MP-HARMONY
/**
 * 调用商户服务端预下单接口，获取 orderStr
 * 使用 uni.request 发起 HTTPS 请求（ASCF 元服务专用网络 API）
 */
requestPreOrder() {
  const mercOrderNo = 'ORD' + Date.now() + Math.random().toString(36).substr(2, 9)
  // todo: 以下为示例购物车字段，请按实际页面数据与接口字段生成 tradeSummary
  const tradeSummary = this.shoppingCartList.map(item => item.name).join(', ')

  const orderData = {
    env: "prod", // todo: 按商户/华为侧约定填写实际环境值（如 prod、sandbox 等）
    mercNo: "<MOCK_MERC_NO>", // todo: 替换为真实商户号（勿提交到公开仓库）
    authId: "<MOCK_AUTH_ID>", // todo: 替换为真实授权/应用标识（勿提交到公开仓库）
    mercOrderNo: mercOrderNo,
    tradeSummary: tradeSummary,
    totalAmount: '1', // todo: 替换为实际订单金额（字符串格式与接口约定一致）
    callbackUrl: 'https://example.com/mock/merchant/callback' // todo: 替换为自有服务端支付结果回调 HTTPS 地址（勿使用 example.com）
  }

  uni.request({
    url: 'https://example.com/mock/merchant/api/payment/prepay', // todo: 替换为自有商户服务端「预下单」HTTPS 地址（勿使用 example.com）
    method: 'POST',
    header: { 'Content-Type': 'application/json' },
    data: orderData,
    success: (res) => {
      const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      if (data && data.orderStr) {
        this.doPayment(data.orderStr)
      } else {
        console.error('预下单失败，服务端返回异常：', JSON.stringify(data))
        uni.showToast({ title: '预下单失败，服务端返回异常', icon: 'none' })
      }
    },
    fail: (err) => {
      console.error('预下单请求失败：', JSON.stringify(err))
      uni.showToast({ title: '预下单请求网络异常，请重试', icon: 'none' })
    }
  })
},
// #endif
```

## 发起支付方法

将 doPayment 与 requestPreOrder 合入同一个页面的 methods；方法间按对象语法补充逗号。

```javascript
// #ifdef MP-HARMONY
/** 使用预下单返回的原始 orderStr 发起元服务支付。 */
doPayment(orderStr) {
  uni.requestPayment({
    orderStr,
    success: () => {
      uni.showToast({ title: '请确认订单支付状态', icon: 'none' });
    },
    fail: () => {
      uni.showToast({ title: '支付未完成，请核对订单状态', icon: 'none' });
    }
  });
}
// #endif
```

## 页面按钮

复用既有付款按钮与布局，在点击时调用 requestPreOrder；MP-HARMONY 下使用对应分支，不传 APP-HARMONY 的 provider，也不混入微信原生支付参数。

```html
<!-- #ifdef MP-HARMONY -->
<button @tap="requestPreOrder">发起支付</button>
<!-- #endif -->
```

## 验证与边界

- 示例只展示前端 JS 的预下单请求与拉起支付；商户私钥、华为侧签名和最终交易确认不放在客户端。
- orderStr 按接口返回原样传递。示例请求参数不是客户端可决定最终金额的依据，真实金额和订单归属仍由业务后台校验。
- 当前示例未内置通用支付控制器，重复点击保护、页面销毁处理、JSON 解析失败与 HTTP/业务状态检查合入现有工程逻辑，不引入新的固定后台契约。
- 真机网络请求核对 HTTPS 域名、INTERNET 权限与设备开发调试设置；按[构建与验证](../../../references/environment.md)通过 build_package 的 mp-harmony 目标验证。
- 支付调用 success 不是后台确认订单完成的唯一依据，失败、取消和网络异常也需要核对实际订单状态，不自动重复下单。
