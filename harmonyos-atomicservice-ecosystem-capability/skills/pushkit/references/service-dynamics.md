# 服务动态的场景与状态

## 场景准备

确认企业账号或团队、服务动态权益及真实业务场景。HarmonyOS开发者中心 中进入目标项目/元服务，在项目设置的开放能力管理中申请服务动态；带图卡片额外核查图片资源托管，具体入口以当前页面为准。

按[官方场景模板](https://developer.huawei.com/consumer/cn/doc/doccenter-atomic-service/push-as-timeline#section442012142311)选择场景，记录 sceneId、subSceneId、允许的 code 来源、初始化状态、后续状态、必填字段、事件有效期及终态。不能只替换示例 ID 就复用其他场景的请求体，也不从数字大小推断状态顺序。

## 场景参数与发送资料

- 按[场景清单与 code 来源](service-timeline-scenes.md)选择业务场景，再读取对应参数表；本包收录外卖、酒店民宿、取号排队、景区预约、演出提醒、景区小交通、打车出行、打卡和预约参观。
- 发送前读取[完整请求、响应与错误码](service-timeline-send.md)，包括[制作中和待支付请求体](service-timeline-send.md#请求体示例)。外卖先核对[自取/配送状态表与 ClickAction](service-timeline-food.md)，不能把制作中用作首次激活。
- 需要服务账号鉴权时读取[JWT 生成步骤](jwt-generation.md)及[Java 示例与运行](../examples/java-jwt.md)。这些服务端内容由三种客户端场景共用，私钥和 JWT 不进入客户端。

## code 获取

| 来源 | 约束 |
| --- | --- |
| 华为支付订单号 | 当前元服务支付所得 sysTransOrderNo；商户 mercOrderNo 只用于相关业务查询，不能当作动态 code |
| 场景化按钮 | 仅在模板允许该来源且设备/基础库支持时使用；ASCF 按钮 open-type 为 liveActivity，activity-type 为 subSceneId，成功事件 evt.detail.code 非空才可用 |

按钮能力需核对实际系统、基础库及框架适配；不能把原生 ArkTS 的 OpenType 枚举复制到 ASCF，也不使用 requestSubscribeMessage 代替服务动态授权按钮。Taro、uni-app 分别在框架源码中实现，确认转译和事件结果；未支持时明确缺口。

code 仅表示本次服务进程的授权或身份，不代表卡片已激活。初始化和更新沿用同一 code，不能改用登录 code、手机号授权 code、Push Token 或通知模板 ID。

## 激活与更新

1. 支付路径在支付完成后使用 sysTransOrderNo 及模板允许的起始状态首次发送。
2. 按钮路径取得 code 后 24 小时内首次激活；此期限只约束按钮首次激活，不是所有场景的更新有效期。
3. 激活后按照子场景事件有效期和状态转移更新，结束状态或超期后不继续假定可更新。
4. 校验 content 的字段类型、长度、必填性和图片资源，不能随意添加状态或按钮参数。

## 服务端请求

```http
POST https://push-api.cloud.huawei.com/v1/<projectId>/service_timeline/send
Content-Type: application/json
Authorization: Bearer <有效服务账号JWT>
```

| 字段 | 来源与校验 |
| --- | --- |
| toOpenId | 当前目标账号登录返回的 openID 原值 |
| appId | 当前元服务真实 APP ID |
| sceneId / subSceneId | 已获批场景及子场景的配对配置 |
| code | 当前业务的 sysTransOrderNo 或场景按钮 code |
| content | 当前场景/状态要求的实际业务字段 |

序列化请求体按 UTF-8 字节数核对，服务动态消息体上限为 4096Bytes；具体字段、响应及错误码按[官方发送接口](https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/push-api-service-timeline-send)核实。具体成功/失败响应及 HTTP、业务响应码见[发送接口排查](service-timeline-send.md#响应参数与示例)，不能编造通用 content。

验证时分别检查 code 获取、首次激活、合法状态更新、终态及过期处理。接口受理不等于真机卡片已显示。
