# 查询行为变更案例

单组和批量查询优先使用预筛已核验的官方标题 `solutionSource.title`。缺少该字段时，核对扫描标题和精确版本。标题未命中时按同版本的 Rule ID 定位官方章节，取章节标题原文。存在歧义或来源冲突时先核实身份。查询词保留原有大小写、空格和标点。

主 agent 在派发前，用已核对的完整标题和当前任务的 `taskFile` 执行查询。`<skill-root>` 是包含主 `SKILL.md` 的目录。

```text
node "<skill-root>/scripts/cases/lookup.mjs" "<变更完整名称>" --task "<taskFile>"
```

## 多组查询

有多个分组时，优先使用批量入口。分组和查询回执均用 `--receipt-output` 写入任务内部目录的新文件，不用 Shell 重定向或 PowerShell 管道转存。确认标题及待派范围后，可直接传回执，也可按待派批次传数组，例如 `[{"groupId":"<分组ID>","titles":["<已核实的完整标题>"],"rowCount":15}]`。有多个标题或缺失时先核实唯一标题。已接收、免评组不传，`READY_TO_IMPORT` 自动略过。单组仍用上面的原入口。

```text
node "<skill-root>/scripts/csv/cli.mjs" prepare-assessment --task "<taskFile>" --project "<工程>" --mode upgrade --receipt-output "<分组JSON>"
node "<skill-root>/scripts/cases/lookup.mjs" --task "<taskFile>" --batch "<分组JSON>" --concurrency 3 --receipt-output "<案例回执JSON>"
```

按总行数从多到少启动查询，同名只查一次。默认并发 3，允许 1 至 4。遇到限流降低并发。支持异步的宿主可先查首批并派发，子任务运行时查询下一批。禁止用逐组同步子进程循环代替批量入口。

直接读取案例回执。退出码 0 表示整批执行完毕，逐个按 `results[].groupId` 关联输入，读取各自的 `status`、`source` 和正文路径。各项状态沿用下表的单次退出码，未命中只影响本组。同名分组共用查询结果，仍独立核对适用性。批量输入无效先修正，勿把整批当作未命中。

## 来源与回执

默认先查询知识库，唯一命中时使用实时案例并更新用户级缓存。设置 `HARMONYOS_KNOWLEDGE_OFFLINE=1` 时，单次和批量查询均跳过知识库查询，回执的 `knowledge.code` 为 `OFFLINE`。离线或知识库未返回唯一有效案例时，比较同标题缓存与唯一匹配的内置案例正文「基本信息」中的 `updatedAt`，使用更新时间较晚的一份。时间相同、缺失或无效时优先使用有效缓存。缓存缺失、不可读或内容无效时使用内置案例。

用户级缓存默认位于 `~/.harmonyos-api-upgrade-adapter/upgrade-cases/`，可用 `HARMONYOS_CASE_CACHE_DIR` 指定目录。每个完整标题对应一个 `<完整标题的 SHA-256>.json`，同一用户的各任务共享。文件只保存最近一次成功写入的知识库案例和获取时间 `fetchedAt`。获取时间不参与内容新旧比较。内置案例、未命中和查询失败均不写入缓存。

单独查询也可用 `--receipt-output` 保存回执。省略 `--task` 时回执包含正文。

在线查询用变更完整名称原文通过 MCP 搜索一次。查询参数不加「案例：」前缀。调用 `getDocumentsById` 前，只保留目标场景中 `parent` 文件主名以 `case-` 开头的候选。例如保留 `case-155#0`，排除 `155#0`。比较时忽略目录、大小写、可选的 `.md` 和末尾的 `#数字`。仅接受以 `kms-rag/harmonyos-api-adapter/` 开头的标识，后续目录层数不限。按完整标识去重，保留目录和编号。获取正文和记录证据均使用首次返回的原始标识。

按 `getDocumentsById` 返回的独立字段 `doc.title` 精确匹配 `案例：<变更完整名称>`。使用全角冒号，冒号后紧接名称。知识库命中时，证据中的标题保留「案例：」前缀，正文直接取自 `doc.content`。

需要查询内置案例时，可用[案例索引](upgrade-examples.md#案例索引)的「完整名称」链接优先定位本地文件。本地案例按「基本信息」中的 `title` 与查询逐字匹配。查询结束后结合规则身份、精确版本和官方来源核对案例适用条件。

主 agent 按 `groupId` 转交查询回执、任务 ID 和 `taskFile` 绝对路径。子 agent 只读访问回执指定的文件，按本次回执的 `source` 判断来源，命中时完整阅读正文。

| 退出码 | 来源与处理 |
| --- | --- |
| `0` | `knowledge` 为实时命中，`cache` 为缓存命中。打开 `cacheFile`，核对 `query`、`title` 和 `fetchedAt`，读取 `content`。记录 `title`、完整 `identifier` 和 `fetchedAt`。`knowledge` 中的兜底原因只供核对，不写入评估依据。 |
| `5` | `local` 为内置案例。打开 `localFile`，核对标题，记录 `title` 和 `path`。`knowledge` 中的兜底原因只供核对，不写入评估依据。 |
| `1`、`2`、`3`、`4` | 读取 stderr 回执。输入或任务文件错误时检查参数及文件。查询失败、未命中或歧义时转交状态，按官方章节继续评估。 |

知识库命中但缓存写入失败时，回执包含 `cacheError` 和完整 `content`，直接转交正文。评估或验证时，若指定的文件缺失、标题不符或共享缓存已更新，用同一完整标题重新查询并核对证据。

正文里的 `skill:` 引用以主 Skill 根目录解析并定位锚点。本地案例的普通相对链接以该案例文件的目录为基准。结合真实 SDK 和工程调用核对案例适用条件。
