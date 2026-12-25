# 景区小交通服务动态参数配置

适用于 `sceneId="10019"`、`subSceneId="100190001"`。本文根据用户提供的景区小交通参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景及子场景均为“景区小交通”，适用类目为旅游-旅游/景区服务、出行导航-交通票务。按 [场景清单](service-timeline-scenes.md) 使用当前元服务的华为支付订单号 `sysTransOrderNo` 作为 code，不套用其他场景的前端按钮取 code 路径。

本场景用于景区交通票相关状态，不等同于景区预约 `10011` 或演出提醒 `10018`。字段名称相同也不能直接复用其他场景的状态含义和必填规则。

## 交通类型与跨天标识

| transportType | 交通类型 |
| --- | --- |
| 1 | 大巴车 |
| 2 | 轮渡 |
| 3 | 索道 |
| 4 | 观光车 |
| 5 | 滑道 |
| 6 | 轨道车 |
| 7 | 船 |

| isCrossDay | 有效期是否跨天 |
| --- | --- |
| 0 | 是，跨天 |
| 1 | 否，不跨天 |

`transportType`、`isCrossDay` 均使用整数。特别注意 `isCrossDay=0` 表示跨天，不能按照常见布尔约定反转含义，也不能直接发送 `true`/`false`。

## 字段定义

长度列沿用用户提供的限制，“未注明”不表示无限制。本表为全量字段定义，不代表全部字段在任何状态下都必填或可传。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前状态，取值见下方状态参数表 |
| `transportType` | int | 未注明 | 交通类型，取值见上表 |
| `ticketType` | string | 16 | 票面类型，如“3天4次票” |
| `departureLocation` | string | 32 | 出发地，如“黄山北山脚” |
| `arrivalLocation` | string | 32 | 到达地，如“黄山北山顶” |
| `startTime` | long | 未注明 | 使用开始时间，秒级时间戳 |
| `endTime` | long | 未注明 | 使用结束时间，秒级时间戳 |
| `attractionName` | string | 16 | 景区名称，如“南浔古镇” |
| `orderNumber` | string | 32 | 订单号，按字符串传入，即使其内容仅含数字 |
| `refundTime` | long | 未注明 | 退款时间，秒级时间戳 |
| `isCrossDay` | int | 未注明 | 有效期是否跨天：0 是，1 否 |
| `noticeImgId` | string | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`startTime`、`endTime`、`refundTime` 实际发送时使用不带引号的 JSON 数字，按真实业务时间转换为秒级时间戳，不复制固定示例时间或发送毫秒时间戳。后续示例使用时间占位提示时，发送前必须整体替换为数字。

`orderNumber` 是 `content` 中的业务订单字段，不能仅凭名称认定它等于 `sysTransOrderNo` 或 `mercOrderNo`，也不能用它直接替代外层 `code`；应按目标票务系统和模板契约提供。`noticeImgId` 使用有效托管图片 ID，不是图片 URL。

## 各状态参数要求

所有状态均必填以下 6 个公共字段：`status`、`transportType`、`ticketType`、`attractionName`、`noticeImgId`、`clickAction`。

完整必填集合为公共字段加对应行的额外必填字段；“公共字段”仅为文档简写，不是请求参数。全部状态都要求 `noticeImgId`，需提前准备图片资源托管及有效 SKUId。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 出票成功 | 起始节点 | `departureLocation`、`arrivalLocation`、`startTime`、`endTime`、`isCrossDay` | `button`、`appendButtons` | 首次推送采用该状态，并满足 code 激活条件 |
| 2 | 待使用 | 过程节点 | `departureLocation`、`arrivalLocation`、`startTime`、`endTime`、`isCrossDay` | `button`、`appendButtons` | 不作为首次推送状态 |
| 3 | 已使用 | 结束节点 | `departureLocation`、`arrivalLocation`、`startTime`、`endTime`、`isCrossDay` | `button`、`appendButtons` | 使用完成后必须推送对应结束状态 |
| 4 | 正在使用 | 过程节点 | `departureLocation`、`arrivalLocation`、`startTime`、`endTime`、`isCrossDay` | `button`、`appendButtons` | 编号大于 3 不代表可在已使用结束后更新 |
| 5 | 出票失败 | 结束节点 | `departureLocation`、`arrivalLocation`、`orderNumber`、`startTime`、`endTime`、`isCrossDay` | `button`、`appendButtons` | 按表作为结束节点，出票失败时发送对应结束信息 |
| 6 | 退票成功 | 结束节点 | `orderNumber`、`refundTime` | `button`、`appendButtons` | 退票成功后必须推送对应结束状态 |

状态 6 的必填字段共 8 个，不包含 `departureLocation`、`arrivalLocation`、`startTime`、`endTime`、`isCrossDay`，这些字段也未列为该状态的可选项；不能直接复制其他状态的请求体只修改 `status`。`orderNumber` 在状态 5、6 必填，在状态 1～4 的参数清单中未列出。

首次发送必须采用起始节点 1。3、5、6 是结束节点，按实际业务结局发送对应状态，结束后停止更新同一事件；不能按编号依次发送所有状态。

提供资料将 5“出票失败”仅列为结束节点，没有给出未激活事件直接推送出票失败的路径。若实际业务在首次激活前已经出票失败，需核对平台支持方式，不伪造“出票成功”来满足起始节点要求，也不自行将状态 5 改为起始节点。

完整合法跳转关系、子场景事件有效期和刷新限制仍需核对目标模板，不能仅按节点类型推断任意过程状态间都可跳转，也不能用 code 首次激活期限替代事件有效期。

## 请求体示例：出票成功（status=1）

以下为完整请求 body，发送地址和 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。示例选用索道、当日有效票，`transportType=3`、`isCrossDay=1`；请按实际票务数据调整。所有尖括号内容都须替换，时间占位字符串必须整体替换为不带引号的秒级数字。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10019",
  "subSceneId": "100190001",
  "code": "<当前元服务的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 1,
    "transportType": 3,
    "ticketType": "当日单程票",
    "departureLocation": "<实际出发地>",
    "arrivalLocation": "<实际到达地>",
    "startTime": "<使用开始时间的秒级时间戳，发送时替换为数字>",
    "endTime": "<使用结束时间的秒级时间戳，发送时替换为数字>",
    "attractionName": "<实际景区名称>",
    "isCrossDay": 1,
    "noticeImgId": "<有效的托管图片SKUId>",
    "clickAction": {
      "type": 0
    },
    "button": {
      "type": 0,
      "text": "查看票券"
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "查看票券"
      }
    ]
  }
}
```

`button`、`appendButtons` 为可选，单个留存页按钮也必须使用数组。点击配置使用 `type=0` 打开本元服务首页，“查看票券”文字不会自动实现票券详情跳转；需要自定义页或业务参数时按实际页面契约配置。示例不携带状态 1 未列出的 `orderNumber`、`refundTime`。

## 点击参数与发送前核对

资料引用的“按钮传参 sheet”未单独提供；示例沿用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，目标景区小交通模板另有要求时以该模板为准。

发送前按当前状态核对完整必填集合、字段类型、字符串长度、交通类型、跨天枚举、秒级时间戳和图片资源，确认整个消息体不超过 4096Bytes。结合 [服务动态接入流程](service-dynamics.md) 核对权益、code 及发送时机；同一事件更新沿用相同 code，不能只发送变化字段。

示例未实际发送验证。`82600010` 检查必填字段，`82600011` 检查字段类型、格式及枚举，`82600012` 检查状态变化，`82600014` 检查图片资源；详见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。
