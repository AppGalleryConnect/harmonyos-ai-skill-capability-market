# Taro 客户端支付示例

## 使用位置

在 Taro 源工程中接入，保留现有 React/Vue 页面和业务入口。代码使用 Taro.request 向用户业务服务端请求预下单，再把返回的 orderStr 传给 Taro.requestPayment；不实现业务后台。

使用项目已有的 `import Taro from '@tarojs/taro'`，在 `process.env.TARO_ENV === 'ascf'` 分支的真实付款入口调用下面的 handlePayment；不是在模块加载或页面进入时自动付款。示例中的 URL、商户参数、金额与回调地址均为占位，须按真实接口约定替换，不能作为可直接支付的订单。

## 预下单与发起支付

以下代码位于 Taro 源工程。它先请求商户服务端预下单接口，再将服务端返回的 `orderStr` 用于 `Taro.requestPayment`。`PREPAY_URL`、`PAYMENT_CALLBACK_URL`、商户号和授权标识均为占位信息，必须按真实契约替换，且不得提交敏感值到公开仓库。

```ts
const PREPAY_URL = 'https://your-domain.example.com/api/payment/prepay'
const PAYMENT_CALLBACK_URL = 'https://your-domain.example.com/api/payment/callback'

type PrepayResponse = {
  orderStr?: string
}

const handlePayment = async () => {
  // todo: 按实际订单与接口字段生成。
  const mercOrderNo = `ORD${Date.now()}${Math.random().toString(36).slice(2, 11)}`
  const tradeSummary = 'ASCF Taro 支付测试'

  try {
    const response = await Taro.request<PrepayResponse>({
      // todo: 替换为商户服务端真实的预下单 HTTPS 地址。
      url: PREPAY_URL,
      method: 'POST',
      header: {
        'Content-Type': 'application/json'
      },
      data: {
        // todo: 按商户/华为侧约定填写实际环境值。
        env: 'prod',
        // todo: 替换为真实商户号，勿提交到公开仓库。
        mercNo: '<MOCK_MERC_NO>',
        // todo: 替换为真实授权/应用标识，勿提交到公开仓库。
        authId: '<MOCK_AUTH_ID>',
        mercOrderNo,
        tradeSummary,
        // todo: 替换为实际订单金额，格式以服务端约定为准。
        totalAmount: '1',
        // todo: 替换为自有服务端支付结果回调 HTTPS 地址。
        callbackUrl: PAYMENT_CALLBACK_URL
      }
    })

    const result = typeof response.data === 'string'
      ? JSON.parse(response.data) as PrepayResponse
      : response.data
    const orderStr = result?.orderStr

    if (!orderStr) {
      console.error('预下单失败：服务端未返回 orderStr', result)
      return
    }

    if (process.env.TARO_ENV === 'ascf') {
      Taro.requestPayment({
        orderStr,
        success(res) {
          console.info(`Taro.requestPayment success, res = ${JSON.stringify(res)}`)
        },
        fail(err) {
          console.error(`Taro.requestPayment fail, err = ${JSON.stringify(err)}`)
        },
        complete(res) {
          console.info(`Taro.requestPayment complete, res = ${JSON.stringify(res)}`)
        }
      })
      return
    }

    console.warn(`当前平台未配置支付参数：${process.env.TARO_ENV}`)
  } catch (err) {
    console.error('预下单请求失败', err)
  }
}
```

配套的 `types/ascf-payment.d.ts`：

```ts
import Taro = require('@tarojs/taro')

declare module '@tarojs/taro' {
  namespace requestPayment {
    interface AscfOption {
      orderStr: string
      payload?: string
      success?: (res: TaroGeneral.CallbackResult) => void
      fail?: (res: TaroGeneral.CallbackResult) => void
      complete?: (res: TaroGeneral.CallbackResult) => void
    }
  }

  interface TaroStatic {
    requestPayment(
      option: requestPayment.AscfOption
    ): Promise<TaroGeneral.CallbackResult>
  }
}
```

## 页面调用与验证

将 handlePayment 绑定到现有付款按钮，保留其他平台的支付分支。预下单响应示例从 result.orderStr 读取，实际接口路径不同则按真实响应调整，不强制后台采用新业务响应协议。

示例中的订单号、金额和商户字段仅展示原接入形态，真实值须按业务接口确定，服务端仍需校验订单归属、金额和幂等。常规日志只保留脱敏状态，接入时替换或移除完整回调对象输出，不长期记录 orderStr 或完整响应。

混合支付按当前 API 约定在支付调用中增加 payload: ''；外部三方跳转为 payload: 'AP'。不要把基础支付示例当作签约或其他平台原生 Kit 的代码。

按[构建与验证](../../../references/environment.md)执行 Taro 项目脚本。客户端调用返回与最终交易状态分开核验，后者以服务端回调或查单为准。
