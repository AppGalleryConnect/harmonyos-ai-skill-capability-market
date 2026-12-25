## 四、签名证书

### 4.1 签名类型

- **调试签名**：用于调试运行（`default`）
- **发布签名**：用于发布上架（`release`）

### 4.2 签名配置格式

ASCF 元服务的签名配置在 `manifest.json` 文件的 `signingConfigs` 中：

```json
{
  "mp-harmony": {
    "distribute": {
      "bundleName": "com.atomicservice.{appid}",
      "signingConfigs": {
        "default": {
          "storeFile": "签名密钥库绝对路径.p12",
          "storePassword": "加密密码",
          "keyAlias": "密钥别名",
          "keyPassword": "加密密码",
          "signAlg": "SHA256withECDSA",
          "certpath": "证书绝对路径.cer",
          "profile": "Profile绝对路径.p7b"
        }
      }
    }
  }
}
```

**判断规则**：
- `default` → 调试签名
- `release` → 发布上架签名

### 4.3 签名生成与同步

调试签名缺失时，暂停依赖签名的调试步骤，提示开发者在 IDE 中手动完成元服务关联与签名配置后再继续。生成的签名配置同步到 `manifest.json` 的 `mp-harmony.distribute.signingConfigs.default`。不要在 Vue 工程根执行命令，也不假设 CLI 自动更新 manifest。

- 只有在构建集成或日志明确给出目标工程时才定向读取其中的 `build-profile.json5`，用于接收 CLI 写入的签名结果；不递归搜索证书和私钥，不修改其他中间工程配置。
- 生成后重新核对实际包名、product 与签名用途；manifest 中的 bundleName 应与证书/Profile 对应的应用一致。
- 中间工程不可定位或配置映射不明确时报告阻塞，不能猜测目录、复制无关签名或声称配置完成。
- 发布签名由用户手动配置到 `manifest.json` 的 `mp-harmony.distribute.signingConfigs.release`。缺失或无效时，提示用户配置发布证书与 Profile，等待完成后重新核验；`devecocli signature generate` 只能生成调试签名，不用于发布签名。
- 账号权限、证书配额或 Profile 错误按原始输出处理，不循环生成、不默认添加 `--force`。
- 最终以 `manifest.json` 的实际配置及后续 `build_package` 结果确认签名是否生效；中间工程命令成功不等于 uni-app 打包已经使用该签名。
