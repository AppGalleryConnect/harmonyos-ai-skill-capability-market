# connect-api-cli 命令参数

命令格式为 `connect-api-cli <分组> <子命令> [参数]`。安装见 [SKILL.md](../SKILL.md#安装并调用-cli)。细节以 `--help` 为准。

- JSON 文件参数是路径，UTF-8 无 BOM：`--devices` / `--body` / `acl-apply` 的 `--acls`。
- 逗号分隔：`--cert-ids` / `--device-ids` / `--fps` / `--pkg-ids` / `--tag-ids` / `--tester-ids` / `profile-create` 的 `--acls`。
- 短选项：`-a` App ID · `-p` 包名 · `-f` 文件 · `-c` 中国大陆标记（upload）· `-v` versionId · `-g` groupId。
- 时间字段是 Unix 毫秒。展示用北京时间，见 SKILL.md。

## publish

### 查询

| 子命令 | 必填 | 可选 | 产出 |
|--------|------|------|------|
| `app-id` | `-p` 包名 | `--package-types`（HarmonyOS 应用/元服务用 `7`） | `.appids[0].value` = appId |
| `app-create` | `--app-name`、`--parent-type`、`--installation-free`；应用时还要 `-p` | `--project-id`（0 个项目时省略；正好 1 个直接传入该 id；≥2 个且用户确认第一项后传入）、`-p`（元服务可省略） | `.appId` |
| `app-info` | `-a` appId | `-l` 语言如 `zh-CN`、`-r` 发布类型、`-v` versionId | `.appInfo` |
| `members` | `--from-page`、`--page-size`、`--lang` | — | 团队成员与角色 |
| `version-list` | `-a` | `-p` 包名、`--state` 状态过滤（逗号分隔） | 各版本简要信息 |
| `package-info` | `-a`、`--package-id` | — | 包详情 |
| `compile-status` | `-a`、`--pkg-ids` | — | `.pkgStateList[].successStatus`：`0` 正常 · `1` 解析中 · `2` 失败。`--pkg-ids` 是软件包 id：`upload file` 上报成功时用 `.packageId`，`test pkg-add` 时用 `.pkgVersion[0]`。本命令不返回包详情，不要用 `package-info` 代替 |
| `version-voc` | `-a` | `--body` 可选过滤 JSON | 未解决版本 VOC 工单 |
| `qual-dependent` | — | — | 所需资质文件定义 |
| `qual-query` | `-a`、`--tag-ids` | — | 资质审核任务详情 |
| `agreement-list` | `-a` | `--body`、`--type`（`1` 隐私 / `2` 用户协议） | 协议列表 |
| `privacy-list` | `-a`、`--name` | `--ids`、`--status`、`--from`、`--max` | `.totalCount`、`.agreements[]`，只查隐私政策 |

`-p`（app-id）支持逗号分隔，最多 50 个包名。`-r`：`1` 正式上架（全量）· `6` 邀请测试或公开测试；`-r 6` 时 `app-info` 通常需 `-v` versionId。不要把 `6` 说成泛称「测试」。

`app-create`：`POST /api/publish/v3/app`。`--app-name` 写入 body 的 `appName`，必须是调用方给出的名称，禁止编造。下面示例里的 `Demo` 只是占位，不能当作真实名称。`--project-id` 对应可选 query `projectId`，值来自 `project list` 的 `.projectList[].projectId`。`.projectList` 为 0 条时省略，服务端会先创建与 `appName` 同名的项目，再创建应用。正好 1 条时传入这一条的 `projectId`。≥2 条时传入调用方确认过的那条（默认第一项的 `projectId`）；未确认不要传，禁止编造。`--parent-type` 为 `2` 游戏 / `13` 应用；`--installation-free` 为 `0` 应用（须 `-p` 包名）/ `1` 元服务（不传 `packageName`）。成功时 `.ret.code == 0` 且 `.appId` 非空。

```bash
APP_ID=$(connect-api-cli publish app-id -p com.example.app 2>/dev/null | jq -r '.appids[0].value')
# 若为空，先 project list。0 条时不传 --project-id：
# APP_ID=$(connect-api-cli publish app-create --app-name "Demo" -p com.example.app --parent-type 13 --installation-free 0 2>/dev/null | jq -r '.appId')
# 正好 1 条直接传该 projectId；≥2 条且用户已确认第一项后再传：
# APP_ID=$(connect-api-cli publish app-create --app-name "Demo" -p com.example.app --parent-type 13 --installation-free 0 --project-id "<.projectList[0].projectId>" 2>/dev/null | jq -r '.appId')
# 创建元服务同样先看项目列表；不传 -p。0 条省略 --project-id，正好 1 条直接传，≥2 条确认第一项后再加
```

`appids` 为空数组不能单独判定包名不属于当前账号。HarmonyOS 先加 `--package-types 7` 再查一次。仍为空时看 `project list` 的 `.projectList[].appList[]`：`packageName` 相同就复用那条 `appId`，不要 `app-create`，不要改包名。`app-create` 的 msg 含 `The app pkg's name has been used` 时同样先在本账号里找；`app-id` 和 `appList` 都对不上，才是别的账号占用，再让用户换包名。禁止编造 `appId`。

`members` 的 `--lang`：`zh_cn` / `en_us` / `ru_ru`。

`privacy-list`：`POST /api/publish/v2/agreement/list`，固定 `type=1`。`--name` 为模糊查询，必填，最长 100。`--ids` 为逗号分隔的协议 ID，1–1000 个。`--status`：`1` 草稿 · `2` 已完成 · `3` 已删除；省略查未删除记录。`--from` 默认 `1`，`--max` 为 `1–100`、默认 `30`，不自动翻页。

### 开放能力

`open-ability` 申请开放能力。不要用 `open apply`、`open service-info`。`projectId` 由命令从 `app-info` 的 `.appInfo.projectId` 解析；没有时再取 `project list` 里 `appList` 含该 `appId` 的唯一项目。不要传 `--project-id`。

| 子命令 | 必填 | 可选 | 产出 |
|--------|------|------|------|
| `open-ability` | `-a`；`--acl` 与 `--kits` 至少一项 | `--reason` | 见下方字段 |

`--acl`、`--kits` 是 JSON 字符串数组，元素为非空字符串。`--kits` 只能用下表的 Kit 名，或同一行的 `@kit.*`、去掉空格的写法。禁止编造。一个 Kit 可能对应多项 `serviceName`。`--reason` 只覆盖本次 ACL 自动申请的预置理由，不传给 Kit 开通。

| Kit | 也可写成 | serviceName |
|-----|----------|-------------|
| AI 问答联网增强服务 | `AI问答联网增强服务` | `APISwitchNetwork` |
| Location Kit | `@kit.LocationKit`、`LocationKit` | `hmosLocation` |
| Account Kit | `@kit.AccountKit`、`AccountKit` | `huaweiAccount`、`nsp.RISC` |
| Map Kit | `@kit.MapKit`、`MapKit` | `map` |
| Device Security Kit | `@kit.DeviceSecurityKit`、`DeviceSecurityKit` | `deviceVerify`、`safetyDetect`、`taaskithmos` |
| Live View Kit | `@kit.LiveViewKit`、`LiveViewKit` | `liveViewEntry` |
| Push Kit | `@kit.PushKit`、`PushKit` | `push`、`pushVoip`、`pushPlayVoiceExtension` |
| App Linking Kit | `@kit.AppLinkingKit`、`AppLinkingKit`、`App Linking` | `agclinks` |
| Wallet Kit | `@kit.WalletKit`、`WalletKit` | `wallet` |
| IAP Kit | `@kit.IAPKit`、`IAPKit` | `hmosInAppPurchase` |
| Background Tasks Kit | `@kit.BackgroundTasksKit`、`BackgroundTasksKit` | `notificationAgentReminder` |
| Form Kit | `@kit.FormKit`、`FormKit` | `Formkit.standbyForm`、`Formkit.transparentForm`、`screenlockForm` |
| Notification Kit | `@kit.NotificationKit`、`NotificationKit` | `HuaweiPriNot`、`OpenNotificationBanner` |
| Health Service Kit | `@kit.HealthServiceKit`、`HealthServiceKit` | `HealthDeveloperService` |
| Wear Engine | `@kit.WearEngine`、`WearEngine`、`Wear Engine Kit` | `WearEngine` |
| Ability Kit | `@kit.AbilityKit`、`AbilityKit` | `continueService` |
| RISC | — | `nsp.RISC` |
| Graphics Accelerate Kit | `@kit.GraphicsAccelerateKit`、`GraphicsAccelerateKit` | `gameLaunchAcceleration` |
| Call Service Kit | `@kit.CallServiceKit`、`CallServiceKit` | `pushVoip` |

命令先 `GET /api/cpms/project-service/v1/services-aggregate-info`。某项 `apply == 0` 时按 `serviceType` `POST` 同一路径开通，该项 `serviceName` 进入 `open-service-success`。`apply == 1` 时不提交开通，`serviceName` 进入 `open-service-verify`。聚合请求需要当前华为账号的 `uid`。本机 DevEco 登录态能解析出用户 ID 时命令自己带上；解析不到就设置 `AGC_UID`，不要把这个值打出来。

stdout 字段：

| 字段 | 含义 |
|------|------|
| `acl-success` | 无需申请或已通过的权限名 |
| `acl-verify` | 待处理权限。每项有 `name`、`status`：`pending-review` 审核中 · `web-required` 要去网页提交 · `unconfirmed` 状态未能确认 |
| `acl-web-url` | 有待处理 ACL 时的控制台入口，否则空字符串 |
| `open-service-success` | 本次免审开通成功的 `serviceName` |
| `open-service-verify` | 需要人工验证的 `serviceName` |
| `open-service-web-url` | 有人工验证项时的开放能力管理入口，否则空字符串 |

单项失败写 stderr，退出码为 1，stdout 仍是这份汇总 JSON。字段名是 `acl-verify`。

```bash
connect-api-cli publish open-ability -a "$APP_ID" --kits '["Map Kit"]'
```

---

## project

| 子命令 | 必填 | 可选 | 产出 |
|--------|------|------|------|
| `list` | — | — | `.projectList[].projectId`；stderr 另回显可选列表 |

`list`：`GET /api/project-service/v1/projects`。stdout 为完整 JSON；stderr 回显 `projectId` 与名称。`.projectList[].projectId` 是 `publish app-create --project-id` 的取值来源。0 条时该参数省略；正好 1 条时传入这一条；≥2 条时传入调用方确认过的那条，默认是第一项。

```bash
connect-api-cli project list 2>/dev/null | jq -r '.projectList[] | "\(.projectId)\t\(.name)"'
```

### 信息更新

| 子命令 | 必填 | 可选 |
|--------|------|------|
| `app-info-update` | `-a`、`--body` | `-r`（`1` 全网 / `7` 企业非公开）、`--release-phase`（`0` 全网 / `3` 分阶段） |
| `language-update` | `-a`、`--body`（须含 `lang`） | `-r`、`--release-phase` |
| `language-delete` | `-a`、`-l` | `-r` |
| `file-info-update` | `-a`、`--body`（见下方） | `-r`（`1` 全网 / `7` 企业非公开）、`--release-phase`（`0` 全网 / `3` 分阶段） |
| `phased-release` | `-a`、`--body` | — |
| `age-rating-capture` | — | `--app-type`、`--lang`、`-o`、`--timeout`、`--no-open` |
| `age-rating` | `-a`、`--body` | `-r`、`--release-phase` |

`age-rating` 的 `feedback` 必须是官方问卷页交给 `window.opener` 的整段字符串，里面要有 `questionnaireId` 和可见题的 `details`。手写 `{}` 会返回 `questionnaireId is empty`。编号按语言和类型固定（中文应用 `171592594061778711`），不是登录后现签的；选项 ID 仍要由问卷页按用户的选择生成。不要自己编答案。

```bash
connect-api-cli publish age-rating-capture --app-type app --lang cn -o age-rating-body.json
connect-api-cli publish age-rating -a "$APP_ID" --body age-rating-body.json
```

`age-rating-capture` 打开本地页，并立刻用它再打开官方问卷。用户在官方页按应用真实内容作答并提交。本地页作为 `window.opener` 收下 `postMessage`，写成 `{ "feedback": "<字符串>", "ratingRule": 0 }`。问卷窗口被拦截时，再点本地页的「打开问卷」。问卷和 OAuth 登录用同一种方式打开系统默认浏览器。鸿蒙在同一条 `aa start -A ohos.want.action.viewData -U` 上多加 `--ps browseMode incognito`。Windows、macOS、Linux 的系统打开命令不能带无痕参数，所以这三端直接拉起默认浏览器的访客窗口。若仍提示「处理请求时发生未知错误，请稍后重试」，先退出 HarmonyOS 开发者中心登录，再重新点击「打开问卷」。游戏把 `--app-type` 换成 `game`。`--lang` 取 `cn` / `en` / `ru`。stdout 只有 `outFile`、`questionnaireId`、`detailCount`、`bytes`，没有 `.ret`。不要回显 `feedback`。提交前应用分类要已经设好。调用前先看用户是否已经交卷；不要用空 body 重试。

`app-info-update` 即 `PUT /api/publish/v3/app-info`。HarmonyOS 二级分类写在这里，**不在** `app-create`（创建只有 `parentType`：`2` 游戏 / `13` 应用），也没有单独的分类查询接口。拿不准字段时看 `connect-api-cli publish app-info-update --help`。

`204144757` 用本命令的 `harmonyChildType`、`kindMainTag`，并带上 `publishCountry`、`encrypted`。`developer info is necessary` 用 `appReviewName`、`appReviewEmailInfo.account`、`appReviewPhoneInfo.account`。空 body HTTP 401 见 [errorcode.md](errorcode.md)。不要 `auth login`，不要把 token 塞进 `Authorization`。

`-r`、`--release-phase` 是 query，不是 body。`-r` 不要传测试用的 `6`。Body 只传要改的字段。官方把 `publishCountry`、`encrypted` 标为必填，改分类或其它字段时一并带上。

图标、截图、介绍视频不是本命令的字段。测试版图标在 `test version-update` 的 `deviceMaterials.appIcon`，那个 body 不要写 `screenShots`。素材文件字段在下面的 `file-info-update`。

同页请求示例有两处和参数表不一致，以参数表为准：`appNetType` 示例写成 `0`，取值只有 `1` / `2`；已解决工单示例写成 `versionVocReq`，字段名是 `versionVocs`。`selfTestVideos` 是 JSON 字符串，不是对象。

只改 HarmonyOS 分类时：

```json
{
  "harmonyChildType": 10000004,
  "kindMainTag": 15000075,
  "publishCountry": "CN",
  "encrypted": 1
}
```

| 字段 | 必填 | 说明 |
|------|------|------|
| `defaultLang` | 否 | 默认语言，如 `zh-CN`。最长 16。取值见[语言类型](https://developer.huawei.com/consumer/cn/doc/doccenter-connect-api/agc-help-connect-api-appendix-langtype-0000002236041558) |
| `harmonyChildType` | 要改分类时必填 | HarmonyOS 二级分类 ID。教育 `10000004`。全表见[应用游戏分类](https://developer.huawei.com/consumer/cn/doc/doccenter-connect-api/agc-help-connect-api-appendix-apptype-0000002271160689) |
| `kindMainTag` | 与分类一起写 | 主标签。教育下：「学习」`15000075`，「语言学习」`15000078` |
| `kindSubTags` | 否 | 附属标签，整数数组，最多 4 个，ID 与主标签同一列 |
| `privacyPolicy` | 否 | 隐私政策网址。最长 255 |
| `appNetType` | 否 | `1` 休闲 · `2` 网游。默认 `1` |
| `publishCountry` | 是 | 国家码，多个用英文逗号，例如 `CN,DE,MC`。大陆应用写 `CN`。`OTHER` 表示以后新增的国家或地区自动分发，不能只写 `OTHER`。含非 `CN` 时涉及个人信息出境。最长 2048 |
| `appTariffType` | 否 | 应用内付费道具，**字符串**。多项用英文逗号，例如 `"1,2,3"`。`1` 激活收费 · `2` 道具收费 · `3` 关卡收费 · `4` 购买虚拟币 · `5` 部分章节收费（图书阅读） · `6` 其他 · `7` 课程收费 · `8` 会员收费。最长 16 |
| `publicationNumber` | 否 | 版号。仅游戏。最长 50 |
| `developerWebsite` | 否 | 开发者官网。最长 255 |
| `customInfo` | 否 | 客服信息，见下表。补它清不掉 `developer info is necessary` |
| `deviceTypes` | 否 | 设备类型，见下表 |
| `privacyRightsUrl` | 否 | 用户删除、修改、导出个人数据的网址。最长 256 |
| `registeredDclType` | 否 | `-1` 清空 · `0` 服务器在中国大陆 · `1` 服务器不在中国大陆 · `2` 单机。为 `0` 时 `registeredEntity`、`registeredEntityName` 必填，否则审核不通过 |
| `registeredIdType` | 否 | `-1` 清空（连带清空证件号） · `1` 企业（统一社会信用代码） · `2` 个人（身份证号） · `3` 机构（组织机构代码） |
| `registeredIdNumber` | 否 | 主办单位证件号，与 `registeredIdType` 对应。最长 64 |
| `registeredEntity` | `registeredDclType` 为 `0` 时必填 | `1` 与开发者账号主体一致 · `2` 不一致。选 `1` 时名称和证件号复用账号；提交内容若和账号不同，系统会改判为不一致 |
| `registeredEntityName` | `registeredDclType` 为 `0` 时必填 | 主办单位名称。最长 1024 |
| `privacyAgreementId` | 否 | 隐私协议 ID。最长 32 |
| `userAgreementUrl` | 否 | 用户协议 URL。最长 512。与 `userAgreementIds` 同时传时以 ID 列表为准 |
| `userAgreementIds` | 否 | 用户协议 ID，最多 5 个，每项最长 32 |
| `encrypted` | 是 | `0` 不加密 · `1` 加密。默认 `1` |
| `isAiGenerate` | 否 | `0` 不涉及 AI 生成合成 · `1` 涉及。为 `1` 时 `aiTypes` 必填 |
| `aiTypes` | `isAiGenerate` 为 `1` 时必填 | `-1` 其他 · `1` 文本 · `2` 图片 · `3` 音频 · `4` 视频 · `5` 虚拟场景 |
| `testUserName` | 否 | 审核用测试账号。登录后才能使用的功能要提供。最长 128 |
| `testUserPassword` | 否 | 审核用测试密码。最长 128。不要回显 |
| `appRemark` | 否 | 给审核人员的备注，例如特别设置。最长 300 |
| `selfTestVideos` | 元服务要和设备联动时必填 | JSON **字符串**，不是对象：`{"<objectId>":"<文件名>"}`。objectId 来自 `upload file`。最多 5 个，总大小不超过 500MB。最长 2000。只支持元服务 |
| `appReviewPhoneInfo` | `developer info is necessary` 时要传 | 应用负责人手机，`{ "account": "<手机号>" }`。`account` 最长 500。邀请测试不要跳过 |
| `appReviewEmailInfo` | `developer info is necessary` 时要传 | 应用负责人邮箱，`{ "account": "<邮箱>" }`。用于接收审核结果、整改或下架通知。邀请测试不要跳过 |
| `appReviewName` | `developer info is necessary` 时要传 | 应用负责人姓名。最长 256。邀请测试不要跳过 |
| `versionVocs` | 否 | 本版本已解决的问题工单，最多 1000 条。见下表。工单来自 `publish version-voc` |

`customInfo`：

| 字段 | 必填 | 说明 |
|------|------|------|
| `phone` | 否 | 客服电话。`0086-137xxxxxxxx` 或 `0755-xxxxxxxx`。最长 50 |
| `email` | 否 | 客服邮箱。最长 50 |
| `qqNum` | 否 | 客服 QQ。最长 50 |
| `internalPath` | 否 | App 内反馈路径，例如 `我的 > 帮助与客服`。最长 100 |

`deviceTypes[]`。`deviceType` 与证书设备不是同一套，没有 `1` / `2`：

| 字段 | 必填 | 说明 |
|------|------|------|
| `deviceType` | 是 | `4` 手机 · `5` 平板 · `8` 智慧屏 · `12` 智能手表 · `14` 运动手表 · `19` PC/2in1 |
| `appAdapters` | 否 | 字符串 `"5"` 平板 · `"19"` PC/2in1。`deviceType` 为 `4` 时系统默认兼容平板，不必再写 |
| `remoteControl` | 否 | 仅智慧屏（`deviceType` 为 `8`）。`"1"` 表示遥控器 |

`versionVocs[]` 三项都必填，每项最长 32：

| 字段 | 说明 |
|------|------|
| `versionId` | 版本 ID |
| `packageId` | 软件包 ID |
| `vocId` | 问题工单 ID |

```json
{
  "defaultLang": "zh-CN",
  "harmonyChildType": 10000004,
  "kindMainTag": 15000075,
  "kindSubTags": [15000078],
  "privacyPolicy": "https://example.com/privacy",
  "appNetType": 1,
  "publishCountry": "CN",
  "appTariffType": "6",
  "developerWebsite": "https://example.com",
  "customInfo": {
    "phone": "0086-13700000000",
    "email": "support@example.com",
    "qqNum": "10000",
    "internalPath": "我的 > 帮助与客服"
  },
  "deviceTypes": [
    { "deviceType": 4 },
    { "deviceType": 8, "remoteControl": "1" }
  ],
  "privacyRightsUrl": "https://example.com/rights",
  "registeredDclType": 0,
  "registeredIdType": 1,
  "registeredIdNumber": "<统一社会信用代码>",
  "registeredEntity": 1,
  "registeredEntityName": "<主办单位名称>",
  "privacyAgreementId": "<隐私协议ID>",
  "userAgreementUrl": "https://example.com/terms",
  "userAgreementIds": ["<协议ID>"],
  "encrypted": 1,
  "isAiGenerate": 1,
  "aiTypes": [1],
  "testUserName": "<审核账号>",
  "testUserPassword": "<审核密码>",
  "appRemark": "<审核备注>",
  "appReviewPhoneInfo": { "account": "13700000000" },
  "appReviewEmailInfo": { "account": "owner@example.com" },
  "appReviewName": "<应用负责人>",
  "versionVocs": [
    { "versionId": "<versionId>", "packageId": "<packageId>", "vocId": "<vocId>" }
  ]
}
```

游戏另加 `publicationNumber`。元服务需要设备联动时另加 `selfTestVideos`，值是字符串而不是对象，例如 `{"<objectId>":"<文件名>"}`。应用不要传这个字段。`developer info is necessary` 时邀请测试也要带 `appReviewName`、`appReviewEmailInfo`、`appReviewPhoneInfo`。上面示例只说明字段形态。

写完用 `publish app-info -a <appId> -l zh-CN` 回读，`.appInfo.harmonyChildType` 非空才算设上。`test version-submit` 返回 `204144757`，或 msg 含「请到 HarmonyOS 开发者中心页面 选择 HarmonyOS 分类」、`category information is incorrect`、`select harmony category` 时走这里更新分类，不要按报错文案打开网站。`registeredIdType and registeredIdNumber can not be null` 补备案字段，和上面的应用负责人不是同一件事。

`file-info-update` 即 `PUT /api/publish/v3/app-file-info`。图片、视频、证书先 `upload file` 拿到 `.objectId`，再写入 body。拿不准结构时看 `connect-api-cli publish file-info-update --help`，不要按文档里的 Java 示例去试。

**不要**使用 Java 示例里的 `files`、`fileType`、`fileDestUrl`。那不是本接口的 body。邀请测试的图标在 `test version-update` 的 `deviceMaterials.appIcon`，不在这里，也不要为测试版写 `screenShots`。

`objectId` 来自 `upload file -a <appId> -f <文件> --no-bind` 的 stdout `.objectId`。不要填本地路径。`.app` 软件包不要走本命令。

`-r` 是 query，不是 body：`1` 全网（默认）· `7` 企业非公开发布。不要传测试用的 `6`。`--release-phase`：`0` 全网（默认）· `3` 分阶段。

Body 字段全部可选，只传要改的列表。下面这些列表都是 `LangFileInfo[]`，每种最多 20 个语言：

| 字段 | 内容 |
|------|------|
| `appIconList` | 应用图标。每个设备只能 1 个 objectId，且须与软件包内图标一致 |
| `screenShotList` | 介绍截图。与 `introVideoList` 在同一语言、同一 `deviceType` 下 `showType` 必须相同 |
| `introVideoList` | 介绍视频。最多 3 组，`objectIdList` 按视频、海报交替 |
| `rcmdVideoList` | 推荐视频。每个设备 1 个视频再跟海报 |
| `rcmdPicList` | 推荐图片。智慧屏按 396×223、414×573、1920×1080、880×494 的顺序 |
| `updateScreenShotList` | 更新说明截图 |
| `updateVideoList` | 更新说明视频。先视频再海报 |

`LangFileInfo` 与其中的 `fileInfoList[]`：

| 字段 | 必填 | 说明 |
|------|------|------|
| `lang` | 是 | 如 `zh-CN`、`en-US`。最长 8。更新图片或视频时必填 |
| `fileInfoList` | 是 | 按设备拆开，最多 20 条 |
| `fileInfoList[].deviceType` | 是 | `4` 手机 · `5` 平板 · `8` 智慧屏 · `12` 智能手表 · `14` 运动手表 · `19` PC/2in1。不要用证书设备的 `1`/`2` |
| `fileInfoList[].objectIdList` | 是 | 1–10 个 objectId，每项最长 512 |
| `fileInfoList[].showType` | 截图和介绍视频要填 | `0` 竖屏 · `1` 横屏 |

介绍视频的 `objectIdList` 必须先视频再海报，交替，最多 3 组：`[视频1, 海报1, 视频2, 海报2]`。推荐视频和更新视频各 1 组：`[视频, 海报]`。

```json
{
  "appIconList": [
    {
      "lang": "zh-CN",
      "fileInfoList": [
        { "deviceType": 4, "objectIdList": ["<icon-objectId>"], "showType": 0 }
      ]
    }
  ],
  "screenShotList": [
    {
      "lang": "zh-CN",
      "fileInfoList": [
        {
          "deviceType": 4,
          "showType": 0,
          "objectIdList": ["<shot-1>", "<shot-2>", "<shot-3>"]
        }
      ]
    }
  ],
  "introVideoList": [
    {
      "lang": "zh-CN",
      "fileInfoList": [
        {
          "deviceType": 4,
          "showType": 0,
          "objectIdList": ["<intro.mp4>", "<poster.jpg>"]
        }
      ]
    }
  ]
}
```

这些是 `file-info-update` 的字段规格。手机竖屏介绍截图至少 3 张、最多 10 张，分辨率 1080×1920。不要把图标复制三遍，也不要生成假图。同一语言、同一设备只选一个方向。

其他 body 字段（不是 `LangFileInfo`）：

| 字段 | 说明 |
|------|------|
| `elecCertificate` | 电子版权证书 PDF 的 objectId，最长 512 |
| `certificateList` | 版权或代理证书 objectId，最多 10 个 |
| `publicationList` | 版号证明 objectId。接口数组最多 10；文件要求最多 5 张 |
| `packagePermissionIntroVideoList` | 最多 100。`{ "lang", "permissionName", "deviceType", "objectId" }`。是单个 `objectId`，不是 `objectIdList`。权限描述、设备范围、理由从软件包读取，不要写 |
| `otherCertificatesURL` | 授权书等材料 **zip** 的 objectId。仅 HarmonyOS 应用，不支持元服务。zip ≤200MB，解压 ≤1GB，目录 ≤3 层，只能有 JPG/JPEG/BMP/PDF，累计 ≤200 个 |

```json
{
  "packagePermissionIntroVideoList": [
    {
      "lang": "zh-CN",
      "permissionName": "<权限标记字符串>",
      "deviceType": 4,
      "objectId": "<video-objectId>"
    }
  ]
}
```

素材规格（[应用文件要求](https://developer.huawei.com/consumer/cn/doc/App/agc-help-connect-api-appendix-requirement-0000002271160693)）。写 body 前按设备备文件，不要等接口报分辨率再改。

| 素材 | 手机 | 平板 |
|------|------|------|
| 图标 | 1 张，216×216 或 1024×1024；PNG≤3MB，WEBP≤100KB | 同手机 |
| 介绍截图 | 3–10 张。竖屏 1080×1920，横屏 1920×1080。PNG/JPG/JPEG≤5MB，WEBP≤200KB | 3–10 张。竖屏 1280×1920，横屏 1920×1280 |
| 介绍视频 | 1–3 个。竖屏 720×1280 或 1080×1920，横屏 1280×720 或 1920×1080。MOV/MP4≤500MB，15 秒–2 分钟 | 竖屏 1280×1920，横屏 1920×1280 |
| 介绍视频海报 | 与视频数量相同，紧跟对应视频。竖屏 450×800，横屏 800×450 | 同左 |
| 推荐视频 | 1 个，1600×1200 或 1200×900 | 同手机 |
| 推荐视频海报 | 1 张，不小于 960×720，宽高比 4:3 | 同手机 |

PC/2in1（`deviceType` 19）介绍截图 3–10 张、1920×1280，不支持介绍视频。手表（`12`/`14`）截图 4–8 张、840×840。智慧屏（`8`）截图 5–8 张、1920×1080；推荐图片 4 张，顺序固定为 396×223、414×573、1920×1080、880×494。更新截图和更新视频为 1920×1080，手机、平板、PC 支持。

### 包绑定与上架

| 子命令 | 必填 | 可选 | 备注 |
|--------|------|------|------|
| `package-update` | `-a`、`--file-name`、`--object-id` | `-r`、`--release-phase` | 把 OBS 上的包上报到 HarmonyOS 开发者中心；`objectId` 来自 `upload file`。上传 `.app` 且非 `-r 6` 时 `upload file` 会自动调用本接口 |
| `release-time` | `-a`、`--change-type` | `--release-time`、`-r` | `--change-type`：`2` 立即上架 · `3` 改定时 |
| `submit` | `-a` | `--body`、`-r`、`--release-phase`、`--remark`、`--release-time` | **提交发布审核** |
| `cancel-review` | `-a`、`-v` versionId | — | 取消审核中版本 |
| `shelf-off` | `-a`、`--reason` | `-r` | 下架 |

### 资质与协议

| 子命令 | 必填 | 可选 |
|--------|------|------|
| `qual-submit` | `-a`、`--body`（含 `tagQualInfos`） | — |
| `qual-update` | `-a`、`--body` | — |
| `qual-cancel` | `-a`、`--task-id` | — |
| `qual-delete` | `-a`、`--tag-ids` | — |
| `agreement-create` | `-a`、`--body` | — |
| `agreement-update` | `-a`、`--body` | — |
| `privacy-update` | `-a`、`--body`（含 `id`） | — |
| `privacy-submit` | `-a`、`--id` agreementId | `--require-confirm`（`0`/`1`） |

`agreement-create` 即 `POST /api/publish/v2/agreement`，`privacy-update` 即 `PUT /api/publish/v2/agreement`。`appId` 走 header，用 `-a`，不放进 body。

隐私政策 body：

| 字段 | 必填 | 说明 |
|------|------|------|
| `type` | 创建时必填 | `1` 隐私政策 · `2` 用户协议。更新不传 |
| `templateType` | 否 | 创建时选模板：`1` 元服务 · `2` 应用。更新不传 |
| `id` | 更新时必填 | 协议 ID，最长 32。创建返回 `.id` |
| `defaultLang` | 否 | `zh` · `en` · `ug` · `bo` · `zh-Hant-HK` · `zh-Hant-TW`。默认语言须有对应正文 |
| `agreementInfos` | 否 | 多语言正文，最多 100 条。完整正文检查时要提供；更新只传要改的字段 |

`agreementInfos[]`：

| 字段 | 必填 | 说明 |
|------|------|------|
| `lang` | 是 | 语言，取值同 `defaultLang` |
| `baseInfo` | 否 | `name` 协议名称，最长 100；`appName` 应用名；`companyName` 主体；`briefDesc` 简介；`effectiveTime` 生效时间，毫秒时间戳。创建时省略生效时间会报 `invalid effect time` |
| `personalInfo` | 否 | 按真实业务选择服务方式、收集场景、推荐或广告等分支 |
| `devicePermissions` | 否 | 权限分组、具体权限及用途。非空时每项须含 `permissionName`、`permissionDesc`，否则 AAS 提交失败 `204144780` |
| `thirdSdkInfo` | 否 | `sdkInfos[]`，SDK 名称、供应商、用途、版本和隐私声明等 |
| `thirdSharedInfos` | 否 | 三方共享的接收方、用途、信息种类及隐私链接等 |
| `extInfo` | 否 | 联系方式、存储与跨境、用户权利入口、儿童保护及自定义章节等 |

表中可选只表示接口允许保存草稿，不表示正文已完整。正式正文从应用真实信息整理，未知项先补充，不能填示例值。创建返回 `204144854` 表示已有隐私草稿，先查询并确认目标 ID，再更新，不要反复创建。

`privacy-submit` 即 `PUT /api/publish/v2/agreement/submit`。`--require-confirm`：`0` 不弹窗 · `1` 弹窗；省略用服务端默认值。提交后回查 `.status == 2` 且 `.urls` 非空，再核对网页正文。被在架版本关联的协议修改后需审核通过才生效；被审核中应用关联时不能编辑。

```bash
connect-api-cli publish privacy-list -a "$APP_ID" --name '<协议名>' --status 1
connect-api-cli publish privacy-update -a "$APP_ID" --body privacy-update.json
connect-api-cli publish privacy-submit -a "$APP_ID" --id "$AGREEMENT_ID" --require-confirm 0
```

### 协议本地工具

| 子命令 | 必填 | 可选 | 产出 |
|--------|------|------|------|
| `privacy-check` | `--body` | `--test-data`，仅测试时允许模拟内容 | `.valid`、`.contentReady`、`.simulated`、`.issues[]` |
| `privacy-example` | `--out` | `--template`（`app`/`atomic`，默认 `app`）、`--scenario`（`basic`/`extended`，默认 `basic`）、`--id` | 本地测试 JSON；带 `--id` 生成更新正文，否则生成创建正文 |

两条都不发请求。`privacy-check` 默认拒绝模拟标记，结构错误或内容缺项也返回非零。`.valid` 检查类型与长度，`.contentReady` 检查本地完整性建议，均不代表服务端可生成或审核通过；`.submissionReady` 始终为 false。`privacy-example` 只用于测试，不覆盖已有文件，不作为正式正文来源。

---
