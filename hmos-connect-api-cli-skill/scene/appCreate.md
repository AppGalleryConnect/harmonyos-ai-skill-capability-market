# 创建应用

先过 [SKILL.md](../SKILL.md) 的登录门禁。参数与枚举见 [commands/publish.md](../commands/publish.md) 的 `app-id`、`app-create`、`project list`。

1. `publish app-id -p <包名> --package-types 7`。`.appids[0].value` 非空就用这个 `appId`，再 `publish app-info -a` 看 `.appInfo.releaseState`。不要创建。
2. 这次 `appids` 为空：再查一次不带 `--package-types` 的 `app-id`。仍为空就看 `project list` 的 `.projectList[].appList[]`。`packageName` 与当前包名相同的那条属于本账号，用它的 `appId` 和所在项目的 `projectId` 复用。不要 `app-create`，不要改包名。
3. `app-create` 返回包名已占用（msg 含 `The app pkg's name has been used`）：不要立刻改包名，也不要再创建。先按第 2 步在本账号里找。找到就复用该应用。`app-id` 和 `appList` 都对不上，才是别的账号占用，这时再让用户换包名。禁止编造 `appId`。空 `appids` 本身不能说明包名不属于当前账号。
4. 确认本账号没有这个包名、需要新建时，先弹框让用户设置应用名称。这张弹框只收应用名称。用户提交前不要 `app-create`。提交后的字符串原样作为 `--app-name`，也就是请求体里的 `appName`。不要用包名、工程目录名、字符串资源或示例 `Demo` 代替，禁止编造。
5. 然后 `project list`。`.projectList` 为 **0 条**：不传 `--project-id`。服务端会用第 4 步的应用名称先创建同名项目，再创建应用。不要再弹框选项目。
6. **正好 1 条**：直接用这一条的 `projectId`，`publish app-create --app-name <第 4 步的名称> --project-id <该 projectId>`。不要弹框选项目，不要省略 `--project-id`。
7. **≥2 条**：默认用第一项。另弹框确认项目名称，不要和应用名称放在同一张弹框里。用户确认后才 `publish app-create --app-name <第 4 步的名称> --project-id <第一项的 projectId>`。未确认就停。禁止不经确认挑项目。应用名称不要在这张弹框里重问。
8. `--parent-type`：`13` 应用，`2` 游戏。`--installation-free`：`0` 应用（必须 `-p` 包名），`1` 元服务（不传包名）。
9. 成功：`.ret.code == 0` 且 `.appId` 非空。已复用的应用不必再看这一步。

已有应用要改分类、负责人、备案或软件包，走 [appInfo.md](appInfo.md)，不要在这里重走创建。
