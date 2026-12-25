# 外卖服务动态参数配置

仅在 `sceneId="10001"` 时读取本文件，按 `subSceneId` 分别选择自取或配送配置。本文定义发送请求中的 `content`（TimelineStatusContent），外层账号、应用、code 和鉴权仍见 [服务动态推送接口](service-timeline-send.md)。

依据：[官方服务动态参数说明](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/push-api-service-timeline-param#服务动态发送场景说明)。核对日期：2026-09-23；页面更新时间：2026-08-29。字段名称、类型、长度及各状态必填性按该页面整理。

## 配置选择与生命周期

| sceneId | subSceneId | 子场景 | 起始状态 | 结束状态 |
| --- | --- | --- | --- | --- |
| `10001` | `100010001` | 外卖自取 | 1 待支付、2 下单成功 | 5 订单完成、6 订单已取消 |
| `10001` | `100010002` | 外卖配送 | 1 待支付、2 下单成功 | 10 订单完成、11 订单已取消 |

- 两个子场景当前均使用华为支付订单号作为 code，见 [场景清单](service-timeline-scenes.md)；不能因为其他场景支持按钮就为外卖添加按钮取 code 路径。
- 首次推送必须采用起始节点，不能把接口文档的 `status=3` 制作中示例用作首次激活。支付完成后激活时，应选择符合实际业务的起始状态；“待支付”字段定义不改变支付订单号的激活前提。
- 订单完成或取消后，必须发送对应的结束状态；结束后停止更新该事件。配送的 9“已送达”仍是过程节点，不能把它当作 10“订单完成”。
- 本页定义节点类型，并未给出所有状态之间的允许跳转关系或具体事件有效期。不能将状态编号直接当成必须顺序执行的流程，也不能据此允许任意跳转、回退或补造有效期；需结合实际业务和官方场景规则核对。
- 每次发送都按目标状态组装完整必填字段，不能只发送变化的字段。字段类型按下表处理，时间戳使用秒，不能直接传入毫秒时间戳。

## 两个子场景共用的字段定义

本表说明类型与格式；是否必填以各子场景的状态表为准，不代表所有字段在所有状态均可选或必填。

| 字段 | 类型 | 含义与约束 |
| --- | --- | --- |
| `status` | Integer | 当前子场景的状态枚举，见对应状态表 |
| `orderTime` | Long | 下单时间，秒级时间戳 |
| `amount` | String | 含货币单位的金额文本，最大长度 16，如 `￥20.00` |
| `productCount` | Integer | 商品数量，范围 [0, 2147483647] |
| `productName` | String | 商品名称，最大长度 256 |
| `productImg` | String | 图片托管分配的 SKUId，最大长度 128；不是任意图片 URL，更换或新增图片需取得对应托管资源 ID |
| `merchantName` | String | 商家名称，最大长度 256 |
| `paymentEndTime` | String | 支付截止时间提示，最大长度 32，如“请在17:15前支付”；不是时间戳 |
| `remainOrders` | String | 待制作订单情况，最大长度 16，如“3单/共5杯” |
| `pickupNumber` | String | 取餐号，最大长度 16 |
| `waitTime` | String | 预计等待时间文本，最大长度 16，如“20-30分钟” |
| `cancelTime` | Long | 取消时间，秒级时间戳 |
| `cancelReason` | String | 取消原因，最大长度 256 |
| `clickAction` | ClickAction Object | 卡片点击行为，见下方公共结构 |
| `button` | ClickAction Object | 卡片按钮点击行为，按钮文本必填 |
| `appendButtons` | Array of ClickAction | 留存页按钮列表，每项遵循按钮点击约束 |

两个子场景的所有状态都要求 `productImg`，因此接入这些外卖模板时需准备图片资源托管权益和有效 SKUId，不能按“图片可选”省略该字段。

## 外卖自取（subSceneId=100010001）

### 自取专用字段

| 字段 | 类型 | 含义与约束 |
| --- | --- | --- |
| `pickupTime` | String | 预计取餐时间，最大长度 32，如 `14:00` |

### 自取各状态字段要求

下表的“公共必填”指每次请求都必须携带以下 8 个字段：

`status`、`amount`、`productName`、`merchantName`、`productImg`、`productCount`、`orderTime`、`clickAction`。

“公共必填”只是文档中的简写，不是请求字段。完整必填集合为上述字段加上对应行的额外必填字段；“无”表示没有额外必填项。

| status | 状态 | 节点类型 | 公共必填之外的额外必填字段 | 可选字段 |
| --- | --- | --- | --- | --- |
| 1 | 待支付 | 起始 | `paymentEndTime` | `button`、`appendButtons` |
| 2 | 下单成功 | 起始 | `pickupTime` | `pickupNumber`、`button`、`appendButtons` |
| 3 | 制作中 | 过程 | `pickupNumber`、`remainOrders` | `button`、`appendButtons`、`waitTime`、`pickupTime` |
| 4 | 制作完成 | 过程 | `pickupNumber` | `button`、`appendButtons` |
| 5 | 订单完成 | 结束 | 无 | `pickupNumber`、`button`、`appendButtons` |
| 6 | 订单已取消 | 结束 | `cancelReason`、`cancelTime` | `button`、`appendButtons` |

自取的制作中、待支付请求示例见 [发送接口示例](service-timeline-send.md#请求体示例)。制作中时 `pickupTime` 可选，而下单成功时必填，不能通过一份固定的字段清单处理全部状态。

### 请求示例：自取下单成功（status=2）

以下按用户提供的请求整理，用于当前元服务完成支付后的外卖自取“下单成功”状态；满足 code 激活条件时可作为首次推送。账号、订单与令牌使用占位值，业务展示值仅作格式示范。

```http
POST https://push-api.cloud.huawei.com/v1/[projectId]/service_timeline/send
Content-Type: application/json
Authorization: Bearer <服务端生成的有效 JWT>
```

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10001",
  "subSceneId": "100010001",
  "code": "<当前元服务的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 2,
    "orderTime": "<实际下单时间的秒级时间戳，发送时替换为数字>",
    "amount": "¥ 0.01",
    "productCount": 1,
    "productName": "示例饮品",
    "productImg": "image_test_1",
    "merchantName": "harmonyos",
    "pickupNumber": "1668",
    "pickupTime": "14:40",
    "button": {
      "type": 0,
      "text": "取餐码",
      "data": {
        "mercOrderNo": "<本次业务的商户订单号>"
      }
    },
    "clickAction": {
      "type": 0,
      "data": {
        "mercOrderNo": "<本次业务的商户订单号>"
      }
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "取餐码",
        "data": {
          "mercOrderNo": "<本次业务的商户订单号>"
        }
      }
    ]
  }
}
```

- 替换项目 ID、APP ID、openID、JWT 和订单占位值；`code` 使用华为支付订单号 `sysTransOrderNo`，`data.mercOrderNo` 是传给元服务处理的商户订单号，二者不能混用。
- `orderTime` 的字符串占位符仅用于文档提示；实际发送时必须整体替换为 Long 类型的秒级时间戳（JSON 数字，不带引号），不能直接发送占位字符串、固定示例时间或毫秒时间戳。商品、商家、金额、取餐号和预计取餐时间按真实业务填写，`productImg` 替换为有效的托管图片 SKUId。
- `status=2` 必填公共字段及 `pickupTime`；`pickupNumber`、`button`、`appendButtons` 可选。原始请求中的 `remainOrders`、`waitTime` 未列入该状态可选清单，因此本示例不携带；进入制作中状态后按对应字段表组装。
- `appendButtons` 必须是数组，即使仅有一个按钮也使用 `[{...}]`，不能直接传单个对象。
- 三处点击配置均使用 `type=0` 打开本元服务首页并传递商户订单号；元服务需按现有业务契约处理该参数，“取餐码”按钮文字不会自动实现取餐码页面跳转。自定义页按下方 ClickAction 结构另行配置。
- 本示例未实际发送验证；后续更新同一事件保持 code 一致，不能只改状态值而忽略新状态的必填字段。

## 外卖配送（subSceneId=100010002）

### 配送专用字段

| 字段 | 类型 | 含义与约束 |
| --- | --- | --- |
| `customerAddress` | String | 配送地址，最大长度 256 |
| `deliveryTime` | String | 预计送达时间，最大长度 32，如 `18:10` |
| `realDeliveryTime` | Long | 实际送达时间，秒级时间戳 |
| `riderName` | String | 骑手名称，最大长度 16 |
| `riderReceiveTime` | Long | 骑手接单时间，秒级时间戳 |
| `riderPickupTime` | Long | 骑手取货时间，秒级时间戳 |
| `takeawayCabinet` | String | 外卖柜位置，最大长度 256，如“1号外卖柜2号格子” |

`riderName`、`riderReceiveTime`、`riderPickupTime`、`takeawayCabinet` 出现在官方全量定义中，但未列入该页各状态的必填/可选清单。不能自行认定它们在任意配送状态都可传或必传；业务需要这些字段时，先核对对应状态的适用要求。

### 配送各状态字段要求

下表的“公共必填”指每次请求都必须携带以下 9 个字段：

`status`、`amount`、`productImg`、`productCount`、`productName`、`merchantName`、`orderTime`、`customerAddress`、`clickAction`。

完整必填集合为上述字段加上对应行的额外必填字段。配送全程都需要 `customerAddress`，不能直接复制自取请求体仅替换 `subSceneId`。

| status | 状态 | 节点类型 | 公共必填之外的额外必填字段 | 可选字段 |
| --- | --- | --- | --- | --- |
| 1 | 待支付 | 起始 | `paymentEndTime` | `button`、`appendButtons` |
| 2 | 下单成功 | 起始 | 无 | `deliveryTime`、`pickupNumber`、`button`、`appendButtons` |
| 3 | 制作中 | 过程 | `deliveryTime`、`remainOrders` | `pickupNumber`、`button`、`appendButtons`、`waitTime` |
| 4 | 制作完成 | 过程 | `deliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 5 | 骑手已接单 | 过程 | `deliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 6 | 骑手正在赶往商家 | 过程 | `deliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 7 | 骑手已到店 | 过程 | `deliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 8 | 正在配送 | 过程 | `deliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 9 | 已送达 | 过程 | `realDeliveryTime` | `pickupNumber`、`button`、`appendButtons` |
| 10 | 订单完成 | 结束 | `realDeliveryTime` | `button`、`appendButtons` |
| 11 | 订单已取消 | 结束 | `cancelReason`、`cancelTime` | `button`、`appendButtons` |

自取的 `status=5` 是订单完成，配送的 `status=5` 是骑手已接单；自取的 `status=6` 是取消，配送的 `status=6` 是骑手正在赶往商家。状态必须按子场景解释，不能共享同一份未区分子场景的状态映射。

## ClickAction 公共结构

用于 `clickAction`、`button` 和 `appendButtons` 内的每个元素。

| 字段 | 类型 | 必填条件 | 含义与约束 |
| --- | --- | --- | --- |
| `type` | Integer | 必填 | `0` 打开本元服务首页；`1` 打开本元服务自定义页 |
| `text` | String | 按钮点击场景必填 | 按钮文本，不超过 4 个字符；普通卡片点击可不填 |
| `action` | String | `type=1` 时与 `uri` 至少填一个 | 应用内置页面 Ability 对应的 action；两者都填时优先用 `uri` 查找页面 |
| `uri` | String | `type=1` 时与 `action` 至少填一个 | 应用内置页面 Ability 对应的 URI |
| `data` | Object | 可选 | `type=0` 或 `1` 时传入元服务的数据，key-value 形式，最大 1024 字节 |

`action` 不是通用网页跳转地址；应与当前元服务的页面配置匹配。官方发送接口的待支付示例虽然使用 `type=0` 并带有脱敏 `action`，也不能据此认定首页类型会按该值打开任意网页。接入自定义页时使用 `type=1`，按实际 Ability 配置填写 `action`/`uri`，并在真机验证业务落点。

## 组装与排查顺序

1. 先确定 `sceneId`、`subSceneId`，再根据目标 `status` 选择该子场景的字段配置。
2. 组装公共必填与状态额外必填字段，核对类型、长度、秒级时间戳和托管图片 ID，再按业务填入支持的可选字段。
3. 校验各 ClickAction：按钮 `text`、页面 `type`、`action`/`uri` 和 `data` 大小；最后核对整个消息体不超过 4096Bytes。
4. 首次发送核对起始节点，后续发送核对现有状态和事件有效性；完成或取消时推送对应结束节点。
5. `82600010` 优先核对目标状态必填集合，`82600011` 核对类型与格式，`82600012` 核对状态变化，`82600014` 核对图片资源；完整响应码见 [发送接口排查](service-timeline-send.md#业务响应码与排查)。
