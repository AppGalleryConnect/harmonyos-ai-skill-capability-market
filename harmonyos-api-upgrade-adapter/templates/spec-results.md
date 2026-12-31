# 固定方案明细与批准

第 5 步由主 agent 用原生文件编辑工具填写方案 JSON，再运行 prepare-spec。工具在存档中绑定原始行、评估哈希、物理文件、调用位置和 API 定义。spec 正文按方案展示预期、约束与验收。原始行数与独立代码位置数不同时分别展示。

所有新增规格均按[五章规格](upgrade-spec.md#正文结构)填写。正文用自然语言描述业务，章标题由工具生成。

```json
{
  "summary": "适配系统材质变化，让登录和收藏操作的提示清晰可读，保持原有业务流程。",
  "constraints": "适用设备为手机。新增调用须满足最低兼容版本要求。",
  "acceptance": "完整构建成功，修改范围内无新增编译错误或告警。",
  "items": [{
    "id": "toast-keep-1",
    "groupId": "<实际分组ID>",
    "assessmentSha256": "<接收回执的原始评估哈希>",
    "rowIds": ["<完整原始rowId>"],
    "impact": "系统材质默认开启后，登录和收藏提示的容器背景会变化。",
    "action": "APPLY_APPROVED_CHANGE",
    "description": "保留提示的原有背景，沿用各处调用逻辑。",
    "expected": "提示保留原背景，显示时长与回调行为一致。",
    "acceptanceTitle": "登录与收藏提示",
    "testSuggestions": ["在 API 26 手机上切换深浅色模式，触发登录和收藏提示。检查背景与原设计一致、文字完整、回调只触发一次。"],
    "requiresSharedItems": ["material-metadata"],
    "alternative": {
      "id": "toast-accept-1",
      "action": "ACCEPT_NEW_BEHAVIOR",
      "description": "使用系统默认材质。",
      "expected": "允许背景外观随系统变化，提示内容与业务流程一致。",
      "testSuggestions": ["在 API 26 手机上触发登录和收藏提示。检查系统材质下文字清晰、文案完整、回调只触发一次。"]
    }
  }],
  "sharedItems": [{
    "id": "material-metadata",
    "title": "应用级材质开关",
    "description": "在 entry 模块关闭系统材质并保留已有 metadata。该配置也影响应用内其他使用系统材质的弹窗。",
    "acceptance": "回读 entry 配置可见关闭材质的设置，原有 metadata 完整。"
  }]
}
```

```console
node "<skill-root>/scripts/csv/cli.mjs" prepare-spec --task "<taskFile>" --project "<工程>" --mode upgrade --input "<方案JSON>" --output "<工程交付目录/spec.md>"
```

顶层 `summary` 写需求概述，`acceptance` 只写工程级通过条件，两者必填。可选的 `constraints` 只补充跨组实施边界。工程、产品、配置和扫描起点取自当前任务。有原包实测依据时在 `originalPackageTarget` 填包内 target 及证据出处，未取得时省略。旧输入的 `narrative` 字符串仅用于历史兼容。生成正式新规格时使用结构化字段。

changelog 只提交 CLEAR_FIX 和 PARTIAL_FIX 的拟修改行。仅提示行不提交，全部提示时跳过变更批准交互。每项在 `impact` 写明变更对业务的影响，标题和编号由工具核对分组来源后填写。主方案和备选各自填写 id、action、description、expected 和 testSuggestions。给出实现取舍和可验证的预期，避免复制内部 ID、交互话术和逐行位置。可选适配的 `alternative` 与主方案共用 rowIds、groupId、assessmentSha256 和影响说明，两个动作分别为 ACCEPT_NEW_BEHAVIOR 和 APPLY_APPROVED_CHANGE。每个原始行只属于一个方案项。

共享项使用 `title` 和 `description` 说明业务名称与影响，可写独立的 `acceptance`。做法通过 `requiresSharedItems` 声明所需共享项 ID。主方案、备选和共享方案的 ID 全部唯一。纯评估或仅修改配置的任务可使用空 items，按实际改动列 sharedItems。

仅一种做法依赖的配置紧随该做法展示，两者分开授权。配置的具体设置和应用级影响只写在共享项，行方案描述业务效果。多种做法复用、独立配置或只选择了配置时单列。目标版本这类独立事项可显式设置 `standalone: true`。共享项的 `acceptance` 只写配置或产物检查，避免重复完整构建要求。

每种做法的 `testSuggestions` 为非空字符串数组，每条包含适用设备或版本、操作场景及预期效果，能独立用于报告。旧做法的 `acceptance` 兼容为一条建议，二者只填一种。仅提示项和额外边界在第 9 步补充。第 5 章不记录执行状态，不授权设备操作。

## 同一决定的多种写法

先判断用户是否需要作出不同的业务取舍。同一评估分组内，同样的目标、动作、依赖、预期和验收只写一个方案项。代码写法有差异时，在 `APPLY_APPROVED_CHANGE` 做法上填写 `implementations`，主方案和备选均可使用。每种写法的 `title` 唯一，`description` 说明具体处理，`rowIds` 非空、彼此无重叠，合起来恰好等于方案完整行集。

下例用两行演示。实际输入逐条列出真实 ID。变更 174 的常规和小尺寸按钮共用一项批准，排除已有明确类型的按钮。

```json
{
  "id": "button-capsule",
  "groupId": "<分组ID>",
  "assessmentSha256": "<原始评估哈希>",
  "rowIds": ["<常规按钮行>", "<小尺寸按钮行>"],
  "impact": "系统默认按钮改为圆角矩形，文字撑高和上下内边距会影响外观。",
  "action": "APPLY_APPROVED_CHANGE",
  "description": "显式指定胶囊形，保留原有尺寸和事件。",
  "implementations": [
    {"title": "常规按钮", "description": "在属性链中指定类型。", "rowIds": ["<常规按钮行>"]},
    {"title": "小尺寸按钮", "description": "在选项对象中指定类型并保留 SMALL。", "rowIds": ["<小尺寸按钮行>"]}
  ],
  "expected": "圆角随高度变化，保持胶囊形。",
  "acceptanceTitle": "按钮外观与交互",
  "testSuggestions": ["在目标版本手机上放大文字并点击两种尺寸的按钮。检查外观均呈胶囊形，文字完整，点击响应与升级前一致。"]
}
```

`acceptanceTitle` 可填简短的测试建议标题。只有用户确实可独立决定的场景才在同一分组内拆项，如支付场景必须保留原样，登录场景可接受系统默认值。此时每项填写不同的 `decisionScope` 说明各自的业务范围。工具在同一个变更标题下分列独立决定。禁止用文件名、代码写法或尺寸作为拆分授权的理由。不同评估分组分别绑定来源。

## 展示与回读

工具保存只读方案来源。首次直接向用户展示 `decisionSummary` 和 `output` 的文件名及可复制的路径（纯文本，不生成链接）。按 `decisionOptions.items` 的 section、changeTitle、changeId、decisionScope 及做法说明和实现范围展示待选项。章节号用于阅读，登记使用做法 ID。依赖项已拒绝时，相应做法从候选中移除，独立备选仍可选择。若两种做法均不可用，保留暂缓或整项不实施的选择。保留同次展示的 `proposalSha256` 和 `reviewSha256`，按[评估接收契约](assessment-results.md#明确批准范围)登记实际答复。首轮选择已展示做法沿用该 spec，每项只登记一个决定。

```console
node "<skill-root>/scripts/csv/cli.mjs" inspect --spec --task "<taskFile>" --project "<工程>" --mode upgrade
node "<skill-root>/scripts/csv/cli.mjs" inspect --spec --item "<主方案或备选做法ID>" --task "<taskFile>" --project "<工程>" --mode upgrade
```

恢复任务时，inspect --spec 返回当前 `output`、`proposalSha256`、`decisionSummary`、`decisionOptions` 和 `decisions`。后者分别包含有效的 `approvedItems`、`approvedSharedItems`、`declinedItems` 和 `declinedSharedItems`。使用 `--item` 时，从 `result.item` 读取动作、分组、完整 rowIds 和评估哈希，从 `result.item.rows` 读取物理文件、调用位置及 API 定义。批准记录在 `result.approval`。当前做法缺少有效批准时，`approval` 为 null。

新格式 `followUp=true` 表示仍有剩余事项。此时 `output` 指向生效规格，`decisionSummary` 单独给出本轮补充候选，`decisionOptions` 的编号对应补充摘要。完整展示摘要后使用本次 `reviewSha256` 登记。章节编号可随范围调整，做法 ID 绑定实际行集。全部决定后可选项为空。历史格式保持原有展示和校验方式。

验证方式和授权范围在[主流程](../references/upgrade/upgrade-workflow.md#5-汇总-spec-并取得确认)中单独确认。工程验收写构建、配置和产物的通过条件，第 5 章记录行为测试建议，进度和运行记录保存答复、授权范围与实测结果。

record-approval 保存首次候选稿或补充摘要的字节快照与哈希，当前规格仅展示生效内容和对应测试建议。每个条目的真实答复、来源、原始行范围均保留，报告的批准说明也引用这些记录。收到规格未同步的错误后，先用原批准输入完成重试，再更新处理结果或交付。批准集合以明确提交的方案 ID 为准。

手工改动规格正文会停止后续写入或发布。做法、共享影响或实施前提发生实质变化，或用户更改已登记决定时，使用新输入、新输出路径和新的批准 ID，重新确认受影响部分。换版时照录仍适用的共享项和行方案，维持其原 ID 与内容。替换互斥方案时为受影响组的两种做法分配新 ID。新输出路径取同目录下的新文件名，例如 spec-v2.md。最终答复说明生效版本。旧版 spec 和批准快照继续供历史核查。
