# connect-api-cli 命令参数

命令格式为 `connect-api-cli <分组> <子命令> [参数]`。安装见 [SKILL.md](../SKILL.md#安装并调用-cli)。细节以 `--help` 为准。

- JSON 文件参数是路径，UTF-8 无 BOM：`--devices` / `--body` / `acl-apply` 的 `--acls`。
- 逗号分隔：`--cert-ids` / `--device-ids` / `--fps` / `--pkg-ids` / `--tag-ids` / `--tester-ids` / `profile-create` 的 `--acls`。
- 短选项：`-a` App ID · `-p` 包名 · `-f` 文件 · `-c` 中国大陆标记（upload）· `-v` versionId · `-g` groupId。
- 时间字段是 Unix 毫秒。展示用北京时间，见 SKILL.md。

## test

邀请测试 / 公开测试版本、分组、邀请码、公开链接与测试反馈。多数写操作通过 `--body <JSON文件>` 传参。

### 测试版本

| 子命令 | 必填 | 可选 | 产出 / 备注 |
|--------|------|------|-------------|
| `version-create` | `-a`、`--test-type`、`--test-desc` | `-r`（默认 `6`）、`--onshelf-self-detect` | `.versionId` |
| `version-detect` | `-a`、`-v` | — | 上架自检报告 |
| `pkg-add` | `-a`、`--file-name`、`--object-id` | `--distribute-mode` | 绑定已上传包 |
| `version-update` | `-a`、`--body`（须含 `versionId`） | — | 绑定 pkg/分组/语言，并写测试起止时间。邀请测试再写 `displayArea` 和 `needShareLink` |
| `version-release` | `-a`、`--body`（须含 `versionId`） | — | 生效/发布设置 |
| `version-opentest` | `-a`、`--body`（须含 `versionId`） | — | 仅改**已在测或等待生效**版本的时间、额度、追加分组。提审前的时间不要走这里 |
| `version-submit` | `-a`、`-v` | — | 提交测试版审核 |
| `version-stop` | `-a`、`-v` | — | 停止测试版 |
| `version-delete` | `-a`、`-v` | — | 删除测试版 |

`--test-type`：`3` 邀请测试 · `4` 公开测试。`--test-desc` 最多 50 字。`--onshelf-self-detect`：`0` / `1`。`--distribute-mode`：`1` 测试专区 · `2` AppGallery。

`version-submit` 只接受 `-a` 和 `-v`（versionId）。包、设备、语言、测试时间，以及邀请测试的 `displayArea` / `groupInfos`，都是 `version-update` 的 body 字段，不在 `version-submit` 的参数里。`version-opentest` 只改已经在测或等待生效的版本，不接收提审前的时间。

`version-update` 的 `--body`（UTF-8 无 BOM）至少包含。下面的 `deviceType: 4` 只演示字段形状。邀请测试创建版本时，`deviceTypes` 和 `deviceMaterials` 必须来自工程 `module.json5` 的 `deviceTypes`，支持设备与之一致，不要照抄示例里的单个手机：

```json
{
  "versionId": "<version-create 的 versionId>",
  "pkgId": "<pkg-add 的 pkgVersion[0]>",
  "deviceTypes": [{ "deviceType": 4 }],
  "languages": [
    {
      "language": "zh-CN",
      "appName": "应用名称",
      "appDesc": "应用介绍，至少 2 个字符",
      "briefInfo": "一句话简介",
      "newFeatures": "测试说明",
      "deviceMaterials": [
        {
          "deviceType": 4,
          "showType": 0,
          "appIcon": "<upload file --no-bind 的 objectId>"
        }
      ]
    }
  ],
  "distCountryList": "CN",
  "openTestInfo": {
    "startTime": "<Date.now() 的毫秒>",
    "endTime": "<startTime 加 7 天的毫秒>",
    "testTaskInfo": {
      "groupInfos": [{ "groupId": "<group-list 或 group-add 的 groupId>" }],
      "displayArea": "1",
      "needShareLink": 1
    }
  }
}
```

`testTaskInfo` 只出现在邀请测试（`--test-type 3`）的 body 里。公开测试（`--test-type 4`）不要写 `testTaskInfo`，也不要写 `displayArea`。两种测试都不要 `screenShots`，图标放在 `deviceMaterials.appIcon`。这个 body 不是 `publish file-info-update` 的字段。

| 字段 | 取值 |
|------|------|
| `pkgId` | `test pkg-add` stdout 的 `.pkgVersion[0]`。不是 `upload file` 的 `objectId` |
| `deviceTypes[].deviceType` | `4` 手机 · `5` 平板 · `8` 智慧屏 · `12` 智能手表 · `14` 运动手表 · `19` PC/2in1。邀请测试创建版本时，先读当前 product 打进包的各模块 `src/main/module.json5` 的 `module.deviceTypes`（默认 `entry/src/main/module.json5`，跳过 `oh_modules`），取并集。支持设备与这个数组保持一致，不要多也不要少，不要默认只写 `4`。文件或字段缺失就停。对照：`phone`→4、`tablet`→5、`tv`→8、`2in1`→19。`wearable` 先问用户是智能手表（12）还是运动手表（14）。对照表没有的值先问用户，不要猜。`deviceType` 为 4 时系统会默认 `appAdapters` 为 5，这不是多一种支持设备，不必再写 `appAdapters`，也不要因此补一条平板，除非 `module.json5` 里有 `tablet` |
| `languages` | `appDesc`、`newFeatures` 必填。`deviceMaterials` 按 `deviceTypes` 每种设备一条，`deviceType` 用同一套数字，并带 `appIcon`。邀请测试不要写 `screenShots` |
| `showType` | 邀请测试的图标可写 `0`。不要为测试版准备介绍截图 |
| `appIcon` | `upload file --no-bind` 的 objectId。上传前用 `upload icon-same -f` 看 `.same`。不要 `-r 1` |
| `screenShots` | 邀请测试和公开测试不要传。正式上架也不要在 CLI 里写这个字段 |
| `distCountryList` | 字符串，不是数组。大陆写 `"CN"`，多个国家用英文逗号，不能只写 `OTHER`。参数表标了仅公开测试，邀请测试提审仍会报 `version distCountryList can not be null`，同样写上。不要翻 CLI 源码，不要搜接口文档 |
| `extInfo.privacyPolicy` | 最长 512。邀请测试先选定群组，再让用户选「隐私托管」或「自定义隐私政策」，然后写入对应网址：托管用回查到的托管链接，自定义用这次弹框里用户给的真实网址。不要和群组放在同一次弹框，不要跳过选择，也不要在没选时拿 `.appInfo.privacyPolicy` 直接填。公开测试在提审报 `privacyPolicy is necessary` 时必填：先用 `publish app-info` 里已有的 `.appInfo.privacyPolicy`，没有就问用户要真实网址。`privacyRightsUrl` 仍是选填。应用负责人不写在 `extInfo`。邀请测试的 `extInfo` 不要写 `privacyAgreementId` |
| `openTestInfo.startTime` / `endTime` | **提审前必填**，Unix **毫秒**。默认 `startTime = Date.now()`，`endTime = startTime + 7 * 24 * 60 * 60 * 1000`，不要问用户。邀请测试最长 90 天，公开测试最长 30 天。用解释器算，禁止手算、禁止 `toISOString()`。不要把这对时间写进 `version-opentest` |
| `openTestInfo.testTaskInfo.displayArea` | **仅邀请测试**，提审前必填，字符串 `"1"`（应用市场客户端测试专区）。不要问用户，不要写成数字。不是 `pkg-add` 的 `--distribute-mode`。公开测试不要默认写：不填继承上一版本，空字符串表示不在测试专区展示 |
| `openTestInfo.testTaskInfo.groupInfos` | 带上 `testTaskInfo` 时必填。`groupId` 取 `group-list` 的 `.groups[].groupId` 或 `group-add` 的 `.groupId`，禁止编造。成员用 `group-user-add`。`addedTestersNum` 为 0、`.testerInfo` 为空、或刚 `group-add` 时还没有成员。外部群组 `hwAccount` 写 `86-手机号` |
| `openTestInfo.testTaskInfo.needShareLink` | **仅邀请测试**。`1` 让服务端生成版本分享链接，`0` 不生成。链接不在本次响应里，在 `publish app-info -r 6 -v` 的 `.appInfo.shareLink`。不是 `public-link-query` 的 `.publicLinkInfo.publicLink`。公开测试不要写这个字段 |

`version-submit` 返回 `.ret.code == 204144757`，或 msg 含「请到 HarmonyOS 开发者中心页面 选择 HarmonyOS 分类」、`category information is incorrect`、`select harmony category` 时，HarmonyOS 分类为空或不正确。调用 `publish app-info-update` 更新 `harmonyChildType`、`kindMainTag`，并带上 `publishCountry`、`encrypted`。字段见 [publish.md](publish.md) 的 `app-info-update`。图标仍是本命令 `deviceMaterials.appIcon`，不要补 `screenShots`。分享链接和测试版本列表不是本命令的返回字段。

`version-submit` 返回 `.ret.code == 204144692` 且 msg 含 `open test time not exist` 时，缺的是 `openTestInfo` 的起止时间。回到上面的 `version-update`，带上原来的 pkgId / 设备 / 语言，并补上默认 7 天的 `openTestInfo`，然后再 `version-submit`。不要改走 `version-opentest`。

`version-submit` 返回 `.ret.code == 204144692` 且 msg 含 `displayArea is necessary for invite test` 时，缺的是邀请测试的展示区域。回到上面的 `version-update`，保留 pkgId / 设备 / 语言 / 起止时间，在 `openTestInfo.testTaskInfo` 里写 `displayArea` `"1"` 和 `groupInfos`。`groupId` 必须已经来自 `group-list` 或 `group-add`，禁止编造。不要改走 `version-opentest`。公开测试不要为此补 `displayArea`。

`version-submit` 返回 `.ret.code == 204144692` 且 msg 含 `developer info is necessary` 时，缺的是应用负责人。用 `publish app-info-update` 写入 `appReviewName`、`appReviewEmailInfo.account`、`appReviewPhoneInfo.account`。`customInfo`（客服邮箱/电话）和 `developerWebsite` 清不掉这条错误。开发者名称来自账号实名，接口不能改。`app-info-update` 的空 body HTTP 401 见 [errorcode.md](errorcode.md)。`publish app-info -r 6 -v` 会返回 JSON，`.appInfo.shareLink` 在这个响应里。

同一错误码的其他 msg：

| msg | 处理 |
|-----|------|
| `appInfo is null or package list is empty` | 回到这次 `version-update`，补 `pkgId`（`pkg-add` 的 `.pkgVersion[0]`）和 `languages` |
| `version multidevice info is empty` | 补 `deviceTypes`，以及每条 `languages[].deviceMaterials[].deviceType` |
| `privacyPolicy is necessary` | 见上表 `extInfo.privacyPolicy`，写回这次 `version-update` |
| `version distCountryList can not be null` | `distCountryList` 写字符串 `"CN"`，不要写成数组。参数表标仅公开测试，邀请测试提审也要写 |
| `The pkg is not compiled completely` | 包还在解析。用 `publish compile-status --pkg-ids <pkg-add 的 .pkgVersion[0]>`。`successStatus`：`0` 可再 `version-submit`，`1` 仍在解析，`2` 失败。不要改包重传。`successStatus` 的含义见 [publish.md](publish.md) |
| `registeredIdType and registeredIdNumber can not be null` | 备案字段，走 [publish.md](publish.md) 的 `app-info-update`。与应用负责人不是同一件事 |

`.ret.code == 0` 只表示测试版已提交。邀请码和分享链接不是本命令的返回字段。

### 测试分组

| 子命令 | 必填 | 可选 |
|--------|------|------|
| `group-add` | `-a`、`--name` | `--type`（`0` 外部默认 · `1` 内部） |
| `group-list` | `-a` | `--type`、`--current`、`--page-size` |
| `group-edit` | `-a`、`-g`、`--name` | — |
| `group-delete` | `-a`、`-g` | — |
| `group-user-list` | `-a`、`-g` | `--current`、`--page-size` |
| `group-user-add` | `-a`、`--body`（含 `groupId`、`hwAccount`；`nickName` 可选） | — |
| `group-user-delete` | `-a`、`-g`、`--tester-ids` | — |
| `group-notify` | `-a`、`-g`、`--tester-ids` | 向成员发邀请测试通知。成功看 `.ret.code == 0`（publish 风格，不是 `rtnCode`） |

`group-user-add` 的 `hwAccount` 由调用方传入，禁止编造。外部群组手机号写 `86-手机号`。成功看 `rtnCode == 0`。

### 邀请码

| 子命令 | 必填 | 备注 |
|--------|------|------|
| `invite-code-create` | `-a`、`-g`、`--valid-days`、`--invite-limit` | `--valid-days` 仅支持 `30`。`--invite-limit` 最大 `10000`。成功看 `rtnCode == 0` 和 `.invitationCode`。`businessCode == 100` 时改 `invite-code-list`，不要再创建。已切换 AppTest 时本接口不可用，邀请码在 `public-link-query` 的 `inviteCode` |
| `invite-code-list` | `-a`、`-g` | — |
| `invite-code-stop` | `-a`、`--code-id` | — |
| `invite-code-delete` | `-a`、`--code-id` | — |

### 公开链接

| 子命令 | 必填 | 可选 |
|--------|------|------|
| `public-link-create` | `-a`、`-g`、`--limit` | AppTest 群组公开链接。邀请测试的版本分享链接不要走这里，用 `publish app-info -r 6 -v` 的 `.appInfo.shareLink`。未切换 AppTest 时 `rtnCode` 为 2 |
| `public-link-edit` | `-a`、`-g` | `--limit`、`--status` |
| `public-link-query` | `-a`、`-g` | 查的是 AppTest 公开链接 `.publicLinkInfo.publicLink`，不是 `needShareLink` 生成的版本分享链接。未切换 AppTest 时 `rtnCode` 为 2，msg 含 `permission denied by api permission control`。这是权限不足，不是登录失效 |

### 测试反馈

`--body` 传的是**JSON 文件路径**（不是内联字符串）。`appId` 走 `-a`，**不要**写进 body。

这三条返回的是 **`rtnCode` 风格**（不是 `.ret.code`）：`rtnCode == 0` 才算成功。列表为空且 `rtnCode == 0` 表示该时段无反馈，属于成功。

| 子命令 | 必填 | 产出 / 备注 |
|--------|------|-------------|
| `feedback-dimension` | `-a`、`--body` | `.dimensionData`；按维度聚合 |
| `feedback-query` | `-a`、`--body` | `.feedbackInfos[]`、`.pageInfo` |
| `feedback-delete` | `-a`、`--body` | 不可撤销；body 须含 `delFeedBackInfos` |

#### `feedback-dimension` / `feedback-query` 共用过滤字段

| 字段 | 必填 | 类型 | 说明 |
|------|------|------|------|
| `startTime` | 建议 | number | 起始时间，**Unix 毫秒**（约 13 位） |
| `endTime` | 建议 | number | 结束时间，**Unix 毫秒**；须 ≥ `startTime` |
| `appVersions` | 否 | string[] | 应用版本过滤 |
| `models` | 否 | string[] | 设备型号过滤 |
| `deviceVersions` | 否 | string[] | 系统版本过滤 |
| `machineTypes` | 否 | string[] | 设备类型过滤 |

`feedback-query` **额外**分页字段：

| 字段 | 必填 | 类型 | 说明 |
|------|------|------|------|
| `currentPage` | 建议 | number | 当前页，从 **1** 起 |
| `pageSize` | 建议 | number | 每页条数 |

`feedback-dimension` body 示例（近 30 天维度统计）：

```json
{
  "startTime": 1754006400000,
  "endTime": 1756684800000
}
```

`feedback-query` body 示例（近 30 天第 1 页）：

```json
{
  "startTime": 1754006400000,
  "endTime": 1756684800000,
  "currentPage": 1,
  "pageSize": 10
}
```

带可选过滤时把数组字段一并写入同一文件，例如 `"appVersions": ["1.0.0"]`。

```bash
# 生成近 30 天 body（Unix / Git Bash；毫秒）
node -e 'const e=Date.now(),s=e-30*864e5; require("fs").writeFileSync("feedback-query.json", JSON.stringify({startTime:s,endTime:e,currentPage:1,pageSize:10}))'
connect-api-cli test feedback-query -a "$APP_ID" --body ./feedback-query.json 2>/dev/null | jq '{rtnCode, total: .pageInfo.totalRecord, n: (.feedbackInfos|length)}'

node -e 'const e=Date.now(),s=e-30*864e5; require("fs").writeFileSync("feedback-dim.json", JSON.stringify({startTime:s,endTime:e}))'
connect-api-cli test feedback-dimension -a "$APP_ID" --body ./feedback-dim.json 2>/dev/null | jq '{rtnCode, rtnDesc, n: (.dimensionData|length)}'
```

Windows PowerShell 写 body 时**禁止** `Set-Content -Encoding utf8`（会带 BOM，`JSON.parse` 失败）。用无 BOM UTF-8，或上面的 `node -e`：

```powershell
$end = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$start = [DateTimeOffset]::UtcNow.AddDays(-30).ToUnixTimeMilliseconds()
$body = "{`"startTime`":$start,`"endTime`":$end,`"currentPage`":1,`"pageSize`":10}"
[System.IO.File]::WriteAllText("$pwd\feedback-query.json", $body, (New-Object System.Text.UTF8Encoding $false))
connect-api-cli test feedback-query -a $APP_ID --body .\feedback-query.json
```

成功时 `feedback-query` 典型形态：

```json
{
  "rtnCode": 0,
  "rtnDesc": "success",
  "feedbackInfos": [],
  "pageInfo": { "current": 1, "pageSize": 10, "totalRecord": 0, "totalPage": 0 }
}
```

`feedback-dimension` 成功看 `rtnCode == 0` 与 `.dimensionData`；若 `rtnCode: -1` 且描述含「应用不存在」，而同 appId 的 `feedback-query` / `publish app-info` 正常，多半是该应用未开通维度能力或接口侧限制，**不是** body 字段名写错——不要靠改时间单位（秒/毫秒）反复试。

#### `feedback-delete` body

| 字段 | 必填 | 类型 | 说明 |
|------|------|------|------|
| `delFeedBackInfos` | 是 | array | `[{ "problemId": "<id>", "testerId": "<id>" }]`，值来自 `feedback-query` 的 `.feedbackInfos[]` |
| `deleteMode` | 建议 | number | 删除模式（以 HarmonyOS 开发者中心文档为准；常见传 `1`） |

```json
{
  "deleteMode": 1,
  "delFeedBackInfos": [{ "problemId": "<problemId>", "testerId": "<testerId>" }]
}
```

执行前先问用户；`problemId` / `testerId` **禁止编造**。

---
