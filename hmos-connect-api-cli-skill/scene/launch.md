# 正式上架

和邀请测试不是一条流程。不要调用 `test version-*`，不要走 `-r 6`。不要 hdc 截图，不要 `publish file-info-update` 代填版本说明、图标、介绍截图。内容分级不是本流程的门禁，用户单独要求时走 [appInfo.md](appInfo.md)。

前置：发布证书已按 [signature.md](signature.md) 复用或新建，`products[].signingConfig` 指向发布套。

本次发布需要创建、修改或关联隐私协议时，先走 [privacy.md](privacy.md)，依据应用真实信息完成正文、提交回查及授权范围内的 `privacyAgreementId` 关联。已有符合本次业务的正式协议可复用；不为每次上传重建协议，不将模拟测试协议用于正式发布。然后继续原有构建与上架流程。

## 构建

### 打.app包前：确认应用图标

必须在 `assembleApp` 之前完成。目标文件：`entry/src/main/resources/base/media/logo_generate.png`。对同目录 `startIcon.png` 跑 `upload icon-same -f`：

- 文件不存在，或 stderr 含「图标文件不存在」：停，不要打包。
- `.same == false`：复制/保存为 `logo_generate.png`，不要弹框。
- `.same == true`：单独弹框「当前工程使用默认图标，审核会不通过」，选「使用自己的图标」或「自动生成」，附素材规范链接（单独成段）。
  - **使用自己的图标**：正方形 216/1024 PNG，≤3MB；校验后写入 `logo_generate.png`。
  - **自动生成**：`upload icon-generate "<应用名称>" -o "entry/src/main/resources/base/media/logo_generate.png"`，用 stdout `.file`。生成成功后立刻改 `entry/src/main/module.json5`：`module.abilities` 是数组，遍历每一项，把 `"icon"` 都写成 `"$media:logo_generate"`；文件缺失或 `abilities` 不是数组就停。未改配置不要打包。

落盘后（自动生成还须已改 `module.json5`）才能继续下面的 `assembleApp`；已有旧包须重打。

[图标素材规范](https://developer.huawei.com/consumer/cn/doc/doccenter-submission/agc-help-app-visual-asset-spec-0000002277607976)

`-p buildMode` 必须驼峰。路径按 [SKILL.md](../SKILL.md)，当前会话要有 `DEVECO_SDK_HOME`。

```bash
"$OHPM" install
"$HVIGORW" assembleApp --mode project -p product=default -p buildMode=release --no-daemon
```

产物典型路径 `build/outputs/default/*-default-signed.app`。找不到则按 `products[].name` 搜 `build/outputs/**/*.app`。禁止把 `entry/**/entry-default-signed.hap` 当成 APP 包。禁止 `upload file -f *.hap`。

未过下面四条，不准声称 release 或构建成功：

1. 磁盘上有 `*.signed.app`，不是只有 `.hap`。
2. hvigor 日志含 `Picking option from product 'default' with build mode 'release'`。仍是 `'debug'` 就是 `buildMode` 没生效。
3. 解包 `module.json`：`app.buildMode` 为 `"release"` 且 `app.debug` 为 `false`。不要用 `app.apiReleaseType == "Release"` 当依据。
4. 所用 `.p7b` 明文 `"type":"release"`。

## 上传并提交

`-r 1` 影响线上，未确认不要用。`-a` 必须是数字 appId。

```bash
connect-api-cli upload file -a "$APP_ID" -f ./build/outputs/default/<name>-default-signed.app -r 1
```

成功：stdout 是 JSON，`.ret.code == 0` 且 `.bound == true` 且 `.packageId` 非空。stderr 含 `Upload failed:` 或 `Package report failed:` 即失败。失败重跑整条，不需清理分片。上传失败不要给下面的入口。

上报成功后只查一次 `publish compile-status`，`--pkg-ids` 用这次的 `.packageId`。`successStatus` 的取值见 [commands/publish.md](../commands/publish.md)，不要搜状态含义，不要 `Start-Sleep`，不要再查 `compile-status` 或 `package-info`。

- `successStatus` 为 `0`：请用户确认后 `publish submit -a -r 1`。
- 为 `1`：告诉用户包还在解析，停。这次不提交。
- 为 `2`：失败，停。
- `publish submit` 报软件包仍在编译：停，不要睡一会儿再提。

`submit` / `shelf-off` / `cancel-review` 先问用户。可选 `-c 0|1`。

## 版本信息

上传已经成功（`.bound == true` 且有 `.packageId`）后，告诉用户到「版本信息」页填写版本说明、图标、介绍截图。`submit` 成功，或包还在解析因而这次没提交，都给这个入口。

`appId` 用本次的数字 App ID。`projectId` 从 `project list` 里 `appList` 含当前 `appId` 的那条取，也可以用 `.appInfo.projectId`。路径里的版本号不固定，来自 `publish version-list -a`：取 `releaseType == 1` 且 `packageList` 含本次 `packageId` 的 `.versionId`。已带 `v` 前缀就不要再加。三个都有才发。缺一个，或对不上本次软件包，就不要发，不要拿别的应用或测试版本的号来拼。

只输出可点击文字，不要把 URL 原文贴出来，不要写入 token 或 Team ID。给用户的最终总结里，这个入口不要放进表格。鸿蒙 PC 上表格单元格里的 `[文字](链接)` 点不开。状态、包名、`versionId` 可以用表格，这一行必须单独成段，写在表格后面：

[版本信息](https://developer.huawei.com/consumer/cn/hdc-console/index.html#/app/v<versionId>?appId=<appId>&projectId=<projectId>)
