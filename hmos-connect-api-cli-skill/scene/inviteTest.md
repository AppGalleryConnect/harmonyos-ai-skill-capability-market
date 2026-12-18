# 邀请测试

正式上架不要进这里，走 [launch.md](launch.md)。本节包含邀请测试和公开测试。用户说「应用分享 / 分享应用 / 分享链接」时：先提示「应用分享走邀请测试流程」，然后按邀请测试（`--test-type 3`）自动继续，不要停下来等确认，不要当成公开测试，也不要只查/编造分享链接。发布证书和 release `.app` 的构建与 launch.md 相同（含打包前图标确认），上传改用 `-r 6`。不要为素材去装机截图。字段和 `version-submit` 错误码以 [commands/test.md](../commands/test.md) 为准，分类和负责人的字段在 [commands/publish.md](../commands/publish.md)。

## 缺的资料一次弹框

这张弹框只收还缺的应用负责人：姓名、邮箱、手机。邀请测试先填这三项并写入，再继续后面的群组和隐私协议方式，不要停下来等隐私正文。不要把公司主体、隐私政策联系方式、群组、隐私协议方式放进这张表单。不要把发布证书的签名证书密码、别名、`.p12` 路径，或应用图标放进来。密码按 [signature.md](signature.md) 单独弹框，提示必须是「请输入签名证书密码」，并且要在这张提审弹框之前问完、签完包。

提审前先读 `publish app-info`。没有应用负责人时，弹框要姓名、邮箱、手机，三项一起要，用户提交后立刻写入并继续。不要在对话里逐项追问，不要结束本轮。分类仍按 [commands/publish.md](../commands/publish.md)：查应用游戏分类附录，对不上再问用户要哪一类，不要按报错文案打开网站。

| 缺什么 | 弹框要什么 | 写到哪里 |
|--------|------------|----------|
| 没有应用负责人 | 姓名、邮箱、手机，三项一起要 | `publish app-info-update` 的 `appReviewName`、`appReviewEmailInfo.account`、`appReviewPhoneInfo.account` |

## 邀请测试先选群组和隐私协议方式

只对邀请测试（`--test-type 3`）。公开测试不要选群组，不要 `group-add`，也不弹隐私协议方式。在 `version-update` 之前做完。`groupInfos` 只用这里确定的 `groupId`，禁止编造，不要默认新建。

1. `test group-list -a`。成功看 `rtnCode == 0`，群组在 `.groups[]`（`groupId`、`groupName`、`addedTestersNum`）。
2. **弹框**让用户选群组：复用已有群组，或新增群组。已有群组列出名称、`groupId` 和成员数。列表为空时只给新增，并说明当前没有可复用的群组。不要和签名证书密码、应用图标、应用负责人放在同一张表单里。这一步不收隐私协议方式。
3. 空 body 401（见 [commands/errorcode.md](../commands/errorcode.md)）：不要 logout，不要停掉提审。弹框改为「新增群组」或「填写已有 groupId」。
4. 用户没选群组就停。不要自己替用户选，不要自己起名新建。复用：用用户选中的 `groupId`，不要再 `group-add`。新增：同一次弹框收集群组名称，再 `test group-add -a --name`。`groupId` 用返回的 `.groupId`（成功看 `rtnCode == 0`）。
5. 选定群组后看成员。复用用该组的 `addedTestersNum`。没有这个字段，或 `groupId` 是用户手填的，再 `test group-user-list -a -g`，看 `.testerInfo`。下面任一情况都算空：`addedTestersNum` 为 0、`.testerInfo` 为空、或刚 `group-add` 的新群组。
6. 成员为空就再弹框，提示「该测试群组还没有成员，请新增测试群组成员」。要华为账号：外部群组手机号写成 `86-手机号`，或邮箱；昵称可选。用户提交后立刻 `group-user-add`，每个账号一次。成功看 `rtnCode == 0`。禁止编造账号。只有用户明确说稍后用邀请码添加，才继续提审。不要静默跳过这次提示。这一步只补成员。
7. 群组确定后，再弹框让用户选隐私协议方式：隐私托管，或自定义隐私政策。选自定义时这次弹框一并收集真实隐私政策网址。用户没选就停，不要自己替用户选。`.appInfo.privacyPolicy` 已经有网址，或账号里已经有托管协议，也不能跳过。不要和签名证书密码、应用图标、应用负责人、群组放在同一张表单里。选完立刻处理，处理完再继续提审。不要结束本轮。
   - **隐私托管**：先确认应用负责人已经写入。没有就回到上面的负责人弹框，只补姓名、邮箱、手机，写完继续，不要改口索要公司主体。然后走 [privacy.md](privacy.md)。编排联系方式时单独弹框，把已经填写的负责人姓名、邮箱、手机列成一个选项，请用户确认是否用作隐私政策联系人。确认后写入 `extInfo.contactInfo.email` 和 `extInfo.contactInfo.phoneNum`。用户不确认就在这次弹框里改邮箱和电话。公司主体按 [privacy.md](privacy.md)，不要在这里另收一套。不要再要一遍应用负责人，不要用「以下事实我不能编造，请一次性提供」中断流程。工程若是默认模板（仅显示文本、无网络、无权限、无第三方 SDK），把「按不收集个人信息、无第三方共享编排」放进同一次确认，用户指出不符再改；不要为此单独停一轮。然后用目标应用真实信息编排、检查、创建或更新、提交并回查。已有符合本次业务的正式协议就复用，不要为这次邀测另建一份；正文里已有主体和联系方式时，只请用户确认，不要当空项重填。不要用模拟测试协议。回查 `.status == 2` 且 `.urls` 非空后，展示格式按 [privacy.md](privacy.md)：`[隐私政策](<url>)已托管完成，请核对`，不要贴裸链接。把核对过的托管链接写入这次 `version-update` 的 `extInfo.privacyPolicy`，把协议 ID 写入 `publish app-info-update` 的 `privacyAgreementId`（同时带上 `publishCountry`、`encrypted`）。邀请测试的版本 `extInfo` 不要写 `privacyAgreementId`。托管链接没出来就停，不要改口向用户要一条自定义网址。
   - **自定义隐私政策**：不要走 [privacy.md](privacy.md)，不要创建或提交托管协议，不要写 `privacyAgreementId`。用这次弹框里用户给的真实网址，写入 `extInfo.privacyPolicy`。最长 512。不要编造，不要用托管协议的 `.urls` 顶替。

公开测试只在 `.appInfo.privacyPolicy` 为空时向用户要真实网址，写入 `extInfo.privacyPolicy`。

`group-user-add` 的 `--body`（UTF-8 无 BOM）：

```json
{
  "groupId": "<上面确定的 groupId>",
  "hwAccount": "<用户给的华为账号>",
  "nickName": "<可选>"
}
```

## 顺序

1. 按 [launch.md](launch.md) / [signature.md](signature.md) 做发布证书与 `assembleApp`（打包前图标确认在 launch.md）。
2. `test version-create -a --test-type <3 邀请 / 4 公开> --test-desc -r 6`。`.versionId` 为空就停。
3. `upload file -a -f <release .app> -r 6`。必须有 `.objectId`。`.bound == false` 是预期。不要传 `.hap`，不要用 `-r 1`。
4. `test pkg-add`。`file-name` 和 `objectId` 用上一步的返回，禁止编造。后面的 `pkgId` 是 `.pkgVersion[0]`，不是 `objectId`。
5. 邀请测试（`--test-type 3`）按上面的「邀请测试先选群组和隐私协议方式」：先弹框选群组；成员为空再提示新增测试群组成员；群组确定后再按该节第 7 点选隐私协议方式。`groupId` 用用户选定的那一个。公开测试跳过。
6. 直接 `upload file -a -f entry/src/main/resources/base/media/logo_generate.png --no-bind`（打包前已在 [launch.md](launch.md) 确认过，不要再 `icon-same`）。`.objectId` 作 `appIcon`；文件不存在就停。不要截图，不要写 `screenShots`。
7. **一次** `test version-update` 写完再提审。不要先 `version-submit` 再按报错逐项补。第 6 步没完成不要调用本命令。这次 body 直接带上：
   - `pkgId`、`deviceTypes`、`languages`（`appDesc`、`newFeatures`、`deviceMaterials.appIcon`）。`appIcon` 用第 6 步的 `.objectId`。写 `deviceTypes` 之前先读当前 product 打进包的各模块 `src/main/module.json5` 里的 `module.deviceTypes`（默认就是 `entry/src/main/module.json5`，跳过 `oh_modules`）。按 [commands/test.md](../commands/test.md) 的对照表逐项映射。版本支持设备与这个数组保持一致：列出来的都要写，没列的不要加，不要默认只写手机。文件或字段缺失就停。每种设备在 `languages[].deviceMaterials` 里各写一条，`deviceType` 用同一套数字。`wearable` 仍先问用户是智能手表还是运动手表。对照表里没有的值先问用户，不要猜
   - `distCountryList` 字符串 `"CN"`
   - `extInfo.privacyPolicy` 用上面选定方式得到的网址。邀请测试还没选「隐私托管」或「自定义隐私政策」，或还没有对应网址，就停。不要用 `app-info` 里已有网址代替用户刚选的方式。公开测试用弹框得到的真实网址，或 `app-info` 里已有的网址
   - `openTestInfo.startTime` 用当前毫秒，`endTime` 加 7 天。不要问用户。邀请测试最长 90 天，公开测试最长 30 天。提审前不要调用 `version-opentest`
   - 邀请测试再写 `openTestInfo.testTaskInfo`：`displayArea` 字符串 `"1"`，`needShareLink` 为 `1`，`groupInfos` 为上面选定的 `groupId`。`displayArea` 和 `needShareLink` 不要问用户。公开测试不要默认写 `testTaskInfo`
8. `publish compile-status`，`--pkg-ids` 用 `pkg-add` 的 `.pkgVersion[0]`。不要用 `package-info`，不要搜状态含义。
   - `0`：再 `version-submit`。
   - `2`：停。不要改包重传。
   - `1`：包还在解析。告诉用户一次「软件包解析中，每 5 秒再查，解析完成再提审」，然后继续。每隔 5 秒再查同一条 `compile-status`，直到变成 `0` 或 `2`。PowerShell 用 `Start-Sleep -Seconds 5`，bash 用 `sleep 5`。不要每 5 秒再报一次进度，不要说「本次不提」就结束本轮。`version-submit` 的 msg 含 `The pkg is not compiled completely` 时同样进入这个轮询，到 `0` 再提审。
9. `version-submit` 的请求体只有 `versionId`。`.ret.code == 204144692` 的具体原因在 msg 里，按 test.md 回到这次 `version-update` 或 `publish app-info-update`，不要改提交命令。`204144757` 按 publish.md 更新分类，不要按报错文案打开网站。`developer info is necessary` 用上面的提审弹框补负责人，不要改口让用户去控制台「应用上架 → 版本信息 → 联系方式」。**应用上架 → 应用信息 → 开发者服务信息**里的客服邮箱、客服电话和官网是选填，单独补它们清不掉这条错误。负责人还缺时，用上面的负责人弹框补齐后立刻再提审。不要改成公司主体、联系方式和负责人捆在一起的提示。隐私政策还缺时，按用户已选的方式补，不要改成把网址和负责人合在一起的表单。邀请测试还没选群组就回到「邀请测试先选群组和隐私协议方式」第 2 点，还没选隐私协议方式就回到第 7 点。提审未成功不要查询、也不要展示分享链接、邀请码和「测试版本列表」。

版本已经是「正在测试」或「等待生效」之后，才用 `version-opentest` 改时间、额度或追加分组。

## 提审成功之后

只有邀请测试 `version-submit` 的 `.ret.code == 0` 之后，才做下面这些。不要问用户要不要生成。禁止编造，不要轮询审核结论。生成和查询都没有的项写「暂无」。

```bash
connect-api-cli test invite-code-create -a "$APP_ID" -g "$GROUP_ID" --valid-days 30 --invite-limit 1000
connect-api-cli publish app-info -a "$APP_ID" -r 6 -v "$VERSION_ID"
```

给用户的总结里，下面四项可以用表格。分享链接和「测试版本列表」不要写进这个表格，也不要写进任何表格单元格。鸿蒙 PC 上表格里的 `[文字](链接)` 点不开。

| 告诉用户 | 取值 |
|----------|------|
| 审核状态 | 本次提交成功即「已提交审核」。不要写成审核通过 |
| 测试者 | `test group-user-list` 的 `.testerInfo`。空列表写暂无 |
| 邀请码 | `invite-code-create` 的 `.invitationCode`。成功看 `rtnCode == 0`。`businessCode == 100` 改 `invite-code-list`，不要再创建。仍然没有才写暂无 |
| 版本与群组 | `versionId`、上面选定的群组名称 |

表格结束后另起两段，不要并回表格：

1. 分享链接：`publish app-info -a -r 6 -v` 的 `.appInfo.shareLink`。空则写暂无。不要用 `public-link-query`。这是给测试者的地址，**必须把 https 原文完整贴出**（单独成段的裸 URL），禁止改成 `[文字](链接)` 或只写可点击文字，也不要改成控制台入口。链接下面必须单独写一句：「必须跟进至邀测审核通过后，才能分享邀请链接」。本次只是已提交审核，不要写成现在就可以分享。
2. 控制台入口按下面的写法单独成段。

`--valid-days` 文档仅支持 30 天，`--invite-limit` 默认 1000，最大 10000。`needShareLink` 为 `1` 只负责让服务端生成，地址不在 `version-update` 的响应里。`public-link-query` 返回 `rtnCode` 2 是 AppTest 权限，不是登录失效。已切换 AppTest 时 `invite-code-create` 不可用，改用公开链接里的 `inviteCode`。

`projectId` 优先从 `project list` 里 `appList` 含当前 `appId` 的那条取。新建应用后 `appList` 仍可能是空的，这时用 `publish app-info` 的 `.appInfo.projectId`，或这次 `app-create` 已经确认过的 `projectId`。缺 `appId` 或 `projectId` 就不要发。路径 `172249065903122945` 不变。只输出可点击文字，不要把 URL 原文贴出来。这一行必须在表格外面：

[测试版本列表](https://developer.huawei.com/consumer/cn/hdc-console/index.html#/app/172249065903122945?appId=<appId>&projectId=<projectId>)

公开测试提审成功只报审核状态和 `versionId`。不要生成邀请码或公开链接，也不给「测试版本列表」。
