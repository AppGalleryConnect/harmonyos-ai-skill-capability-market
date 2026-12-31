# 版本变更查询

仅询问版本差异、changelog 或某版本引入的变更时，调用[内置查询工具](../../scripts/changelog/cli.mjs)。无需工程、SDK 或 taskFile。默认先获取知识库索引。按 `entryKey` 和 `sha256` 从用户级共享缓存、随包资料依次复用正文，缺失时用完整标题获取。即使本地时间较晚，也采用经过校验的远程清单。共享目录 `~/.harmonyos-api-upgrade-adapter/changelogs/` 只保留一套资料。新索引和全部正文准备完成后统一替换，更新中途失败时保留原目录。答复只说明查询范围、各版本阶段统计、未定条目和 `warnings` 中的缺口，不描述资料来自知识库、共享缓存还是随包资料。没有取得在线索引时，不要将结果称为官网最新清单。

版本区间和单版本查询默认交付 CSV，即使用户只问“有哪些变更”。用 `--output` 直接生成，沿用用户指定的路径。未指定时使用会话交付目录，宿主未提供该目录时使用当前工作目录。区间文件可命名为 `HarmonyOS-API12-API26-变更清单.csv`。核对成功输出的实际路径和条目数，在答复中说明查询范围、各版本阶段统计和未定条目。交付物写为「版本变更清单（`HarmonyOS-API12-API26-变更清单.csv`）」，使用实际文件名，不附链接，下方列出交付目录。用户明确只要文本、JSON 或不写文件时，省略 `--output`。

## 知识库资料约定

使用现有 `harmonyos-api-adapter` 场景及 MCP 端点，可用 `HARMONYOS_KNOWLEDGE_SERVICE_BASE_URL` 指定服务地址。先发布各条变更的完整 Markdown，最后发布 `changelogs-index.md`。上传时附加 YAML 发布元数据。索引的 YAML 标题为 `HarmonyOS API 官方变更索引`，正文包含摘要和唯一的 JSON 代码块。随包和共享缓存继续使用 `changelogs-index.json`。

按完整标题搜索后，先筛选当前场景的 `parent`。索引文件主名必须为 `changelogs-index`，正文文件主名必须与索引中 `path` 的文件主名一致。例如 `155.md` 匹配 `155#0`，排除 `case-155#0`。比较时忽略目录、大小写、可选的 `.md` 和末尾的 `#数字`。仅接受以 `kms-rag/harmonyos-api-adapter/` 开头的标识，后续目录层数不限。按完整标识去重，保留目录和编号。唯一命中后才用首次返回的原始 `parent` 调用 `getDocumentsById`，核对返回的文档标识，要求独立字段 `doc.title` 与索引标题或条目 `title` 逐字一致。缺失或歧义时按离线规则回退。

代码块内的索引使用随包 v2 结构，沿用稳定的 `entryKey`，包含全部有效条目。确需删除随包条目时，在索引顶层 `deletedEntryKeys` 列出已确认删除的 `entryKey`，未声明的随包条目缺失视为索引不完整。

变更正文从 `**基本信息**` 开始。发布时按本地 Markdown 的 UTF-8、LF 内容计算 `sha256`，按同一文件确定 `startLine`，不计上库 YAML。查询时比较索引中的 `sha256` 判断是否需要下载。全文下载用独立的 `title` 字段核对文档身份，正文以接口 `content` 返回的 Markdown 为准。

每篇正文的 `mdUpdatedAt` 使用带时区的 ISO 8601 时间，如 `2026-12-15T10:30:00+08:00`。正文变化时同步更新时间和 SHA-256。仅调整索引字段时保留原正文时间。新增资料需明确版本阶段。维护方保证当前索引完整且唯一，更新索引不能替代新平台的 SDK 版本支持或 DevEco 规则包。

设置 `HARMONYOS_KNOWLEDGE_OFFLINE=1` 时跳过知识库查询。离线、知识库索引不可用或索引校验失败时，逐条比较缓存与随包资料。保留双方独有的有效条目，排除已确认删除项。同一条目选时间较晚的正文，时间相同或缺失且哈希冲突时使用随包正文并提示。缓存损坏或合并后无法完整校验时使用整套随包资料。

## 查询入口

```console
node "<skill-root>/scripts/changelog/cli.mjs" list
node "<skill-root>/scripts/changelog/cli.mjs" query --from 12 --to 26 --output "HarmonyOS-API12-API26-变更清单.csv"
node "<skill-root>/scripts/changelog/cli.mjs" query --version "26.0.0 Beta2" --output "HarmonyOS-API26-Beta2-变更清单.csv"
node "<skill-root>/scripts/changelog/cli.mjs" query --version 18 --kit "UX 视觉/交互" --format json
```

CLI 默认在标准输出显示 Markdown，`--format json` 返回完整 `{ok,result}`。传入 `--output` 时，Markdown 提供摘要及实际 CSV 路径，JSON 追加 `outputCsv`。同路径同内容可复用，同名文件内容不同时另存并返回实际路径。`query` 必须选择 `--from/--to` 或 `--version`，不能混用。版本支持 API 等级、完整版本号或唯一平台前缀；多命中列出候选，由用户明确版本。Kit 按查询返回的真实名称过滤。

## CSV 字段

CSV 使用 UTF-8 BOM。每条确定纳入的官网变更占一个物理行，字段内的换行替换为空格，标题完整保留。长文本的溢出显示由表格软件控制。零条目仍生成表头，精确阶段区间中归属未定的条目在查询摘要和 JSON 中单列。

| 列 | 内容 |
| --- | --- |
| `Changed in SDK` | 平台版本、API 等级及已确认的阶段。 |
| `Affected Versions` | 官网页面明确的生效条件，例如 `ALL`、`targetSdkVersion ≥ 6.1.0(23)` 或工具版本条件。 |
| `Title` | 带超链接的官方标题，优先链接条目，缺少可核实锚点时链接来源文档。 |
| `Change Type` | 官方资料类别 `OS API Behavior Change` 或 `UX Style and Effect Change`。 |

官网未给出生效条件时，`Affected Versions` 留空。

## 区间与资料覆盖

- 不带通道的区间按平台版本 `(from,to]` 查询：13→20 排除 API13 的全部阶段，纳入 API14 至20的已收录条目。与工程扫描默认展开到精确阶段的方式分别处理，不改变扫描参数。
- 指定通道时两端必须都明确 Beta/Release 等阶段，再按阶段顺序比较。倒序报错；相同端点为空区间，不能用它查询单版。
- `--version 20` 列出该平台所有已收录阶段；带阶段则只列确定匹配项。
- 版本阶段取索引中已核实的官方来源。阶段未知且影响区间边界时列入 `unplacedEntries`。严格位于两端平台之间，或其平台高于起点且终点为本平台 Release 时可以确定纳入。本平台 Release 起点之后不会再包含该平台条目。
- 支持范围内无条目表示该版本没有声明行为变更，例如API24返回零条目，不显示资料缺失。`missingVersions`和`missingStages`为兼容旧调用保留为空数组。`unknownChannelCount`表示已纳入条目中仍未标阶段的数量；已有条目但阶段无法确认时显示阶段归属未定，不冒充零条目。

读取随包资料时，正文丢失或哈希异常会导致查询失败。查询保留可唯一核实的官网条目链接和 ID 供规则包比对。工程业务适用性由扫描后的工程评估确定。

用户进一步要求工程适配时，按对应完整流程初始化任务、扫描或导入原 CSV，逐调用读取完整官方章节和工程；查询结果不能转成原始扫描行。

行为扫描使用本任务冻结的精确(from,to]查询并与实际DevEco同区间规则包条目比对，结果保存在扫描JSON的officialComparison。规则包已有条目但无affected APIs与确实缺规则分开，不能按CSV是否命中判定覆盖。仅对同区间内确认未覆盖的 SD2025020721034、328、SD2026032368425 进行[自动补评](../upgrade/rule-gap-review.md)。
