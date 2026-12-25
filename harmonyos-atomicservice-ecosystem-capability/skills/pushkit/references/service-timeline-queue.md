# 取号排队服务动态参数配置

在 `sceneId="10005"` 时读取本文件，并按 `subSceneId` 选择对应参数。不同子场景的字段、状态与必填规则分别维护，不能共享一份配置或只替换子场景 ID。外层参数、鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与子场景

| sceneId | subSceneId | 子场景 | Code 获取方式 | 参数配置状态 |
| --- | --- | --- | --- | --- |
| `10005` | `100050001` | [排队取号](#排队取号100050001) | 华为支付订单号或前端场景化 button | 已收录字段、7 个状态及请求示例 |
| `10005` | `100050002` | [挂号就诊](#挂号就诊100050002) | 华为支付订单号或前端场景化 button | 已收录字段、7 个状态及请求示例 |
| `10005` | `100050003` | [排队就餐](#排队就餐100050003) | 华为支付订单号或前端场景化 button | 已收录字段、6 个状态及请求示例 |

已明确的子场景及 code 来源沿用 [场景清单](service-timeline-scenes.md)。用户说明取号排队共有四个子场景，第四个的 ID、名称与参数尚未提供，暂不填入推测值；取得资料后补充目录和独立参数配置。

选择尚未收录参数的子场景时，先补齐其字段与状态表，不把下面的 `100050001` 规则用于挂号就诊、排队就餐或第四个子场景。

## 排队取号（100050001）

以下字段、状态参数和请求示例仅适用于 `sceneId="10005"`、`subSceneId="100050001"`，依据用户此次按子场景提供的两张表整理。字段说明中的医院、餐厅名称仅为字段值示例，不表示此配置可用于其他子场景。

### 字段定义

下表的长度列沿用提供资料中的限制；“未注明”不表示无限制。必填性以随后各状态参数表为准。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前状态；1 待取号、2 已取号、3 已叫号、4 已完成、5 已过号、6 已取消、7 取号提醒 |
| `appointmentStartTime` | long | 未注明 | 预约前往取号的开始时间，秒级时间戳，如 `1716867321` |
| `appointmentEndTime` | long | 未注明 | 预约前往取号的结束时间，秒级时间戳，如 `1716867321` |
| `merchantName` | String | 64 | 餐厅、医院、银行网点等名称，如“XX银行XX支行”“XXX医院”“XX饭店” |
| `merchantAddress` | String | 64 | 地址，如“xxx市xxx路xxx号” |
| `serviceType` | String | 32 | 业务类型，如银行的“个人现金/贷款业务”、餐厅的“就餐” |
| `queueNumber` | String | 16 | 用户的排队号，如 `5`、`B1`；即使仅含数字也按字符串传入 |
| `currentCallNumber` | String | 16 | 当前叫号，如 `22`、`A22`，不替代用户的 `queueNumber` |
| `waitingCount` | Integer | 未注明 | 等待人数，如 `3`、`23`、`103` |
| `waitingTime` | String | 32 | 预计等待时间，如 `53min`、`1h30min`、`20~30min` |
| `counter` | String | 16 | 受理窗口，如 `3`、`A`、`A3` |
| `availableCounters` | String | 16 | 可办理该业务的窗口，如 `A1、A2、A3`；字段类型为字符串，不是数组 |
| `reminder` | String | 128 | 仅用于已过号时的温馨提示，如“您已过号，请重新取号” |
| `merchantImg` | String | 128 | 图片 SKUId，联系运营托管图片后取得，如 `Image_001`；不是外卖的 `productImg` |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

字段定义表列出状态 1～6，后补的子场景状态表还定义了 7“取号提醒”，因此上方枚举一并收录状态 7。预约起止时间均为秒级时间戳；示例值只说明格式，不作为实际预约配置。不要从外卖模板复制商家名称长度或图片字段：此处 `merchantName` 长度限制为 64，图片字段为 `merchantImg`。

### 各状态参数要求

本子场景每次发送均必填以下公共字段：`status`、`merchantName`、`merchantImg`、`clickAction`。

下表“额外必填字段”必须与公共字段一起发送；“公共字段”只是文档简写，不是实际 JSON 字段。所有状态都要求 `merchantImg`，接入前需准备图片资源托管及有效 SKUId。

| status | 状态描述 | 状态节点类型 | 额外必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1 | 待取号 | 起始节点 | `appointmentStartTime`、`appointmentEndTime` | `merchantAddress`、`button`、`appendButtons` | 可作为首次推送状态 |
| 7 | 取号提醒 | 过程节点 | `appointmentStartTime`、`appointmentEndTime` | `merchantAddress`、`button`、`appendButtons` | 不能作为首次推送状态 |
| 2 | 已取号 | 起始节点或过程节点 | `queueNumber`、`serviceType` | `waitingCount`、`waitingTime`、`merchantAddress`、`currentCallNumber`、`availableCounters`、`button`、`appendButtons` | 可作为首次推送或已激活事件的过程状态 |
| 3 | 已叫号 | 过程节点 | `queueNumber`、`serviceType` | `counter`、`merchantAddress`、`button`、`appendButtons` | 按实际叫号情况更新 |
| 4 | 已完成 | 结束节点 | `queueNumber`、`serviceType` | `counter`、`merchantAddress`、`button`、`appendButtons` | 完成后必须推送该结束状态 |
| 5 | 已过号 | 结束节点 | `reminder`、`queueNumber`、`serviceType` | `merchantAddress`、`button`、`appendButtons` | 过号后必须推送该结束状态 |
| 6 | 已取消 | 结束节点 | `appointmentStartTime`、`appointmentEndTime` | `merchantAddress`、`button`、`appendButtons` | 取消后必须推送该结束状态 |

首次推送必须采用起始节点，即符合实际业务的 1 或 2；状态 2 同时支持作为过程节点。4、5、6 为结束节点，发送对应结束状态后不继续更新该事件。状态数字不是执行顺序，不能因为 7 的值较大就将“取号提醒”放在结束之后。

所提供的表格未给出所有合法状态跳转关系、事件有效期及刷新次数上限，不能据此允许任意跳转、回退或编造期限。code 的首次激活约束与事件更新有效期分别按 [服务动态接入流程](service-dynamics.md) 和目标子场景规则核对。

### 请求体示例：已取号（status=2）

以下为“排队取号”（`sceneId="10005"`、`subSceneId="100050001"`）的完整请求 body，按上述参数表组装。适用于用户已实际取得排队号的业务状态；首次发送时还需满足所选 code 来源的激活条件。发送地址及 JWT 请求头见 [服务动态推送接口](service-timeline-send.md#请求地址与鉴权)。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10005",
  "subSceneId": "100050001",
  "code": "<本次服务进程的有效code>",
  "content": {
    "status": 2,
    "merchantName": "XX银行XX支行",
    "merchantImg": "Image_001",
    "queueNumber": "A025",
    "serviceType": "个人现金业务",
    "waitingCount": 3,
    "waitingTime": "20~30min",
    "merchantAddress": "XX市XX路XX号",
    "currentCallNumber": "A022",
    "availableCounters": "A1、A2、A3",
    "clickAction": {
      "type": 0,
      "data": {
        "queueRecordId": "queue_example_001"
      }
    },
    "button": {
      "type": 0,
      "text": "查看排队",
      "data": {
        "queueRecordId": "queue_example_001"
      }
    },
    "appendButtons": [
      {
        "type": 0,
        "text": "查看排队",
        "data": {
          "queueRecordId": "queue_example_001"
        }
      }
    ]
  }
}
```

- 替换 `appId`、`toOpenId` 和 `code` 中的占位值；`code` 使用当前元服务的华为支付订单号或该子场景按钮取得的有效授权码，同一事件后续更新保持一致。
- 商家、地址、排队号及等待情况替换为真实业务数据；`Image_001` 仅为示例，必须替换为已托管且有效的图片 SKUId。
- 当前状态的必填字段为 `status`、`merchantName`、`merchantImg`、`clickAction`、`queueNumber`、`serviceType`；其余展示字段和按钮为可选，可按业务需要省略。
- 点击配置示范打开本元服务首页（`type=0`）并传递数据。`queueRecordId` 是示例自定义业务键，不是平台要求的固定字段；需由元服务按已有契约处理，传入该键不会自动打开排队详情页。自定义页跳转按 ClickAction 规范另行配置。
- 本示例按提供的字段表编写，未实际发送验证；不能只修改 `status` 就用于其他状态，切换状态时需重新按对应行核对必填及可选字段。

### 点击参数与发送前核对

提供资料将三类点击字段指向“按钮传参 sheet”，未附该 sheet 的独立内容。现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构) 可作为核对入口；若目标取号模板另有按钮规范，以该模板为准，不自行增加按钮字段或动作类型。

发送前按目标状态检查公共必填和额外必填字段，核对字符串长度、数字类型、时间戳单位和图片资源，再通过 [发送接口](service-timeline-send.md) 组装外层请求。不要把全量字段表视为任意状态都可传的字段集合，也不能只发变化字段而省略当前状态必填项。

若出现 `82600010`，优先检查目标状态的必填字段；`82600011` 检查字段格式；`82600012` 检查状态变化；`82600014` 检查 `merchantImg` 对应资源。具体处理见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。

## 挂号就诊（100050002）

以下仅适用于 `sceneId="10005"`、`subSceneId="100050002"`，根据用户提供的挂号就诊字段表整理。不得复用上方 `100050001` 的状态编号、字段长度或必填规则。

### 状态枚举

| status | 状态描述 |
| --- | --- |
| 1 | 待取号 |
| 2 | 可取号 |
| 3 | 已取号 |
| 4 | 已叫号 |
| 5 | 已完成 |
| 6 | 已过号 |
| 7 | 已取消 |

例如本子场景的 2 是“可取号”、3 是“已取号”、7 是“已取消”，与排队取号子场景含义不同。节点类型及字段要求见下方状态参数表，不能按编号推断允许的状态跳转。

### 字段定义

长度限制沿用所提供资料，“未注明”不表示无限制；全量字段定义不等同于每个状态均必填或可传。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前就诊状态，取值见本子场景状态枚举 |
| `startTime` | long | 未注明 | 预约就诊开始时间，秒级时间戳 |
| `endTime` | long | 未注明 | 预约就诊结束时间，秒级时间戳 |
| `clinicLocation` | String | 32 | 科室地址，如“急诊楼二层” |
| `hospitalName` | String | 32 | 医院名称，如“北京大学第一医院” |
| `clinicName` | String | 32 | 科室名称，如“消化内科门诊” |
| `doctorName` | String | 16 | 医生名称，如“张三” |
| `waitingCount` | int | 未注明 | 等待人数，如数字 `6` |
| `clinicRoom` | String | 16 | 就诊诊室，如“3诊室” |
| `queueNumber` | String | 8 | 排队号，如 `A30`，即使仅含数字也按字符串传入 |
| `reminder` | String | 64 | 温馨提示，如“您已过号，请重新取号” |
| `noticeImgId` | string | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`startTime`、`endTime` 实际发送时使用不带引号的 JSON 数字，按真实就诊预约转换为秒级时间戳，不复制固定示例时间或发送毫秒时间戳。后续请求示例若使用时间占位提示，发送前须整体替换为数字。

本子场景的时间字段为 `startTime`、`endTime`，图片字段为 `noticeImgId`，不能套用排队取号的 `appointmentStartTime`、`appointmentEndTime`、`merchantImg`。`queueNumber` 长度限制为 8，`reminder` 为 64，分别不同于排队取号的 16 和 128；`reminder` 在本子场景状态 6“已过号”时必填。

### 各状态参数要求

所有状态的公共必填字段为 `status`、`hospitalName`、`noticeImgId`、`clickAction`。每次发送须同时提供公共必填字段及对应行的额外必填字段；可选字段按当前状态选择。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 待取号 | 起始节点 | `startTime`、`endTime` | `clinicName`、`doctorName`、`button`、`appendButtons` | 首次推送从此起始节点开始 |
| 2 | 可取号 | 过程节点 | `startTime`、`endTime` | `clinicName`、`clinicLocation`、`doctorName`、`button`、`appendButtons` | — |
| 3 | 已取号 | 过程节点 | `startTime`、`endTime`、`queueNumber` | `clinicName`、`clinicLocation`、`doctorName`、`waitingCount`、`button`、`appendButtons` | 不能用于首次激活 |
| 4 | 已叫号 | 过程节点 | `queueNumber`、`clinicRoom` | `clinicName`、`clinicLocation`、`doctorName`、`button`、`appendButtons` | — |
| 5 | 已完成 | 结束节点 | `queueNumber`、`clinicRoom` | `clinicName`、`clinicLocation`、`doctorName`、`button`、`appendButtons` | 完成后必须推送此结束状态 |
| 6 | 已过号 | 结束节点 | `reminder`、`queueNumber`、`startTime`、`endTime` | `clinicName`、`clinicLocation`、`doctorName`、`button`、`appendButtons` | 过号后必须推送此结束状态 |
| 7 | 已取消 | 结束节点 | `startTime`、`endTime` | `clinicName`、`doctorName`、`button`、`appendButtons` | 取消后必须推送此结束状态 |

本子场景仅状态 1 是起始节点，状态 5、6、7 是结束节点；发送对应业务的结束状态后不能继续更新同一事件。状态 1、7 的可选字段不包含 `clinicLocation`；状态 4、5 不要求 `startTime`、`endTime`，但必须提供 `clinicRoom`；`waitingCount` 仅列为状态 3 的可选字段。不能直接修改排队取号示例的 `subSceneId` 后发送，也不能将其 `status=2` 用作挂号就诊的已取号状态。

所提供资料未列出完整合法跳转关系、事件有效期和刷新限制，接入时按目标子场景核对，不自行假定必须依次遍历所有编号。

### 请求体示例：待取号（status=1）

用于首次激活的请求体如下。接口地址、JWT 请求头及响应处理见 [发送接口](service-timeline-send.md)。时间占位字符串仅用于说明，实际发送前须替换为真实预约时间的秒级时间戳数字，去掉引号。

```json
{
  "appId": "<元服务的APP ID>",
  "toOpenId": "<接收用户的openID>",
  "sceneId": "10005",
  "subSceneId": "100050002",
  "code": "<当前事件的有效code>",
  "content": {
    "status": 1,
    "startTime": "<实际预约就诊开始时间的秒级时间戳，发送时替换为数字>",
    "endTime": "<实际预约就诊结束时间的秒级时间戳，发送时替换为数字>",
    "hospitalName": "示例医院",
    "noticeImgId": "<已托管的图片SKUId>",
    "clinicName": "消化内科门诊",
    "doctorName": "张三",
    "clickAction": {
      "type": 0
    }
  }
}
```

替换账号、图片及预约数据等占位值；`code` 使用当前元服务的华为支付订单号或该子场景按钮获取的有效授权码，并满足主流程的激活条件。`clinicName`、`doctorName` 为可选字段，可省略。`clickAction.type=0` 表示打开本元服务首页；需要自定义页面时按 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构) 配置。添加 `appendButtons` 时使用数组。

本示例未实际发送验证。后续更新保持同一事件的 `code`，按目标状态重新组装全部必填字段，不能只修改 `status` 或只发送变化字段。

按 [服务动态接入流程](service-dynamics.md) 核对权益、code 来源及激活前提，只补问缺失信息，不以排队取号参数填补就诊模板的缺项。

## 排队就餐（100050003）

以下仅适用于 `sceneId="10005"`、`subSceneId="100050003"`，根据用户提供的排队就餐字段表整理。字段和状态独立于排队取号、挂号就诊子场景。

### 状态枚举

| status | 状态描述 |
| --- | --- |
| 1 | 排队中 |
| 2 | 即将到号 |
| 3 | 已叫号 |
| 4 | 已就餐 |
| 5 | 已过号 |
| 6 | 已取消 |

原字段描述中的“待取号”不是本子场景的状态名称，`status=1` 按所提供枚举使用“排队中”。节点类型及各状态字段要求见下表，不按编号推断合法跳转关系。

### 字段定义

长度限制沿用提供资料，“未注明”不表示无限制；字段定义不等同于每个状态均必填或可传。

| 字段 | 类型 | 长度限制 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 未注明 | 当前就餐排队状态，取值见本子场景状态枚举 |
| `currentNumber` | String | 8 | 当前叫号，如 `A29` |
| `queueNumber` | String | 8 | 用户排队号，如 `A35`，不等同于当前叫号 |
| `waitingTableCount` | int | 未注明 | 等待桌数，单位为桌，如数字 `6` |
| `merchantName` | String | 32 | 商家名称，如“八合里牛肉火锅（华为店）” |
| `waitingTime` | int | 未注明 | 预计等待时长，单位为分钟，如数字 `30` |
| `tableType` | String | 8 | 排队桌型，如“大桌” |
| `cancelTime` | long | 未注明 | 取消时间，秒级时间戳 |
| `noticeImgId` | string | 128 | 图片 SKUId，联系运营托管图片取得 |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

本子场景的 `waitingTime` 是以分钟为单位的整数，不能沿用排队取号的字符串格式（如 `20~30min`）。等待桌数使用 `waitingTableCount`，当前叫号使用 `currentNumber`，图片使用 `noticeImgId`；不套用其他子场景的 `waitingCount`、`currentCallNumber` 或 `merchantImg`。`merchantName` 长度限制为 32，`queueNumber` 为 8。

`cancelTime` 实际发送时使用不带引号的 JSON 数字，取真实取消时间的秒级时间戳，不复制固定示例时间或使用毫秒时间戳。`currentNumber`、`queueNumber` 即使仅含数字也按字符串传入。

### 各状态参数要求

所有状态的公共必填字段为 `status`、`queueNumber`、`merchantName`、`noticeImgId`、`clickAction`。每次发送须同时提供公共必填字段及对应行的额外必填字段。

| status | 状态描述 | 节点类型 | 额外必填字段 | 可选字段 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 排队中 | 起始节点 | `waitingTableCount` | `tableType`、`waitingTime`、`currentNumber`、`button`、`appendButtons` | 首次推送从此起始节点开始 |
| 2 | 即将到号 | 过程节点 | `waitingTableCount` | `tableType`、`waitingTime`、`currentNumber`、`button`、`appendButtons` | — |
| 3 | 已叫号 | 过程节点 | `waitingTableCount` | `tableType`、`waitingTime`、`currentNumber`、`button`、`appendButtons` | — |
| 4 | 已就餐 | 结束节点 | 无 | `tableType`、`button`、`appendButtons` | 就餐后必须推送此结束状态 |
| 5 | 已过号 | 结束节点 | 无 | `tableType`、`currentNumber`、`button`、`appendButtons` | 过号后必须推送此结束状态 |
| 6 | 已取消 | 结束节点 | `cancelTime` | `tableType`、`currentNumber`、`button`、`appendButtons` | 取消后必须推送此结束状态 |

状态 1 是起始节点，状态 4、5、6 是结束节点；发送对应业务的结束状态后不能继续更新同一事件。`waitingTableCount` 在状态 1、2、3 必填，`waitingTime` 在这些状态可选，两者均未列入结束状态字段。状态 4 不列入 `currentNumber`，状态 6 必须提供真实取消时间 `cancelTime`。

所提供资料未列出完整合法跳转关系、事件有效期及刷新限制，接入时按本子场景核对，不假定必须依次遍历所有状态。

### 请求体示例：排队中（status=1）

以下请求体用于首次激活。外层请求、JWT 请求头及响应处理见 [发送接口](service-timeline-send.md)，code 来源及激活条件见 [服务动态接入流程](service-dynamics.md)。

```json
{
  "appId": "<元服务的APP ID>",
  "toOpenId": "<接收用户的openID>",
  "sceneId": "10005",
  "subSceneId": "100050003",
  "code": "<当前事件的有效code>",
  "content": {
    "status": 1,
    "waitingTableCount": 6,
    "queueNumber": "A35",
    "merchantName": "示例餐厅",
    "noticeImgId": "<已托管的图片SKUId>",
    "tableType": "大桌",
    "waitingTime": 30,
    "currentNumber": "A29",
    "clickAction": {
      "type": 0
    }
  }
}
```

替换账号、code、图片及实际排队数据。`waitingTableCount` 为整数桌数，`waitingTime` 为整数分钟数；`tableType`、`waitingTime`、`currentNumber` 为可选字段。`clickAction.type=0` 表示打开本元服务首页；自定义页面及按钮配置参考 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，`appendButtons` 使用数组。

本示例未实际发送验证。更新时保持同一事件的 `code`，按目标状态重新组装全部必填字段，不能只改 `status` 或只发送变化字段。取消时补充真实 `cancelTime` 秒级时间戳数字，并按状态 6 的字段表组装请求。
