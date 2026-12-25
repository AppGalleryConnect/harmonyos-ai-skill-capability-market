# ASCF 客户端支付示例

## 适用场景

- 用户明确是 ASCF 元服务。
- 用户要求使用 `has.requestPayment(...)`。
- **代码接入位置（硬性）**：ASCF 支付接入须在 **`./ascf/ascf_src/`** 下的 **JS 页面逻辑**（如 `.js`、`.hxml`）中修改，**不要**在 **`./entry/src/`** 的 **ETS / TS** 原生模块中接入 `has.requestPayment` / `has.request`。

## ascf预下单最小示例

> **真机网络（预下单 URL / POST）**：元服务侧用 **`has.request`** 对接商户服务端预下单 **HTTPS URL**（常见为 **POST**）时，须在测试手机的 **设置** 中打开 **「开发中元服务豁免管控」**，否则开发中元服务的端侧网络请求可能被系统限制，预下单表现为 **`fail`、超时或无响应**。具体入口以设备系统版本与官方开发者文档为准。

调用商户服务端预下单接口拿到 `orderStr`。ASCF 元服务侧须用 **`has.request`** 发起 HTTPS 请求（见下文「通过用户服务端 URL 获取预下单」）。下面代码中的 **`mercNo`、`authId`、`callbackUrl`、预下单 `url` 均为 mock 占位**，接入时须替换为自有服务端与商户参数；**生成接入代码给用户的时候，涉及到 mock 占位要以 todo 注释提醒用户更换**。

**Agent 行为（与支付接入技能正文对齐）**：若用户**未明确给出**商户预下单 **HTTPS 完整地址**（含 path），而 Agent 已在**用户工程**中写入占位 `has.request.url` / `orderData` 等，须在交付说明中：**（1）** 用**用户仓库内的源码路径**（整段加粗）指出上述 mock 各落在哪一文件、哪一字段；**（2）** 用**同一条消息内的编号清单**一次性请用户补充：真实预下单 URL、HTTP 方法与 Content-Type、请求体是否含 **`mercNo` / `authId`** 等字段及映射、成功响应里 **`orderStr`** 的字段路径。勿向用户把本仓库 `references/` 下的路径说成「你要改的文件位置」。

```js
/**
 * 调用商户服务端预下单接口，获取 orderStr
 * 使用 has.request 发起 HTTPS 请求（ASCF 元服务专用网络 API）
 */
requestPreOrder() {
  const mercOrderNo = 'ORD' + Date.now() + Math.random().toString(36).substr(2, 9)
  // todo: 以下为示例购物车字段，请按实际页面数据与接口字段生成 tradeSummary
  const tradeSummary = this.data.shoppingCartList.map(item => item.name).join(', ')

  const orderData = {
    env: "prod", // todo: 按商户/华为侧约定填写实际环境值（如 prod、sandbox 等）
    mercNo: "<MOCK_MERC_NO>", // todo: 替换为真实商户号（勿提交到公开仓库）
    authId: "<MOCK_AUTH_ID>", // todo: 替换为真实授权/应用标识（勿提交到公开仓库）
    mercOrderNo: mercOrderNo,
    tradeSummary: tradeSummary,
    totalAmount: '1', // todo: 替换为实际订单金额（字符串格式与接口约定一致）
    callbackUrl: 'https://example.com/mock/merchant/callback' // todo: 替换为自有服务端支付结果回调 HTTPS 地址（勿使用 example.com）
  }

  has.request({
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
        has.showToast({ title: '预下单失败，服务端返回异常', icon: 'none' })
      }
    },
    fail: (err) => {
      console.error('预下单请求失败：', JSON.stringify(err))
      has.showToast({ title: '预下单请求网络异常，请重试', icon: 'none' })
    }
  })
},
```

成功后在 `success` 里取出 `orderStr`，再调用本页中的支付方法（例如上例中的 `this.doPayment(orderStr)`，内部使用下节的 `has.requestPayment`）。

## ascf支付最小示例

```js
has.requestPayment({
  // todo: 将 orderStr 替换为预下单接口返回的真实字符串（勿写死占位示例）
  orderStr: '...服务端返回的 orderStr...',
  success: (res) => {
    console.log(`requestPayment success, res = ${JSON.stringify(res)}`);
  },
  fail: (err) => {
    console.log(`requestPayment fail, err = ${JSON.stringify(err)}`);
  },
  complete: (res) => {
    console.log(`requestPayment complete, res = ${JSON.stringify(res)}`);
  }
});
```

## 页面按钮（hxml）

ASCF 元服务页面使用 **hxml**，事件绑定与 Web 不同：须用 **`bindtap`** 指向页面逻辑中的方法，**不要**使用 `onclick`。

**正确（与框架约定一致）：**

```html
<button bindtap="onPay" class="pay-button">发起支付</button>
```

**错误（Web 习惯，在 ASCF hxml 中不可用或行为不符合预期）：**

```html
<button onclick="onPay" class="pay-button">发起支付</button>
```

页面逻辑里实现 `onPay`，在方法内调用上面的 `has.requestPayment({ ... })` 即可。

## 通过用户服务端 URL 获取预下单 / `orderStr`

若业务模式是：客户端先请求**用户自己的业务服务端**（HTTPS URL），由服务端完成华为侧预下单后再把 `orderStr`（或含 `orderStr` 的 JSON）返回给客户端，则在 **ASCF 元服务页面逻辑**中发起该 HTTP 请求时须使用 **`has.request`**，**不要**使用：

- **`has.fetch`**（非本场景约定的元服务网络 API）
- **`rcp`**（Remote Communication Kit，需单独 `import`，且不是本条链路的约定写法）
- 假定存在浏览器全局 **`fetch`** 或其它未在工程中显式引入的封装

成功拿到服务端返回的 **`orderStr` 字符串**后，再传给上文的 **`has.requestPayment({ orderStr: '...', ... })`**。`has.request` 的具体入参（ URL、method、header、data 等）以当前 **ASCF / 元服务官方文档**为准，并确保 `module.json5` 已声明 `ohos.permission.INTERNET`（按需）。真机联调时另须确认手机 **设置** 已开启 **「开发中元服务豁免管控」**，否则 **`has.request` 预下单 POST** 等请求仍可能失败。

**说明**：若预下单完全在**自有服务端**完成（服务端直连华为预下单接口，客户端只拿返回的 `orderStr`），则不受本条手机端豁免开关影响；仅当 **元服务页面内**通过 **`has.request`** 访问 **业务侧预下单 URL** 时需要关注。

## 提示

- 该示例仅适用于元服务 `has.requestPayment(...)` 形态，勿与其他端侧 Payment Kit 调用方式混用。
- 仍需以服务端回调或查单确认最终结果。
