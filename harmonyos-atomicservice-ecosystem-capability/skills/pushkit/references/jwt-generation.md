# 服务账号 JWT 生成

## 适用范围

原生 ASCF、Taro 和 uni-app 共用同一套服务端鉴权。客户端负责账号登录、订阅或取得服务动态 code；服务账号 JWT 在服务端或受保护的本机调试环境生成。它不是登录 code、Push Token、支付 orderStr，也不是元服务签名证书。

依据：[Push Kit 基于服务账号生成鉴权令牌及 Java 示例](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/push-jwt-token/)。需要实际运行时使用本包[Java 生成示例](../examples/java-jwt.md)；需要发送服务通知时另见[官方服务端 Demo 操作](java-server-demo.md)。

## 一、准备并核对服务账号 JSON

按[开发准备](workflow.md#13-服务账号密钥准备)在 API Console 创建服务账号密钥并下载 JSON。保存在服务端配置目录或本机仓库以外的受保护目录，不放入客户端资源、源码或聊天。核对 `project_id` 与 HarmonyOS开发者中心 当前元服务所属项目一致。

| JSON 字段 | 用途 | 处理方式 |
| --- | --- | --- |
| `project_id` | 发送 URL 的项目 ID | 与 HarmonyOS开发者中心 项目核对，不拿 APP ID 替代 |
| `key_id` | JWT Header 的 `kid` | 保留原值，须对应当前密钥 |
| `sub_account` | JWT Payload 的 `iss` | 使用服务账号标识，不使用用户 openID |
| `private_key` | 生成 PS256 签名 | 读取 PKCS#8 RSA PEM；JSON 解析后处理换行及 PEM 首尾标识 |
| `token_uri` | 文件中提供的令牌地址 | 本流程的 `aud` 固定为下方官方地址，不改成推送发送 URL |

密钥文件其余字段不必拼入 JWT。不能把示例星号、手工新建的随机私钥或其他项目的账号视为真实平台凭证。

## 二、构造 Header 与 Payload

```json
{
  "kid": "<服务账号key_id>",
  "typ": "JWT",
  "alg": "PS256"
}
```

```json
{
  "iss": "<服务账号sub_account>",
  "aud": "https://oauth-login.cloud.huawei.com/oauth2/v3/token",
  "iat": 0,
  "exp": 3600
}
```

上面的时间数字只解释差值，不可直接发送。运行时一次取得当前 UTC 秒级时间戳作为 `iat`，令 `exp = iat + 3600`；不要用毫秒、历史示例值或两次独立取时造成不一致。生成服务器应校准时钟。

## 三、执行 PS256 签名并输出 JWT

1. 将 Header、Payload 分别序列化为 UTF-8 JSON，以无填充 Base64URL 编码。
2. 用英文句点连接这两段，作为待签名输入。
3. 使用服务账号 `private_key` 执行 RSA-PSS：SHA-256、MGF1 SHA-256、32 字节盐，即 JWT 的 PS256；不能替换成 RS256。
4. 将签名也作无填充 Base64URL 编码，连接成 `header.payload.signature` 三段字符串。

优先使用 JWT 库执行上述编码和签名。本包 Java 示例使用官方示例相同的 JJWT 0.11.5 API 系列，已包含 JSON 读取、私钥解码和可执行入口；不需要补写未定义的私钥加载函数。

## 四、使用令牌调用对应接口

```http
Authorization: Bearer <上一步生成的JWT>
Content-Type: application/json
```

`Bearer` 后保留一个空格，不额外加引号。这里生成的 JWT 直接用于发送接口的 Bearer 鉴权，不因 `aud` 是令牌地址就自行增加一次 OAuth 换取 Access Token 的请求。

| 消息类型 | 请求路径与后续资料 |
| --- | --- |
| 服务通知 | `/v1/<projectId>/service_notification/send`；见[发送参数、请求体及自助测试](delivery.md) |
| 服务动态 | `/v1/<projectId>/service_timeline/send`；见[完整发送契约及请求示例](service-timeline-send.md) |

JWT 文档中的 `/v3/<projectId>/messages:send` 是另一类消息接口示例，不能据此把本技能两个元服务接口的 `/v1` 批量替换成 `/v3`，也不无条件复制其 `push-type` 请求头。

## 五、校验与故障定位

- 本地生成后可以离线解码 Header/Payload 核对字段、秒级时间和三段格式，但解码不等于验签或平台接受。不要把真实 JWT/私钥提交到在线解码网站。
- 私钥解析失败：检查下载 JSON、PKCS#8 的 `BEGIN PRIVATE KEY`、实际换行及 Base64 正文；不把 `BEGIN RSA PRIVATE KEY` 的 PKCS#1 文件直接当作本示例的输入。
- 鉴权失败：核对 `kid`、`iss`、私钥是否配套，账号项目与 URL 是否一致、PS256、`aud`、服务器时间及 `exp`；用脱敏错误和请求标识定位。
- 缓存仅在有效期内复用，过期前重新生成；不要每次失败都不分原因地生成令牌或重发消息。
- 交付分别记录 JWT 生成、平台鉴权、发送受理和真机展示结果。没有实际请求证据时不能把离线生成成功写成端云联调完成。
