# connect-api-cli 命令参数

命令格式为 `connect-api-cli <分组> <子命令> [参数]`。安装见 [SKILL.md](../SKILL.md#安装并调用-cli)。细节以 `--help` 为准。

- JSON 文件参数是路径，UTF-8 无 BOM：`--devices` / `--body` / `acl-apply` 的 `--acls`。
- 逗号分隔：`--cert-ids` / `--device-ids` / `--fps` / `--pkg-ids` / `--tag-ids` / `--tester-ids` / `profile-create` 的 `--acls`。
- 短选项：`-a` App ID · `-p` 包名 · `-f` 文件 · `-c` 中国大陆标记（upload）· `-v` versionId · `-g` groupId。
- 时间字段是 Unix 毫秒。展示用北京时间，见 SKILL.md。

## upload

| 子命令 | 必填 | 可选 |
|--------|------|------|
| `file` | `-a` appId、`-f` 文件路径 | `-r` 发布类型、`-c` 中国大陆标记、`--no-bind` |
| `icon-same` | `-f` 本地图标 | — |
| `icon-generate` | 应用名称 | `-o` 合成 PNG 路径、`--layers` 分层输出、`--font` 字体文件、`--start-icon` 启动页图标 |

- `-r`：`1` 正式上架（全量，影响线上）· `6` 邀请测试或公开测试。不要把 `6` 说成泛称「测试」。
- `-c`：`0` / `1`。
- HarmonyOS 软件包必须是 **`.app`**（[获取文件上传地址](https://developer.huawei.com/consumer/cn/doc/app/agc-help-upload-api-upload-url-0000002236201294)）。**不要上传 `.hap`**；HAP 只用于本地 `hdc install`。
- < 5MB 单文件上传，≥ 5MB 自动分片并合并。
- OBS 上传本身**不会**在 HarmonyOS 开发者中心产生软件包记录。上传 `.app` 且未使用 `-r 6` / `--no-bind` 时，会接着调用 [更新应用软件包信息](https://developer.huawei.com/consumer/cn/doc/doccenter-submission/agc-help-publish-api-app-package-info-update-0000002236201250) 上报。
- **成功时 stdout 为 JSON**（`.ret.code`、`.fileName`、`.objectId`；上报成功还有 `.packageId`、`.bound`），不是 `Upload successful.`。只有 JSON 且 `.bound == true` 才表示已上报。失败时 stderr 出现 `Upload failed:` 或 `Package report failed:`。大文件别中途打断；中断后重跑整条命令即可，不需清理分片。
- `-r 6` 只传到 OBS（`.bound == false`），用返回的 `.objectId` 再跑 `test pkg-add`。

`icon-same` 是本地命令，不登录、不上传、无 `.ret`。stdout 为 `{ "same": true|false, "file": "<绝对路径>" }`。`.same == true` 表示该文件与同目录 `background.png` 的生成时间在天/时/分上一致（工程模板默认图标）。同目录没有 `background.png` 时 `.same == false`。文件不存在时非零退出，stderr 含 `图标文件不存在`。

`icon-generate` 根据应用名称在本地创建 1024 × 1024 PNG，默认输出 `icon.png`。三个汉字或单词以内保留完整名称，超过时绘制开头的一个汉字或单词。stdout 包含 `file`、`text`、`backgroundColor`。使用 `--layers` 时还包含 `foregroundFile` 和 `backgroundFile`。使用 `--start-icon` 时，在同一目录将合成图额外写为 1024 × 1024 的 `startIcon.png`，路径为 `startIconFile`。PNG 超过 3 MB 或已有同名文件时返回非零退出码。

鸿蒙 PC 通过 `npm install` 安装同一个 CLI 包。图标生成使用纯 JavaScript 渲染，优先查找覆盖应用名称的系统字体。需要选用其他字体时传 `--font`，支持 TTF、OTF 和 TTC。

---
