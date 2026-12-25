# 酒店民宿入住服务动态参数配置

适用于 `sceneId="10003"`、`subSceneId="100030001"`。本文根据用户提供的字段说明、状态参数表及后续确认整理 `content`，外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。资料差异的处理见“配置口径”。

## 场景与字段定义

场景和子场景名称均为“酒店民宿入住”，适用类目为旅游-住宿/酒店/民宿/度假村；按 [场景清单](service-timeline-scenes.md) 使用当前元服务的华为支付订单号 `sysTransOrderNo` 作为 code，不套用前端按钮取 code 路径。

字段英文名称由后补状态表补齐，类型和长度对应先提供的字段说明。“未注明”不表示无限制；必填性以各状态表为准。

| 字段 | 类型 | 长度限制 | 含义 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前状态，见下方状态表；2 为待入住，3 为入住提醒 |
| `paymentEndTime` | long | 未注明 | 待支付订单的支付截止时间，秒级时间戳；不同于外卖模板中的字符串提示 |
| `hotelName` | String | 64 | 酒店名称 |
| `roomType` | String | 32 | 房型，如“双床房” |
| `checkInTime` | long | 未注明 | 酒店开放办理入住的时间，秒级时间戳 |
| `checkOutTime` | long | 未注明 | 酒店规定退房的时间，秒级时间戳 |
| `hotelAddress` | String | 128 | 酒店地址 |
| `orderTime` | long | 未注明 | 下单时间，秒级时间戳 |
| `cancelTime` | long | 未注明 | 取消时间，秒级时间戳 |
| `reason` | String | 128 | 状态 8 表示酒店方拒绝预订的原因，如“房间售罄”；状态 9 按用户确认同样配置为必填，具体内容按该状态业务契约提供，不套用失败原因示例 |
| `hotelImg` | String | 128 | 图片 SKUId，联系运营托管图片取得，如 `Image_001` |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

时间字段实际发送时使用 JSON 数字形式的秒级时间戳，不带引号，不使用固定示例时间或毫秒时间戳。图片使用有效托管资源 ID，不能把其他场景的 `merchantImg`、`productImg` 替换进本请求。

## 各状态参数要求

每次发送均必填以下 7 个公共字段：`status`、`hotelName`、`checkInTime`、`checkOutTime`、`hotelAddress`、`hotelImg`、`clickAction`。

完整必填集合为公共字段加对应行的额外必填项；“无”仅表示没有额外必填字段。各状态均要求 `hotelImg`，接入前需准备图片资源托管及有效 SKUId。以下按后补详细状态表和用户确认整理。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 待支付 | 起始节点 | `paymentEndTime`、`orderTime` | `roomType`、`button`、`appendButtons` | 首次发送仍需满足 code 的激活前提 |
| 2 | 待入住 | 起始或过程节点 | `orderTime` | `roomType`、`button` | 按用户确认只保留一个 `button`，不追加 `appendButtons` |
| 3 | 入住提醒 | 过程节点 | 无 | `roomType`、`button`、`appendButtons` | 不能作为首次推送状态 |
| 4 | 已入住 | 过程节点 | 无 | `roomType`、`button`、`appendButtons` | 根据实际入住状态更新 |
| 5 | 已退房 | 结束节点 | 无 | `roomType`、`button`、`appendButtons` | 订单完成后必须推送结束状态 |
| 6 | 已续住 | 过程节点 | 无 | `roomType`、`button`、`appendButtons` | 按实际续住情况提供入住、退房时间 |
| 7 | 已取消 | 结束节点 | `cancelTime` | `roomType`、`button`、`appendButtons` | 取消后必须推送结束状态 |
| 8 | 预订失败 | 起始或结束节点 | `reason` | `roomType`、`button`、`appendButtons` | 可作为起始的结束状态；失败后必须推送对应结束信息，仍需满足 code 条件 |
| 9 | 支付成功 | 起始或过程节点 | `reason` | `roomType`、`button`、`appendButtons` | 按用户确认保留 `reason`；原表失败结束态备注不用于判断该状态 |

首次发送必须使用符合业务和 code 激活条件的起始节点；不能用“已入住”示例直接激活新事件。5、7 为结束节点，8 为表中标注的起始/结束节点；结束后停止更新该事件。状态 9 按节点类型列作为起始或过程节点处理，不因冲突备注自动结束事件。

状态编号不是执行顺序，不表示所有状态都必须依次推送。资料未提供完整合法跳转关系、事件有效期及刷新次数上限，不能自行补造；这些要求与 code 首次激活期限也不能混用。

## 配置口径

1. 用户已确认状态名称以最新表为准：2 为“待入住”，3 为“入住提醒”。
2. 用户已确认状态 2 只保留一个 `button`；可选字段为 `roomType`、`button`，不推断还支持 `appendButtons`。
3. 用户已要求状态 9“支付成功”配置 `reason`，按提供的必填列保留，长度限制为 128。原表同时存在“起始/过程”节点与“预订失败结束态”备注的冲突；本文采用节点类型列，不使用该失败备注驱动终态。资料未定义支付成功时 `reason` 的具体文案，不为其编造固定值或失败原因。

## 请求体示例：已入住（status=4）起始节点是待支付（status=1）和待入住（status=2）

以下示例用于已激活的酒店事件更新为“已入住”，展示公共必填字段和可选房型。所有尖括号内容为占位提示，替换后才能发送；时间占位字符串须整体替换为数字。点击配置使用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，若酒店模板另有按钮规范，应以目标模板为准。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10003",
  "subSceneId": "100030001",
  "code": "<本次酒店服务进程的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 4,
    "hotelName": "<实际酒店名称>",
    "roomType": "双床房",
    "checkInTime": "<酒店开放办理入住的秒级时间戳，发送时替换为数字>",
    "checkOutTime": "<酒店规定退房的秒级时间戳，发送时替换为数字>",
    "hotelAddress": "<实际酒店地址>",
    "hotelImg": "<有效的托管图片SKUId>",
    "button": {
      "type": 0,
      "text": "立即支付",
      "data": {
        "testKey": "testValue"
      }
    },
    "clickAction": {
      "type": 0
    }
  }
}
```

此处 `type=0` 表示打开本元服务首页；如需按钮，按状态可选字段加入 `button` 或数组类型的 `appendButtons`，按钮文本和跳转按 ClickAction 规范配置。示例没有携带该状态未列出的 `orderTime`、`paymentEndTime`、`cancelTime` 或 `reason`，切换状态时应重新按对应字段表组装。

本示例未实际发送验证。发送前核对全部必填字段、类型和长度，确认相同事件沿用原 code，并检查消息体不超过 4096Bytes。排障参见 [业务响应码](service-timeline-send.md#业务响应码与排查)。
