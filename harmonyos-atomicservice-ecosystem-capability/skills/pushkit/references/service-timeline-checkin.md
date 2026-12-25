# 打卡路线服务动态参数配置

适用于 `sceneId="10022"`、`subSceneId="100220001"`。本文根据用户提供的字段定义和状态参数表整理发送请求中的 `content`；外层参数、JWT 鉴权和响应处理见 [服务动态推送接口](service-timeline-send.md)。

## 场景与适用范围

场景为“打卡”，子场景为“打卡路线”，适用类目为旅游-旅游/行程助手/旅游攻略/行程记录。按 [场景清单](service-timeline-scenes.md) 使用当前元服务的华为支付订单号 `sysTransOrderNo` 作为 code，不套用其他场景的前端按钮取 code 路径。

## 字段定义

长度与取值范围沿用用户提供资料，“未注明”不表示无限制。字段是否必填按下方状态表和资料缺项说明判断，不能将全量定义等同于全部必填。

| 字段 | 类型 | 长度或取值范围 | 含义与示例 |
| --- | --- | --- | --- |
| `status` | int | 1、2 | 1 打卡中；2 打卡结束 |
| `expireTime` | int | 未注明 | 失效时长，单位为分钟；如 `60` 表示 60 分钟，超过后事件结束且不再接收更新 |
| `estTime` | string | 16 | 预计时间，如“6小时” |
| `nodeNames` | array | 2～5 项 | 节点名数组，如 `["检票口", "观光车中心", "黄洋界"]` |
| `progressDesc` | string | 16 | 进度描述；原表样例为 `46058`，未解释具体格式，不推断为时间戳、日期或数值枚举 |
| `reminder` | string | 256 | 温馨提示，如“注意脚下安全” |
| `entranceAddress` | string | 256 | 入场地址，如“井冈山” |
| `titleDesc` | string | 256 | 标题描述，如“井冈山必游路线打卡” |
| `checkedLocation` | string | 256 | 已打卡地点文本，如“检票口,观光车中心,黄洋界”；类型为字符串，不是数组 |
| `progressPercent` | int | 0～100 | 进度值，如数字 `40`，不传字符串 `40%` |
| `nodeIcons` | array | 2～5 项 | 节点图标数组，如 `["icon_1.png", "icon_2.png", "icon_3.png"]` |
| `clickAction` | ClickAction | 未注明 | 卡片点击事件 |
| `button` | ClickAction | 未注明 | 卡片右上角按钮点击事件 |
| `appendButtons` | List<ClickAction> | 未注明 | 留存页底部按钮点击事件列表，JSON 中使用数组 |

`expireTime` 是分钟时长，不是秒级/毫秒时间戳；资料中的 60 仅为示例，不代表默认有效期。资料未说明省略后的行为、允许范围或计时起点，不能将它们自行写成接口约定，也不能在事件过期后通过修改该值继续刷新。

`nodeNames`、`nodeIcons` 的 2～5 指数组项数，`progressPercent` 的 0～100 指数值范围，不是字符串长度。`nodeNames` 省略时不校验项数，传入时必须满足 2～5 项；`nodeIcons` 两个状态均必填。

本表未给出节点图标尺寸、包内路径、点亮命名规则及其与节点名的映射约束，不能直接套用打车场景的图标规范。实际接入时核对打卡模板的资源要求，示例文件名不代表工程已具备对应资源。

## 各状态参数要求

两种状态的业务必填字段相同：`reminder`、`checkedLocation`、`titleDesc`、`progressPercent`、`nodeIcons`；可选字段相同：`nodeNames`、`entranceAddress`、`progressDesc`、`estTime`。

| status | 状态描述 | 节点类型 | 必填字段 | 可选字段 |
| --- | --- | --- | --- | --- |
| 1 | 打卡中 | 起始或中间节点 | `status`、`reminder`、`checkedLocation`、`titleDesc`、`progressPercent`、`nodeIcons` | `nodeNames`、`entranceAddress`、`progressDesc`、`estTime` |
| 2 | 打卡结束 | 结束节点 | `status`、`reminder`、`checkedLocation`、`titleDesc`、`progressPercent`、`nodeIcons` | `nodeNames`、`entranceAddress`、`progressDesc`、`estTime` |

原状态表未在必填列表重复列出 `status`，但字段定义以该参数区分打卡中和结束，因此请求仍携带相应状态标识。`expireTime`、`clickAction`、`button`、`appendButtons` 出现在全量定义中，却未列入两个状态的必填/可选清单；这些字段的状态适用性和必填性需进一步核对，不默认必填或随意加入示例。

首次推送必须使用 1“打卡中”，并满足 code 激活条件；同一事件后续打卡进度更新仍可使用状态 1。业务结束时发送 2“打卡结束”，结束或过期后停止更新该事件。资料未要求状态 2 的 `progressPercent` 必须为 100，不能为提前结束的行程伪造已完成进度。

## 请求体示例：打卡中（status=1）

以下按已提供状态表展示完整请求 body，包括必填字段和可选节点名、地址、预计时间。所有尖括号内容须替换；图标文件名、进度和节点内容为示范值，需与实际路线及工程资源一致。发送地址及 JWT 请求头见 [发送接口](service-timeline-send.md#请求地址与鉴权)。

```json
{
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<目标用户openID>",
  "sceneId": "10022",
  "subSceneId": "100220001",
  "code": "<当前元服务的华为支付订单号sysTransOrderNo>",
  "content": {
    "status": 1,
    "reminder": "注意脚下安全",
    "checkedLocation": "检票口",
    "titleDesc": "井冈山必游路线打卡",
    "progressPercent": 40,
    "nodeIcons": [
      "icon_1.png",
      "icon_2.png",
      "icon_3.png"
    ],
    "nodeNames": [
      "检票口",
      "观光车中心",
      "黄洋界"
    ],
    "entranceAddress": "井冈山",
    "estTime": "6小时"
  }
}
```

此示例不携带状态适用性尚未明确的 `expireTime` 和点击字段，不能据此认定平台允许省略或提供默认值。正式发送前需补齐相关规则；确认需设置 `expireTime` 后，使用符合业务和模板要求的分钟整数，不照抄固定示例时长。

## 发送前核对

核对目标状态的完整必填集合、字符串长度、数组项数、进度数值及资源文件。`checkedLocation` 保持字符串，`nodeNames`、`nodeIcons` 保持数组；更新同一事件沿用相同 code，不能只发送变化字段。

点击字段若需要接入，先核对目标打卡模板，再参考现有 [ClickAction 公共结构](service-timeline-food.md#clickaction-公共结构)，不凭其他场景的状态表认定其必填性。事件期限和刷新限制需按打卡场景核对，不能以 code 首次激活期限替代。

本示例未实际发送验证。确认全量消息体不超过 4096Bytes；`82600010` 检查必填字段，`82600011` 检查类型、长度、数组项数和进度范围，`82600012` 检查状态变化，`82600016` 检查事件是否过期；详见 [业务响应码与排查](service-timeline-send.md#业务响应码与排查)。
