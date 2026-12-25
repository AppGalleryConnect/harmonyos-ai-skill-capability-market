# 消息发送侧与端云联调

## 选择发送方式

| 类型 | 发送方式 | 前置 |
| --- | --- | --- |
| 服务通知 | HarmonyOS开发者中心 自助测试 | 获批模板、当前元服务 openID、真机逐模板 accept 及真实模板参数 |
| 服务通知 | 既有服务端或官方 Java Demo | 同项目服务账号、有效鉴权、上述账号与模板条件 |
| 服务动态 | 服务端 REST / 已授权的 Postman 测试 | 场景权益、场景字段、有效业务 code、openID 与服务账号鉴权 |

只询问尚未明确的方式和条件。发送通知或激活/更新卡片是实际外部动作，执行测试前取得用户明确授权的目标和内容。不自动向生产账号批量发送。

## 服务账号鉴权

服务账号私钥只在受保护的服务端或本机临时调试环境读取，不粘贴到对话，不进入元服务代码、日志或版本库。账号必须对应当前 HarmonyOS开发者中心 项目，不能从客户端登录 code 派生服务账号令牌。

资料采用服务账号 JSON：key_id 对应 JWT Header.kid，sub_account 对应 Payload.iss，private_key 为 RSA-PSS 私钥，project_id 与发送 URL 项目一致。JWT 使用 PS256 和 Base64URL，不能用 RS256 或普通 Base64 替代；aud 为 https://oauth-login.cloud.huawei.com/oauth2/v3/token，iat/exp 按秒计时并遵循官方有效期。校验服务端时钟，过期前刷新，不在错误响应中返回令牌。

生成令牌时依次读取[JWT 字段映射与签名步骤](jwt-generation.md)及[完整 Java 代码、依赖和运行命令](../examples/java-jwt.md)。需要官方发送工程时，按[Push Kit 服务通知 Java Demo](java-server-demo.md)下载、配置并运行；不混用账号服务 Demo。用户只需要端侧接入时仅交代后端所需条件，不擅自搭建后台或创建密钥。

## 发送参数核对

- 服务通知按[官方订阅消息发送接口](https://developer.huawei.com/consumer/cn/doc/atomic-guides/push-as-send-sub-noti)确认当前请求字段，不把服务动态 content 当通知模板参数。
- projectId、appId、templateId、目标 openID 均属于本次工程/账号，模板参数类型、格式和键名严格对齐获批模板。
- 服务动态按[服务动态契约](service-dynamics.md)传 sceneId/subSceneId、业务 code 和当前状态 content，不向它传通知模板 ID。
- 使用图片或跳转参数时核验资源托管和业务页面映射，不将示例图片或 URL 视为已部署资源。

## 服务通知发送示例

Java Demo 与既有服务端均使用下面的服务通知接口；本机手动联调可用 Postman。占位值全部替换，发送前核对逐模板授权。

```http
POST https://push-api.cloud.huawei.com/v1/<PROJECT_ID>/service_notification/send
Content-Type: application/json
Authorization: Bearer <SERVICE_ACCOUNT_JWT>
```

```json
{
  "msgId": "<本次消息唯一ID>",
  "appId": "<当前元服务APP_ID>",
  "toOpenId": "<真实已订阅账号openID>",
  "templateId": "<已获批并获用户同意的模板ID>",
  "templateParams": {
    "thing_0": "<该模板参数的真实值>"
  }
}
```

`thing_0` 仅展示结构，必须按获批模板替换全部键和值，不能遗漏勾选参数。一次性订阅受授权次数限制；长期订阅按模板允许的周期和频次发送。生成 JWT 不消耗订阅授权，也不会发送通知。

需要点击消息跳转时，核对[官方订阅消息发送说明](https://developer.huawei.com/consumer/cn/doc/atomic-guides/push-as-send-sub-noti)的 ASCF 启动参数：服务通知使用 `clickAction.actionType`，服务动态使用模板中的 `ClickAction.type`，两者不能直接互换。

```json
{
  "clickAction": {
    "actionType": 0,
    "data": {
      "ascfPara": {
        "path": "pages/index?key1=value1&key2=value2"
      }
    }
  }
}
```

将此结构作为请求的可选点击配置，替换成当前工程已注册页面及真实参数；它不是完整发送请求。原生 ASCF 在既有 App/页面生命周期接收 `path`、`query`；Taro、uni-app 在各自源码中使用已有启动/页面参数入口，分别验证冷启动和前台/后台恢复，不修改框架生成的 UIAbility。

## HarmonyOS开发者中心 服务通知自助测试

进入 [HarmonyOS开发者中心](https://developer.huawei.com/consumer/cn/hdc-console#/home/)的“应用管理”，选择与当前工程 appId 对应的元服务，在左侧导航选择“服务分发增长 → 服务通知 → 自助测试”，填写获批模板、真实目标 openID 和模板参数。确认真机已同意本次模板，取得本次测试授权后执行；此方式无需另建业务后台，也不无条件要求开发者准备服务账号私钥。

## 排障与结果

先区分账号与鉴权、项目归属、模板/权益、业务参数、设备环境，再根据原始脱敏错误修复。令牌生成成功不是发送成功，发送受理也不是收到成功；收到后核对显示内容及状态更新，未见真机证据时保留未验证结论。
