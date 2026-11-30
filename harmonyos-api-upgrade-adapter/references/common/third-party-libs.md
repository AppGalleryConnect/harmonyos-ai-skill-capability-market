# 三方库依赖

## 行为升级

扫描器随真实扫描采集工程模块直接声明的三方库（`--third-party-libs auto|off`，默认 `auto`）。首选主工程 `oh_modules/.ohpm/lock.json5` 的 `modules`，取各模块在 `dependencies`、`dynamicDependencies`、`devDependencies` 中的解析版本。相同包名和解析版本合并来源，同名多版本分别列出。工程内本地模块随工程主扫描处理，RNOH 框架包由 [RNOH 专题](../upgrade/rnoh-upgrade.md)处理。系统库 `@ohos/hypium` 由系统侧保证，不进清单，也不展示。

主锁缺失时，按 [U03](../upgrade/upgrade-workflow.md#u03-扫描或导入并整理任务) 先在工程根目录安装依赖，再开始扫描。需要用缺锁状态继续扫描时，扫描器从工程根及登记模块的 `oh-package.json5` 找直接声明，结合对应模块的 `oh-package-lock.json5` 核对版本。缺少解析记录时显示“版本待确认”。清单保留依赖来源、缺口和已读文件的指纹。范围为直接依赖。

### 查表与登记

[U03a](../upgrade/upgrade-workflow.md#u03a-三方库影响分析) 在登记工程目标 SDK 后运行。

```console
node "<skill-root>/scripts/csv/cli.mjs" third-party-lookup --task "<绝对taskFile>" --project "<工程>" --mode upgrade --record --output "<只读查表JSON>"
```

`--record` 将结果写入 `progress.thirdPartyReview`。`--output` 可另存查表详情。省略 `--record` 会执行只读查询。

| 情况 | 报告 |
| --- | --- |
| 实际包名、确切解析版本和目标 SDK 均一致，表内明确标注影响 | 展示受影响或不受影响、评估原文、适用库版本和目标 SDK |
| 已命中评估意见，影响栏为空 | 展示评估意见，标明影响未标注、需自行确认 |
| 表内缺少适用记录，已安装库声明的 target API 大于或等于工程目标 | 展示「库 target API 已达标」和双方 API 等级 |
| 表内缺少适用记录，库声明低于工程目标或无法核对 | 展示需自行确认及具体原因 |
| 本地路径、版本范围或其他缺少确切版本依据的声明 | 库版本显示待确认。可定位到安装包的本地 HAR 仍可核对其 target API |
| 同库较高版本在相同目标 SDK 下有已核实的无影响结论 | 在当前版本的「说明」列提示该版本可作为升级候选 |

查表复用的是库版本在目标 SDK 下的评估，起始 SDK 可保留为历史信息。未命中时，工具核对主安装锁与扫描记录，并读取该库安装包的 `src/main/module.json`。声明值和核对结果随任务登记。内置表更新后重新查表登记并生成报告。依赖版本或扫描区间变化后建立新扫描任务，保留原任务的扫描证据。标为受影响的库可结合工程使用情况形成 U05 的共享修改项。

### 交付与兼容

- 行为报告在各工程面板之后、遗留事项与测试建议之前展示「三方库直接依赖与升级影响」，标明传递依赖未评估。表内结论和 target API 达标项直接展示，待确认的库和依赖清单缺口默认折叠。来源超过一个模块时显示数量，展开可见完整名单。
- 「说明」列展示当前版本的评估摘要、待确认原因或可参考版本。评估意见原文及其适用的库版本、目标 SDK 可在表格下方展开查看。
- `third-party-results-<批次ID>.csv` 保留原有 13 列。target API 达标项写入「覆盖分类」和「分析说明」，「升级影响」留空。HTML 与 CSV 使用同一份登记，`csv verify` 核对交付文件及有效结论。
- 导入扫描 CSV、关闭清单或旧扫描没有清单元数据时，省略三方库面板和结果 CSV。历史行为扫描仍可按当时的清单、API 声明和已登记源码评估重新出报告。`record-third-party-review` 只接受历史清单。

## 废弃 API 迁移

扫描读取主工程 ohpm lock 的直接声明和安装库的 `src/main/module.json`，系统库 `@ohos/hypium` 不进清单。报告末尾展示版本覆盖，比较登记的工程目标与库的规范化 target API。以 `50001013` 为例，规范化后为 API 13。库声明缺失、无法解析或安装缺失均显示具体原因。对应独立 CSV 保留 10 个基础列。

## 维护内置分析表

源表更新后，导出为 XLSX 或 CSV，再导入 Skill 的内置分析表。

```console
node "<skill-root>/scripts/maintenance/third-party-table.mjs" import --xlsx "<导出的xlsx>" --exported "<YYYY-MM-DD>"
node "<skill-root>/scripts/maintenance/third-party-table.mjs" versions
```

- **`import`** 接受 `--xlsx` 或 `--csv`（UTF-8，可含 BOM）。「SDK名称」和「是否扫描」为必填列，支持旧版六列、列重排和新增列，导入时忽略「计数」和「备注」。只收录「是否扫描」为「是」的行，「否」和空白跳过，即使已有评估意见或影响标记。导入回执列出源行数和跳过数。首次导入需 `--target`、`--title` 和 `--url`，多分析集更新需 `--target`。重复或空表头、无效扫描标记，以及入选行的重复库名或无效结论标记会被拒绝。
- 「分析版本」填评估时使用的实际库版本，例如 `1.1.11`。分析集提供目标 SDK，旧表中的「分析起始SDK」可保留作历史记录。缺少可核实的库版本时，该行只供参考，导入回执列入 `bindingsIncomplete`。
- 导入登记已确认的逐行依据。再次导入旧版 CSV 时，保留库名、扫描标记、结论和评估意见均相同的记录。行顺序和新增的展示列可以变动。改动结论或评估依据后，在源表填写实际分析版本。删除的库从当前集合移除。
- **`versions`** 查询已扫描库的仓库最新版并写入 `versions.json`。CSV 的「最新版本」优先取 [OHPM 中心仓](https://ohpm.openharmony.cn/#/cn/home) 的 `latest` 标签，OHPM 无记录时可取已核实为同一库的 npm 包。查询包名与「SDK名称」不同时，填入「最新版本查询包名」。查表按「分析版本」复用评估结论。
- **`npm run validate`** 检查落地表的哈希、行数、列映射、库名唯一性和别名指向。
