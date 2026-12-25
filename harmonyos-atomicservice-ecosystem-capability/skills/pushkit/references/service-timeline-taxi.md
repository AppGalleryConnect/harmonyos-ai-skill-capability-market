# 打车出行服务动态参数配置

适用于 `sceneId="10021"`、`subSceneId="100210001"`。本文根据用户提供的打车出行参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景及子场景均为“打车出行”，适用类目为出行导航-用车/网约车/出租车/顺风车/拼车。按 [场景清单](service-timeline-scenes.md) 支持华为支付订单号或前端场景化 button 获取 code。两种来源的获取方式和激活前提按 [服务动态接入流程](service-dynamics.md) 核对，不相互套用。

原始字段描述中的“台风场景、台风生成”与本表不符，本文按打车枚举解释 `status`，例如 `status=1` 表示呼叫车辆中。

## 状态枚举

| status | 状态描述 |
| --- | --- |
| 1 | 呼叫车辆中 |
| 2 | 呼叫车辆中-排队 |
| 3 | 重新呼叫车辆中 |
| 4 | 重新呼叫车辆中-排队 |
| 5 | 预匹配 |
| 6 | 司机接驾中，大于 5 分钟 |
| 7 | 司机接驾中，小于 5 分钟 |
| 8 | 司机到达上车点 |
| 9 | 前往目的地中 |
| 10 | 即将到达 |
| 11 | 待支付 |
| 12 | 待支付-免密支付 |
| 13 | 已支付 |
| 14 | 已支付-预付 |
| 15 | 订单已取消 |
| 16 | 取消费待支付 |
| 17 | 支付失败 |

节点类型和字段要求见下方状态参数表。不能按数字顺序强制执行所有状态，也不能仅凭名称认定起始或结束节点。状态 6、7 的描述只列出大于/小于 5 分钟，恰好 5 分钟如何归类需核对模板，不自行设定边界。

## 字段定义

长度或取值范围沿用提供资料，“未注明”不表示无限制。全量字段表不代表所有状态都可传或必传这些字段。

| 字段 | 类型 | 长度或取值范围 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前打车状态，见上表 |
| `carModel` | String | 16 | 车型，如“广汽埃安” |
| `licensePlate` | String | 16 | 车牌号，如“粤B B3040” |
| `estPickupArrivalTime` | String | 8 | 预计到达上车点时间，如“3分钟” |
| `estDestArrivalTime` | String | 8 | 预计到达目的地时间，如“3分钟” |
| `carColor` | String | 16 | 车辆颜色，如“白” |
| `distanceToPickup` | String | 8 | 距乘客上车点距离，如“13公里” |
| `distanceToDest` | String | 8 | 距目的地距离，如“13公里” |
| `pickupLocation` | String | 256 | 上车点，如“天安云谷xx栋” |
| `destination` | String | 256 | 目的地，如“人民广场xxx店” |
| `vehicleTypeCount` | String | 8 | 呼叫车辆类型数量，如“3种车型” |
| `estWaitTime` | String | 8 | 预计等待时长，如“3分钟” |
| `queueProgressDesc` | String | 8 | 排队进度；原表样例“8月9日”含义不明确，实际格式需核对，不推断为日期字段 |
| `prepaidFee` | String | 8 | 预付车费，如“15.44元” |
| `totalDistance` | String | 8 | 全程距离，如“13公里” |
| `totalDuration` | String | 8 | 全程用时，如“13分钟” |
| `actualFee` | String | 8 | 全程实际费用，如“3元” |
| `orderTime` | long | 未注明 | 下单时间，秒级时间戳 |
| `estFee` | String | 8 | 预估费用，如“15.44元” |
| `estDeductionTime` | long | 未注明 | 预计扣款时间，秒级时间戳 |
| `progressPercent` | int | 0～100 | 进度百分比，如数字 `30`，不是字符串 `30%` |
| `tips` | String | 256 | 温馨提示，如“感谢你的使用，祝你旅途愉快” |
| `cancelTime` | long | 未注明 | 取消时间，秒级时间戳 |
| `cancelReason` | String | 256 | 取消原因，如“司机取消订单”“超时关闭”“用户主动取消” |
| `cancelFee` | String | 8 | 取消费用，如“15.44元” |
| `cancelConsumption` | int | 0～1 | 是否需要支付取消费：0 有取消费，1 无取消费 |
| `supplementaryFee` | int | 0～1 | 是否需要补缴费用：0 需要补缴，1 不需要补缴 |
| `nodeIcons` | array | 5 | 节点图标文件名数组；长度列为 5，具体数量约束见下文 |
| `aboveIcon` | String | 32 | 节点上方图片文件名，如 `aboveIcon.png` |
| `noticeImgId` | String | 128 | 图片 SKUId，联系运营托管图片取得，如 `Image_001` |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`cancelConsumption` 和 `supplementaryFee` 的 0 都表示“需要/有费用”，1 表示“不需要/无费用”，不能按通常布尔语义反转，也不能发送 `true`/`false`。长度列中的 0～100、0～1 为数值范围，不是文本长度。

`orderTime`、`estDeductionTime`、`cancelTime` 实际发送时使用不带引号的 JSON 数字，按真实业务时间转换为秒级时间戳，不复制固定示例时间或传入毫秒时间戳。后续示例中的时间占位提示必须整体替换为数字。预计到达时间和预计等待时长则按表保持字符串类型。

## 本地节点图标与托管图片

| 字段 | 资源要求 |
| --- | --- |
| `nodeIcons` | 开发者准备点亮与未点亮图标，尺寸为 80×80vp；点亮底色建议接近场景图标。命名如 `icon1.png`（默认点亮）、`icon2.png`（点亮）、`icon2-1.png`（未点亮）、`icon3.png`、`icon3-1.png` |
| `aboveIcon` | 开发者准备节点上方图片，尺寸为 128×128vp，建议底色接近场景图标，文件名示例为 `aboveIcon.png` |
| `noticeImgId` | 使用运营托管分配的图片 SKUId，不是本地图标文件名或任意图片 URL |

`nodeIcons`、`aboveIcon` 对应图片按资料预置在元服务包的 `/resources/rawfile` 路径。该路径是包内资源约定，不是 Windows/macOS 主机绝对路径；ASCF 工程应通过现有资源打包配置纳入图片，核对构建产物中的文件名和路径，不直接修改生成产物来维持配置。

`nodeIcons` 的参数长度标为 5，但资料未明确是固定 5 项还是最多 5 项，也未给出各状态的图标顺序及点亮映射；按目标模板进一步核对，不自行补齐、截断或猜测映射。文件名数组可引用不同点亮状态的资源，不能将数组长度误解为单个文件名的长度。

## 各状态参数要求

全部状态均必填以下 5 个公共字段：`status`、`pickupLocation`、`destination`、`orderTime`、`clickAction`。

完整必填集合为公共字段加对应行的额外必填字段；“公共字段”仅为文档简写，不是实际请求字段。全部状态均可选 `button`、`appendButtons`，下表的“其他可选字段”只列出这两项之外的字段；“无”表示没有其他可选项。

| status | 状态描述 | 节点类型 | 额外必填字段 | 其他可选字段 |
| --- | --- | --- | --- | --- |
| 1 | 呼叫车辆中 | 起始 | `noticeImgId`、`estWaitTime` | `prepaidFee`、`estFee`、`vehicleTypeCount` |
| 2 | 呼叫车辆中-排队 | 起始 | `noticeImgId`、`vehicleTypeCount` | `prepaidFee`、`estWaitTime`、`queueProgressDesc`、`estFee` |
| 3 | 重新呼叫车辆中 | 过程 | `noticeImgId`、`vehicleTypeCount` | `prepaidFee`、`estWaitTime`、`estFee` |
| 4 | 重新呼叫车辆中-排队 | 过程 | `noticeImgId`、`vehicleTypeCount` | `prepaidFee`、`estWaitTime`、`queueProgressDesc`、`estFee` |
| 5 | 预匹配 | 过程 | `progressPercent`、`nodeIcons`、`aboveIcon` | `prepaidFee`、`carColor`、`licensePlate`、`estFee` |
| 6 | 司机接驾中，大于 5 分钟 | 过程 | `licensePlate`、`carColor`、`carModel`、`progressPercent`、`nodeIcons`、`aboveIcon`、`tips` | `prepaidFee`、`estPickupArrivalTime`、`distanceToPickup`、`estFee` |
| 7 | 司机接驾中，小于 5 分钟 | 过程 | `licensePlate`、`noticeImgId`、`carModel`、`carColor`、`tips` | `prepaidFee`、`estPickupArrivalTime`、`distanceToPickup`、`estFee` |
| 8 | 司机到达上车点 | 过程 | `licensePlate`、`noticeImgId`、`carModel`、`carColor` | `prepaidFee`、`estDestArrivalTime`、`estFee` |
| 9 | 前往目的地中 | 过程 | `licensePlate`、`carModel`、`carColor`、`progressPercent`、`nodeIcons`、`aboveIcon`、`tips` | `prepaidFee`、`estDestArrivalTime`、`estFee` |
| 10 | 即将到达 | 过程 | `licensePlate`、`carModel`、`carColor`、`progressPercent`、`nodeIcons`、`aboveIcon`、`tips` | `prepaidFee`、`estDestArrivalTime`、`distanceToDest`、`estFee` |
| 11 | 待支付 | 过程 | `noticeImgId`、`tips`、`totalDistance`、`totalDuration` | `actualFee` |
| 12 | 待支付-免密支付 | 过程 | `noticeImgId`、`tips`、`totalDuration`、`totalDistance` | `estDeductionTime`、`actualFee` |
| 13 | 已支付 | 结束 | `noticeImgId`、`tips`、`totalDuration`、`totalDistance`、`actualFee` | 无 |
| 14 | 已支付-预付 | 过程或结束 | `noticeImgId`、`tips`、`totalDuration`、`totalDistance`、`supplementaryFee` | `actualFee` |
| 15 | 订单已取消 | 过程或结束 | `cancelTime`、`noticeImgId`、`cancelReason`、`cancelConsumption` | `cancelFee`、`prepaidFee`、`estFee` |
| 16 | 取消费待支付 | 过程 | `cancelTime`、`noticeImgId`、`licensePlate`、`carModel`、`carColor` | `cancelFee` |
| 17 | 支付失败 | 过程 | `noticeImgId`、`totalDuration`、`totalDistance` | `actualFee` |

原表状态 8、9 将 `destination` 同时列为必填和可选，本文保留必填要求并移除重复可选项，实际请求只传一个该字段。

### 状态与资源差异

- 首次推送使用符合真实业务的起始节点 1 或 2，并满足所选 code 来源的激活前提；3、4 虽然是重新呼叫，也不能据此当成首次激活状态。
- 状态 14：`supplementaryFee=0` 需要补缴，为过程节点；`supplementaryFee=1` 不需要补缴，为结束节点。不能仅因名称含“已支付”就关闭事件。
- 状态 15：资料明确它可为过程或结束节点，但未提供判定条件。`cancelConsumption` 的费用含义已明确，不能进一步擅自将其取值映射为节点类型；需核对目标模板后决定是否结束或继续更新。
- 状态 13 为结束节点；状态 16、17 仍是过程节点。结束后停止更新同一事件，不按编号顺序依次推送。
- 状态 5、6、9、10 必填 `progressPercent`、`nodeIcons`、`aboveIcon`，其字段清单未列出 `noticeImgId`；其他状态要求托管图片 `noticeImgId`。两类资源不能互相替代，也不能把全部资源字段无差别加入各状态。
- `estWaitTime` 在状态 1 必填，而 `vehicleTypeCount` 可选；状态 2～4 则相反。状态 13 的 `actualFee` 必填，状态 11、12、14、17 可选；状态 17 未列出 `tips`，不能照搬待支付请求。

完整状态跳转关系、状态 15 的条件、恰好 5 分钟的归类、排队进度格式、图标数量与点亮映射、事件有效期及刷新限制仍需核对。不能仅凭节点类型认定任意状态间都可跳转，也不能用 code 激活期限代替事件有效期。

## 请求体示例：呼叫车辆中（status=1）

以下为完整请求 body，发送地址及 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。所有尖括号内容须替换为真实数据，`orderTime` 占位字符串必须整体替换为不带引号的秒级数字。示例以业务按钮取得的 code 为例，须在获取后 24 小时内首次激活；选择支付订单号路径时，按该路径的激活前提处理。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10021",
  "subSceneId": "100210001",
  "code": "<本次打车业务按钮取得的有效code>",
  "content": {
    "status": 1,
    "pickupLocation": "<实际上车点>",
    "destination": "<实际目的地>",
    "orderTime": "<实际下单时间的秒级时间戳，发送时替换为数字>",
    "noticeImgId": "<有效的托管图片SKUId>",
    "estWaitTime": "3分钟",
    "vehicleTypeCount": "3种车型",
    "clickAction": {
      "type": 0
    },
    "button": {
      "type": 0,
      "text": "查看行程"
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "查看行程"
      }
    ]
  }
}
```

预计等待时间和车型数量只是展示示例，实际发送时按当前业务数据填写。`vehicleTypeCount`、`button`、`appendButtons` 可省略；单个留存页按钮也必须用数组。`type=0` 打开本元服务首页，按钮文本不会自动实现行程详情跳转，需要自定义页或业务参数时按实际页面契约配置。

## 点击参数与发送前核对

资料引用的“按钮传参 sheet”未单独提供；示例沿用现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，目标打车模板另有要求时以该模板为准。

每次发送按目标状态校验公共必填与额外必填字段，再选择对应可选项，不能只发送变化字段。核对字符串长度、数值范围、秒级时间戳、资源类型以及整个消息体不超过 4096Bytes；同一事件更新沿用相同 code。

示例未实际发送验证。`82600010` 检查必填集合，`82600011` 检查字段类型、格式和枚举，`82600012` 检查状态变化及结束条件，`82600014` 检查托管图片资源；详见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。
