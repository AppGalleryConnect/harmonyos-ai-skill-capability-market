# 景区预约服务动态参数配置

适用于 `sceneId="10011"`、`subSceneId="100110001"`。本文根据用户提供的景区预约参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景及子场景均为“景区预约”，适用类目为旅游-景区服务/游乐场。按 [场景清单](service-timeline-scenes.md) 使用当前元服务的华为支付订单号 `sysTransOrderNo` 作为 code，不套用其他场景的前端按钮取 code 路径。

本子场景中的“演出提醒”是景区预约事件的一种状态，不等同于独立的演出提醒场景 `10018`；构造请求时保持 `sceneId="10011"`、`subSceneId="100110001"`，不能仅凭状态名称切换场景 ID。

## 字段定义

长度列沿用用户提供的限制，“未注明”不表示无限制。此表为字段定义，不代表每个状态都可以或必须发送所有字段。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前子场景状态，取值见下方状态参数表 |
| `reservationTime` | Long | 未注明 | 预约时间，秒级时间戳 |
| `scenicSpotName` | String | 16 | 景点名称，如“国家博物馆” |
| `scenicSpotAddress` | String | 256 | 景点地址，如“北京市东城区东长安街16号” |
| `scenicOpenTime` | Long | 未注明 | 景区每天开始接待游客的开放时间，秒级时间戳 |
| `scenicCloseTime` | Long | 未注明 | 景区停止接待游客、结束当天运营的闭园时间，秒级时间戳 |
| `performanceStartTime` | Long | 未注明 | 景区内演出的开始时间，秒级时间戳 |
| `performanceEndTime` | Long | 未注明 | 景区内演出的结束时间，秒级时间戳 |
| `venue` | String | 256 | 演出地点，如“景区演艺大厅” |
| `performanceTitle` | String | 16 | 演出名称，如“非遗在即顶花坛” |
| `cancelReservationTime` | Long | 未注明 | 取消预约时间，秒级时间戳 |
| `refundTime` | Long | 未注明 | 退款时间，秒级时间戳 |
| `scenicSpotImg` | String | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

所有 Long 时间字段在实际请求中使用不带引号的 JSON 数字，按真实业务转换为秒级时间戳，不复制固定示例时间，也不传入毫秒时间戳。后续请求示例若使用时间占位提示，发送前必须整体替换为数字。

`scenicSpotImg` 使用有效托管图片 ID，不能替换成其他场景的 `hotelImg`、`merchantImg` 或 `productImg`。取消预约时间字段为 `cancelReservationTime`，不能直接套用其他模板的 `cancelTime`。

## 各状态参数要求

每次发送均必填以下 5 个公共字段：`status`、`scenicSpotName`、`scenicSpotAddress`、`scenicSpotImg`、`clickAction`。

完整必填集合为公共字段加对应行的额外必填字段；“公共字段”是文档简写，不是实际请求字段。全部状态都要求 `scenicSpotImg`，应提前准备图片资源托管及有效 SKUId。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 已预约 | 起始节点 | `reservationTime` | `button`、`appendButtons` | 可作为首次推送状态 |
| 2 | 已购票 | 起始节点 | `reservationTime` | `button`、`appendButtons` | 可作为首次推送状态 |
| 3 | 出游提醒 | 过程节点 | `reservationTime`、`scenicOpenTime`、`scenicCloseTime` | `button`、`appendButtons` | 不能作为首次推送状态 |
| 4 | 已入场 | 过程节点 | `scenicOpenTime`、`scenicCloseTime` | `button`、`appendButtons` | 入场后按实际业务更新 |
| 5 | 演出提醒 | 过程节点 | `performanceStartTime`、`performanceEndTime`、`venue`、`performanceTitle` | `button`、`appendButtons` | 属于本次景区预约事件，不切换到独立演出提醒场景 |
| 6 | 闭园提醒 | 结束节点 | `scenicOpenTime`、`scenicCloseTime` | `button`、`appendButtons` | 闭园结束时必须推送对应结束状态 |
| 7 | 已取消 | 结束节点 | `cancelReservationTime` | `button`、`appendButtons` | 取消预约后必须推送对应结束状态 |
| 8 | 已退票 | 结束节点 | `refundTime` | `button`、`appendButtons` | 退票后必须推送对应结束状态 |

首次推送必须选择符合实际业务和 code 激活条件的起始节点 1 或 2。6、7、8 为结束节点，应按实际业务结局发送对应结束状态，而不是依次发送三个结束状态；事件结束后不继续更新。

状态表未给出所有合法跳转关系，不能把状态编号当成执行顺序，也不能自行认定从“已预约”到“已购票”或任意其他状态的更新均可用。子场景事件有效期及刷新限制仍需核对，不能用 code 首次激活期限代替。

## 请求体示例：已预约（status=1）

以下展示“已预约”的完整请求 body，可在符合 code 激活条件时作为首次推送。发送地址及 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。所有尖括号内容须替换为实际值，时间占位提示须整体替换为不带引号的 JSON 数字。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10011",
  "subSceneId": "100110001",
  "code": "<当前元服务的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 1,
    "reservationTime": "<实际预约时间的秒级时间戳，发送时替换为数字>",
    "scenicSpotName": "<实际景点名称>",
    "scenicSpotAddress": "<实际景点地址>",
    "scenicSpotImg": "<有效的托管图片SKUId>",
    "clickAction": {
      "type": 0
    },
    "button": {
      "type": 0,
      "text": "查看预约"
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "查看预约"
      }
    ]
  }
}
```

本例中的 `button` 和 `appendButtons` 为可选；`appendButtons` 即使只有一项也必须使用数组。`type=0` 打开本元服务首页，按钮文字不会自动实现预约详情跳转；需要自定义页或业务参数时按实际页面契约配置。

## 点击参数与发送前核对

资料引用了“按钮传参 sheet”，未提供该 sheet 的独立内容；示例沿用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，目标景区模板另有要求时以该模板为准。

发送时按目标状态组装完整的公共必填和额外必填字段，不只发送变化字段，也不将全量字段表直接用于所有状态。时间字段保持秒级数字类型，核对字符串长度、托管图片 ID，以及整个消息体不超过 4096Bytes。

示例未实际发送验证。`82600010` 优先核对当前状态必填集合，`82600011` 核对类型与格式，`82600012` 核对状态变化，`82600014` 核对图片资源；详见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。结合 [服务动态接入流程](service-dynamics.md) 核对权益、code 和发送时机，不猜测或复制外卖、酒店的状态配置。
