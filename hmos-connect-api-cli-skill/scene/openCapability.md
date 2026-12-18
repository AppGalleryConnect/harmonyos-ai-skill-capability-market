# 申请 ACL 和开放能力

ACL 参数见 [commands/provision.md](../commands/provision.md)。开放能力用 `publish open-ability`，参数和 Kit 对照见 [commands/publish.md](../commands/publish.md)。两条申请不要互相代替。不要调用 `open apply`、`open service-info`。`appId` 来自 `publish app-id -p <包名>` 的 `.appids[0].value`。还没取到就不要发控制台入口。

给用户时只输出可点击文字，不要把 URL 原文贴出来，不要写入 token 或 Team ID。ACL 和开放能力管理只拼当前工程的 `appId`，不要拼 `projectId`。数据处理位置只拼 `projectId`，不要拼 `appId`。路径数字固定：ACL 是 `101653523124950066`，开放能力是 `101653523124950014`，数据处理位置是 `101653523124950070`。不要改回旧的 `101653523124950145`，也不要用 `#/app/`。需要人工验证时，审批以天计，给出入口后结束，不要轮询。

## ACL

用户说「申请某个权限」或点名一项受限能力时，就是本节。`module.json5` 的 `requestPermissions` 只是本地声明，没有 `acl-apply` 且 `.ret.code == 0`，这次申请不算完成。

1. `provision acl-eligible -a <appId>`。权限名从返回列表对上，不要凭记忆写死。
2. 用户没给申请理由时先问，不要编造理由后提交。
3. 把 `[{"name":"<权限名>","reason":"<用户给出的理由>"}]` 写成无 BOM 的 `acls.json`，再 `provision acl-apply -a <appId> --acls acls.json`。
4. `acl-status` 的 `status`：`0` 申请中，`1` 通过。不要轮询。
5. 成功后给出 [ACL权限申请](https://developer.huawei.com/consumer/cn/hdc-console/index.html#/home/101653523124950066?appId=<appId>)。

已授予的权限用 `provision acl-query -a <appId>` 查，可在 `profile-create` 时用 `--acls`（逗号分隔权限名，不是 JSON 文件）带入 Profile。`acl-eligible` / `acl-status` / `acl-query` 的空 body HTTP 401 见 [commands/errorcode.md](../commands/errorcode.md)。

## 开放能力

室内高精度定位、位置语义、围栏后台唤醒、获取蓝牙扫描信息、地图服务等走 `publish open-ability`。不要用 `acl-apply`，也不要改走 `open` 分组。Kit 名从 [commands/publish.md](../commands/publish.md) 的对照表取，禁止编造。

1. `publish open-ability -a <appId> --kits '["<Kit 名>"]'`。不要传 `--project-id`。用户点名的能力对应哪几个 `serviceName`，以对照表为准。
2. 退出码为 0，且这些 `serviceName` 都在 `open-service-success`，这次开通成功。
3. 出现在 `open-service-verify` 的项给出 [开放能力管理申请](https://developer.huawei.com/consumer/cn/hdc-console/index.html#/home/101653523124950014?appId=<appId>)。不要轮询。
4. stderr 报了该项失败，或退出码非零，就停。`code` 为 `203358325`，或 msg 含 `regionInfo is not exist`（形如 `open apply failed (code=203358325 ... project regionInfo is not exist!)`）时，项目未启用数据处理位置。给出 [数据处理位置及策略](https://developer.huawei.com/consumer/cn/hdc-console/index.html#/home/101653523124950070?projectId=<projectId>)，告诉用户先启用数据处理位置。链接只拼本次 `projectId`，取 `publish app-info` 的 `.appInfo.projectId`；没有时用 `project list` 里 `appList` 含该 `appId` 的唯一项目。禁止编造，不要拼 `appId`。给出入口后停止，不要重试开通。

定位类能力让开发者先看[开放能力申请准备](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/location-apply-open-capability#开放能力申请准备)，再调用本命令。
