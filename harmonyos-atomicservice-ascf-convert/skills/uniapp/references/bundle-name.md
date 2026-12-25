## 五、应用包名配置

### 5.1 配置位置

应用调试运行和打包需要配置包名，在 `manifest.json` 中配置 `bundleName`：

```json
{
  "mp-harmony": {
    "distribute": {
      "bundleName": "com.atomicservice.{appid}"
    }
  }
}
```

### 5.2 包名缺失处理

- 包名缺失时确认真实元服务应用标识，按 `com.atomicservice.{appid}` 配置；与[签名衔接](signing.md)生成的签名所绑定身份保持一致，不使用占位 appId 进行真机安装。
- 检查是否有配置包名，**`manifest.json` 是唯一可以确认的地方**

---

