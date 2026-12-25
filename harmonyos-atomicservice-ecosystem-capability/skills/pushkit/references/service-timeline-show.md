# 演出提醒服务动态参数配置

适用于 `sceneId="10018"`、`subSceneId="100180001"`。本文根据用户提供的演出提醒参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景及子场景均为“演出提醒”，适用类目为休闲娱乐-演出票务。按 [场景清单](service-timeline-scenes.md) 使用当前元服务的华为支付订单号 `sysTransOrderNo` 作为 code，不套用其他场景的前端按钮取 code 路径。

本场景是独立的演出票务场景，不等同于景区预约 `10011/100110001` 中的“演出提醒”状态。请求必须使用本场景的 ID、状态和字段，不能复制景区的 `performanceTitle`、`venue`、`performanceStartTime` 等字段。

## 字段定义

长度列沿用用户提供的限制，“未注明”不表示无限制。此表为全量字段定义，不代表全部字段在任意状态下都必填或可传。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前状态，取值见下方状态参数表 |
| `showTitle` | string | 16 | 演出名称，如“梦幻之夜歌舞秀” |
| `showLocation` | string | 32 | 演出地点，如“大剧院二层舞台” |
| `startTime` | long | 未注明 | 演出开始时间，秒级时间戳 |
| `endTime` | long | 未注明 | 演出结束时间，秒级时间戳 |
| `seatNumber` | string | 16 | 演出座位，如“5 排 8 号” |
| `noticeImgId` | string | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`startTime`、`endTime` 在实际请求中应使用不带引号的 JSON 数字，按真实演出时间转换为秒级时间戳，不复制固定示例时间，也不传入毫秒时间戳。后续请求示例若使用时间占位提示，发送前必须整体替换为数字。

`noticeImgId` 使用有效托管图片 ID，不是任意图片 URL，也不能替换为景区的 `scenicSpotImg` 或其他场景图片字段。`seatNumber` 按字符串传入，保留排号、座号等业务信息。

## 各状态参数要求

三个状态的业务必填字段相同：`showTitle`、`showLocation`、`startTime`、`endTime`、`noticeImgId`、`clickAction`。发送时另须携带对应的 `status`；各状态可选字段均为 `seatNumber`、`button`、`appendButtons`。

| status | 状态描述 | 节点类型 | 必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 已购票 | 起始节点 | `status`、`showTitle`、`showLocation`、`startTime`、`endTime`、`noticeImgId`、`clickAction` | `seatNumber`、`button`、`appendButtons` | 首次发送采用此状态，并满足 code 激活条件 |
| 2 | 观演提醒 | 结束节点 | `status`、`showTitle`、`showLocation`、`startTime`、`endTime`、`noticeImgId`、`clickAction` | `seatNumber`、`button`、`appendButtons` | 按提供的表格，此提醒为结束状态，不能当成过程节点 |
| 3 | 已退票 | 结束节点 | `status`、`showTitle`、`showLocation`、`startTime`、`endTime`、`noticeImgId`、`clickAction` | `seatNumber`、`button`、`appendButtons` | 退票后发送对应结束状态；原表漏列 status 的处理见下文 |

原表状态 3 的必填字段列表未列出 `status`，但字段定义明确 `status=3` 表示已退票，因此请求中仍保留该状态标识；这项补齐不代表新增其他业务字段。原表结束节点备注中的“景区预约”不改变本场景 ID 和节点类型，不能据此套用景区参数。

首次推送必须从 1“已购票”开始。按实际业务发送 2“观演提醒”或 3“已退票”结束事件，不将两个结束状态串联为必经流程；事件结束后停止更新。所有状态均要求 `noticeImgId`，需提前准备图片资源托管及有效 SKUId。

资料未提供完整状态跳转关系、子场景事件有效期及刷新限制，仍需核对目标模板；不能按编号推断任意跳转，也不能用 code 首次激活期限代替事件有效期。

## 请求体示例：已购票（status=1）

以下为完整请求 body，发送地址与 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。所有尖括号内容均需替换；时间占位字符串必须整体替换为真实演出时间的秒级数字，不带引号。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10018",
  "subSceneId": "100180001",
  "code": "<当前元服务的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 1,
    "showTitle": "<实际演出名称>",
    "showLocation": "<实际演出地点>",
    "startTime": "<演出开始时间的秒级时间戳，发送时替换为数字>",
    "endTime": "<演出结束时间的秒级时间戳，发送时替换为数字>",
    "seatNumber": "<实际演出座位>",
    "noticeImgId": "<有效的托管图片SKUId>",
    "clickAction": {
      "type": 0
    },
    "button": {
      "type": 0,
      "text": "查看门票"
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "查看门票"
      }
    ]
  }
}
```

`seatNumber`、`button`、`appendButtons` 可按业务需要省略；`appendButtons` 即使只有一项也必须使用数组。三处点击配置均为打开本元服务首页（`type=0`），按钮文字不会自动实现门票详情跳转；需要自定义页或业务参数时按实际页面契约配置。

## 点击参数与发送前核对

资料引用的“按钮传参 sheet”未单独提供；示例沿用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，目标演出模板另有要求时以该模板为准。

发送前核对状态、完整必填集合、字段类型与长度、秒级时间戳及有效托管图片 ID，并确认消息体不超过 4096Bytes。按 [服务动态接入流程](service-dynamics.md) 核对权益、code 与发送时机；同一事件更新沿用相同 code，不能只发送变化字段。

示例未实际发送验证。`82600010` 检查必填字段，`82600011` 检查类型与格式，`82600012` 检查状态变化，`82600014` 检查图片资源；具体处理见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。
