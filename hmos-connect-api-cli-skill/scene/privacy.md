# 隐私政策正文与协议管理

正式正文以应用真实事实编排。先读应用源码、配置、现有隐私政策和开发者提供的信息；未知项列为待补充，不用示例补齐。`privacy-example` 仅用于用户要求的测试，不作为生产正文的输入。测试协议 ID 和托管链接也不能直接作为正式协议关联到应用。邀请测试只有用户在 [inviteTest.md](inviteTest.md) 群组确定后的隐私协议方式弹框里选了「隐私托管」才进本节。选「自定义隐私政策」时不要编排、创建或提交托管协议，网址在那次弹框里收。

CLI 负责认证、接口调用和本地检查；源码理解、事实整理及正文写入 JSON 由调用本 Skill 的 Agent 完成。目前没有 CLI 自动扫描工程或一键从应用生成真实正文的命令。

## 1. 提取事实并编排正文

确认目标数字 appId、应用工程目录、应用还是元服务、默认语言及协议名称。读取目标应用信息，避免将其他应用的权限或 SDK 带入。按需读取现有协议作为编辑基础，但先核实它是否为正式正文。

| 正文路径（相对 agreementInfos[i]） | 内容来源 |
| --- | --- |
| `baseInfo` | 名称、应用资源和产品说明；`companyName` 见下面主体规则；`effectiveTime` 为真实计划生效时间的毫秒时间戳 |
| `personalInfo.fullServiceMode` | 应用真实功能、个人信息种类、隐私设置入口。`personalCollectType` 的含义需要模板或真实控制台请求依据，不能因示例是 `"1"` 就自动填 1 |
| `personalInfo.requiredInfo/recommendInfo/adsInfo` | 元服务采集场景、推荐/广告调用及关闭入口；按实际业务选择适用分支 |
| `personalInfo.contractObligationMode/lawRegulationMode` | 开发者确认的处理依据及业务场景 |
| `devicePermissions` | `module.json5`、权限申请代码和具体业务用途；只声明的权限不能直接等同于已采集数据。非空条目每项须含 `permissionName`、`permissionDesc`，缺 `permissionDesc` 提交会触发 `204144780` |
| `thirdSdkInfo.sdkInfos` | **保持 `[]`**。华为 Kit / SDK 披露不要写入本数组：实测非空提交会稳定返回 `204144780`（AAS 生成失败）。把名称、提供方、处理信息、用途、保留期限和官方说明链接写进 `extInfo.customInfo.customInfos` |
| `thirdSharedInfos` | 实际服务商、网络接口、共享用途、信息种类与接收方隐私政策 |
| `extInfo.contactInfo` | 邀请测试先用已填写的应用负责人姓名、邮箱、手机作为选项请用户确认，确认后再写入 `email`、`phoneNum`。不要在选隐私协议方式之前用整段事实清单中断流程 |
| `extInfo.storageInfo` | 后端实际部署和数据保留策略；跨境、存储期限不能凭客户端源码推断或默认填 false / -1 |
| `extInfo.managePersonalInfo` | 访问、修改、删除、撤回同意、停止服务的真实 UI 或客服路径 |
| `extInfo.customInfo.customInfos` | Kit / SDK 披露走这里（见上）；儿童保护、其它自定义章节、版本变更仍按真实适用情况填写 |

邀请测试的应用负责人在 [inviteTest.md](inviteTest.md) 先单独收齐并写入，隐私托管编排时不要再要一遍。联系邮箱和电话把这份负责人列成确认选项。个人开发者的 `companyName` 复用 `publish app-info` 的 `.appInfo.developerNameCn`（账号实名上的个人开发者名称）。该字段为空就停，不要编造，也不要放进这次确认。企业开发者的公司主体全称仍在这次确认里收。账号类型以用户说明为准；没说明时，`.appInfo.developerNameCn` 已是个人姓名就按个人开发者复用，仍分不清再问一次是个人还是企业。工程是默认模板时，把「不收集个人信息、无第三方共享」放进这次确认，不要单独停下来宣布。

为编排字段保留简要来源说明（源码路径、现有政策章节或开发者确认）。确认没有对应 SDK/共享/权限时才写空数组；“尚未查到”不能写成“没有”。目录 ID、链接、公司、联系方式、用途、存储和权利入口不能编造。缺少事实时，完成已有事实整理及缺口清单，先补充必要信息再写入或提交对应正式正文。

创建 JSON 的顶层为 `type:1`、`templateType:2`（应用）或 `1`（元服务）、`defaultLang`、`agreementInfos`；更新 JSON 顶层为 `id`、`defaultLang`、`agreementInfos`。`appId` 由命令行传入，内部服务的 channel、uid 等不放入正文。每条正文包含 `lang` 和适用的章节。

## 2. 检查并创建或更新

先运行 `publish privacy-check --body <真实正文.json>`。正式流程不使用 `--test-data`；此标记只允许明确测试中的模拟内容通过本地检查。

预检的 `valid/contentReady` 为结构和本地完整性检查；`submissionReady` 始终为 false，不能替代事实核实或服务端验证。未检出模拟标记也不证明数据真实。

```bash
connect-api-cli publish privacy-list -a "$APP_ID" --name '<真实协议名>'
```

同一 appId 有草稿时更新既有正式草稿，不重复创建。若只有先前测试草稿，不要拿它冒充正式协议。确认目标 ID 后：

```bash
connect-api-cli publish privacy-update -a "$APP_ID" --body privacy-update.json
# 没有草稿时使用创建 body：
connect-api-cli publish agreement-create -a "$APP_ID" --body privacy-create.json
```

两条按实际状态选一条。检查退出码、`ret.code` 和创建返回的 `id`。任何业务失败停止后续步骤。`204144854` 表示已有隐私草稿。`204144780`（AAS 生成失败）按正文排查后再更新并提交 **一次**：`sdkInfos` 非空则清空为 `[]` 并把披露改写到 `customInfos`；`devicePermissions` 非空则逐项补齐 `permissionDesc`（不只 `permissionName`）。本地 `privacy-check` 已拦截这两类缺口；仍失败则按下游故障停止，禁止原样重试，也不要反复改 `--require-confirm`。

## 3. 提交、回查及与应用流程衔接

在本次任务授权的提交范围内运行 `publish privacy-submit -a "$APP_ID" --id "$AGREEMENT_ID" --require-confirm <0或1>`。已有授权不重复询问；正文编辑请求不自动扩展为应用发布授权。

再用 `privacy-list --name <真实协议名> --ids "$AGREEMENT_ID"` 回查，确认 `status=2`、返回 `urls`。向用户展示时写成：`[隐私政策](<urls 里的地址>)已托管完成，请核对`。不要贴裸 `https://` 原文，不要写成「请核对网页正文：https://…」。链接单独成段，不要放进表格。SDK/共享等实际模板分支仍以服务端结果为准。

用户要求将正式协议用于目标应用时，回读 `publish app-info`，将确认过的协议 ID 写入 `app-info-update` 的 `privacyAgreementId`。更新应用 body 同时保留接口所需的 `publishCountry`、`encrypted` 等真实信息，参数见 [commands/publish.md](../commands/publish.md)。不自动切换发布类型；测试与正式版本上下文按原任务处理，不把 `-r 6` 塞入不支持它的接口。写入后再查 `app-info` 核对关联 ID。

协议完成不等于应用提交上架。正式上架继续 [launch.md](launch.md)，邀请/公开测试继续 [inviteTest.md](inviteTest.md)。已有正式协议且无需修改时直接复用，不为每次上传重建协议。
