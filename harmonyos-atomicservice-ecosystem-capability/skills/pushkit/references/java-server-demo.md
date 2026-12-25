# 官方服务通知 Java Demo

## 选择对应示例

- **仅生成 JWT**：使用[Push Kit JWT 文档中的 Java 示例](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/push-jwt-token/#示例代码)，或本包[完整生成与运行示例](../examples/java-jwt.md)。该过程不发送消息。
- **发送服务通知**：使用[官方 Push Kit 服务通知 Java 工程](https://gitee.com/harmonyos_samples/Push-kit-service-notification-sample-code-java)。该仓库由[推送基于账号的订阅消息](https://developer.huawei.com/consumer/cn/doc/atomic-guides/push-as-send-sub-noti)的“服务端示例代码”链接提供。

不能用账号服务的 Access Token / ID Token 示例代替 Push Kit JWT 示例。服务通知 Demo 也不等于服务动态 Demo；动态发送使用本包[独立的 REST 契约](service-timeline-send.md)。

## 准备工程与凭证

1. 将官方工程下载到独立的本机调试目录，检查 README、`pom.xml` 及当前源码，确认 JDK、Maven 和依赖配置；官方仓库说明支持 Java 8 及以上。
2. 确认当前元服务已开通服务通知，模板已获批，目标真机账号已对本次模板实际同意订阅。
3. 按[服务账号准备](workflow.md#13-服务账号密钥准备)取得同项目 JSON。官方 Demo 默认从 `src/main/resources/service_account.json` 读取配置；本机临时使用时替换对应文件，或按当前代码改为外部受保护路径。真实密钥不进入客户端、不提交仓库，不打包成公开资源。
4. 复用[客户端登录结果](workflow.md#21-获取目标账号-openid)取得目标账号 `openID`，核对所属元服务和当前账号。

## 修改发送参数并运行

官方示例入口为 `src/main/java/com/huawei/push/notification/NotificationSendExamples.java`。先检查本次下载版本，再替换：

| 参数 | 实际值 |
| --- | --- |
| `toOpenId` | 当前目标账号的 openID 原值 |
| `msgId` | 本次消息的唯一标识 |
| `templateId` | 当前元服务已获批且用户实际同意的模板 ID |
| `appId` | 当前元服务 APP ID |
| `templateParams` | 获批模板勾选的全部参数，名称、类型与格式匹配 |

在 IDE 导入 Maven 工程并解析 `pom.xml`，先检查发送目标、请求体及凭证归属。只有用户明确授权本次测试目标和内容后，才运行该类的 `main`；这个入口会发送真实通知，不能把它作为仅生成 JWT 的离线检查入口。

若用户只需手动 Postman 联调，按本包 Java 示例生成 JWT 后，将它放入 Bearer Token，使用[服务通知请求](delivery.md#服务通知发送示例)构造 POST；无需为了取得令牌先运行发送 Demo。

## 核验结果

分别确认鉴权、HTTP 与业务响应、目标真机通知显示、模板内容及点击落点。保存脱敏错误和 `requestId`；发送 Demo 运行完成或平台受理不能替代设备收到。联调结束后妥善清理临时凭证和令牌，避免误提交。
