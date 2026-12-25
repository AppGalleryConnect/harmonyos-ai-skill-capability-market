# 预约参观服务动态参数配置

适用于 `sceneId="10023"`、`subSceneId="100230001"`。本文根据用户提供的预约参观参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景为“预约参观”，子场景为“展馆预约”，适用类目为生活服务。按 [场景清单](service-timeline-scenes.md) 支持华为支付订单号或前端场景化 button 获取 code；获取方式及激活前提按 [服务动态接入流程](service-dynamics.md) 分别核对。

原始字段描述中的“打卡路线、打卡中”与本场景不符，本文按预约参观枚举解释 `status`，例如 `status=1` 表示预约成功。不能套用打卡路线 `10022` 的状态、进度字段或有效期参数。

## 字段定义

长度限制沿用用户提供资料，“未注明”不表示无限制。全量定义不代表这些字段在每个状态下都必填或可传。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前状态，取值见下方状态参数表 |
| `hallName` | string | 16 | 展馆名称，如“创新研究实验室” |
| `hallLocation` | string | 32 | 展馆地址，如“坂田基地” |
| `visitStartTime` | long | 未注明 | 参观开始时间，秒级时间戳 |
| `visitEndTime` | long | 未注明 | 参观结束时间，秒级时间戳 |
| `visitProgressDesc` | string | 8 | 参观进度文本，如 `2/5` |
| `visitActivityName` | string | 32 | 参观活动，如“鸿蒙生态大事记” |
| `noticeImgId` | string | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`visitStartTime`、`visitEndTime` 实际发送时使用不带引号的 JSON 数字，按真实参观时间转换为秒级时间戳，不复制固定示例时间或发送毫秒时间戳。后续请求示例若使用时间占位提示，发送前必须整体替换为数字。

`visitProgressDesc` 保持字符串类型，`2/5` 是展示文本，不是除法表达式或数值百分比，不能替换为打卡场景的 `progressPercent`。`noticeImgId` 使用有效托管图片 ID，不是任意图片 URL。

## 各状态参数要求

每次发送均必填以下 7 个公共字段：`status`、`hallName`、`hallLocation`、`visitStartTime`、`visitEndTime`、`noticeImgId`、`clickAction`。

完整必填集合为公共字段加对应行的额外必填字段；“无”表示没有额外必填项，不表示可以省略公共字段。全部状态均要求 `noticeImgId`，需提前准备图片资源托管及有效 SKUId。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 预约成功 | 起始节点 | 无 | `button`、`appendButtons` | 首次推送采用该状态，并满足 code 激活条件 |
| 2 | 参观提醒 | 过程节点 | 无 | `button`、`appendButtons` | 不能作为首次推送状态 |
| 3 | 正在参观 | 过程节点 | `visitProgressDesc`、`visitActivityName` | `button`、`appendButtons` | 同时提供参观进度和当前活动名称 |
| 4 | 参观结束 | 结束节点 | `visitProgressDesc` | `button`、`appendButtons` | 参观结束后必须推送对应结束状态 |

首次发送必须从 1“预约成功”开始。状态 4 发送结束信息后停止更新该事件；原表备注中的“取号完成”与本场景不符，此处按“参观结束”整理，不引入取号场景的状态规则。

状态 1、2 未列出 `visitProgressDesc` 或 `visitActivityName`，状态 4 未列出 `visitActivityName`，不能复制状态 3 的完整请求仅修改状态值。各状态的必填字段需要完整携带，不能只发送变化字段。

提供资料未列出完整合法跳转关系、子场景事件有效期及刷新限制，不能按编号强制经过每个状态或推断任意跳转；事件有效期也不能用 code 首次激活期限替代。

## 请求体示例：预约成功（status=1）

以下为完整请求 body，发送地址与 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。所有尖括号内容都须替换，时间占位字符串必须整体替换为真实参观时间的秒级数字，不带引号。

示例采用本次展馆预约业务按钮获取的 code，须在获取后 24 小时内首次激活。若采用华为支付订单号，则按该来源的获取和激活前提处理，不混用两种来源的规则。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10023",
  "subSceneId": "100230001",
  "code": "<本次展馆预约业务按钮取得的有效code>",
  "content": {
    "status": 1,
    "hallName": "<实际展馆名称>",
    "hallLocation": "<实际展馆地址>",
    "visitStartTime": "<参观开始时间的秒级时间戳，发送时替换为数字>",
    "visitEndTime": "<参观结束时间的秒级时间戳，发送时替换为数字>",
    "noticeImgId": "<有效的托管图片SKUId>",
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

`button`、`appendButtons` 可按业务需要省略；单个留存页按钮也必须用数组。`type=0` 打开本元服务首页，“查看预约”按钮文字不会自动实现详情跳转；需要自定义页或业务参数时按实际页面契约配置。

## 点击参数与发送前核对

资料引用的“按钮传参 sheet”未单独提供；示例沿用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，目标展馆预约模板另有要求时以该模板为准。

发送前按目标状态检查公共必填和额外必填字段，核对类型、字符串长度、秒级时间戳及图片资源，确认整个消息体不超过 4096Bytes；结合 [服务动态接入流程](service-dynamics.md) 核对权益、code 与发送时机。同一事件后续更新沿用相同 code。

本示例未实际发送验证。`82600010` 检查必填集合，`82600011` 检查类型与格式，`82600012` 检查状态变化，`82600014` 检查图片资源；具体处理见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。
