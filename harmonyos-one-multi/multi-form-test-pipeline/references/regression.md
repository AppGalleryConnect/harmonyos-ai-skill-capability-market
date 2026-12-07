# Case 回归

**复用指定历史 Case 的测试定义，在原设备重新采证、判定；结果写入新 run，不修改来源。**

## 输入

用户可用自然语言指定历史 run 和一个或多个 Case ID，由当前 Agent 整理为以下 JSON；完整结构见 [输入 Schema](regression-input.schema.json)。

```json
{
  "mode": "regression",
  "sourceRun": "D:/project/.onemulti/output/run-20261026-100000",
  "caseIds": ["ADAPT-001-SM", "ADAPT-001-MD"]
}
```

- `sourceRun` 必须是当前被测工程内的历史 run 绝对路径；只读该次明确指定的历史任务，不搜索其他历史 run。
- `caseIds` 非空、精确匹配目录及 id/caseId，重复项去重，任一未知 ID 则整体报错，不默认全量。
- 沿用原 Case 的 `device_sn`，不自动换设备。原设备未连接或未获任务授权时报错。
- 当前入口接受本流程生成的 Adapt Cases。独立 Health Case 没有导航定义，不能直接回归；需要回归其来源 Adapt Cases，再按正常 Health 阶段复用新证据生成。旧混合 Health Case、缺少必要分组字段的旧 Case 明确报错，不猜测补全。

## 执行流程

| 步骤 | 处理 |
|---|---|
| 1. 检查当前环境 | 确认工程与构建部署；只补缺失项（判定模型 = 平台当前模型，无配置可备）。检查原设备授权、连接、断点能力、实测登录及引导状态 |
| 2. 准备新 run | 调用回归脚本，保留 Case ID、Issue 关联、检查点、路由、锚点、状态约束和采证需求；不重新设计或展开其他 Cases |
| 3. 生成执行安排 | 脚本按当前授权设备及实测状态重新分组、排序、初始化待执行回执；不复用历史分组或终态 |
| 4. 按组执行 | 沿用主流程的组领取、锚点恢复、导航采证、批量判定、失败复核及门禁 |
| 5. Health 与报告 | Health 随主流程开关，默认关闭、用户明确要求时开启；开启时按现有规则复用本次新证据生成 Health。完成审计与报告，保留回归来源 |

不需要重新运行 verification_plan.py、issue_coverage.py，也不按当前 decisions 扩展未选中的 Issue。原检查点、页面身份、路由或证据契约与当前代码/所选依赖不兼容时，先记录差异；无法保持原测试语义则记录受阻，不能悄悄改成另一个测试。

### 准备命令

在新 run 外准备请求文件 `regression-request.json` 和当前任务的授权设备状态文件，例如：

```json
{"devices":[{"sn":"原Case中的实际SN","loginState":"anonymous"}]}
```

`loginState` 是当前实测值 anonymous / loggedIn；无法确定时用 unknown，执行前补充观察，不复制历史登录状态。设备清单来自本任务授权，不能为了通过校验追加其他设备。

```sh
python <skill>/assets/hypium/regression_run.py --input <regression-request.json> --project-root <当前工程绝对路径> --devices <planning-devices.json>
```

脚本执行 `hdc list targets` 校验原 SN 在线；HDC 不在 PATH 时可传 `--hdc <可执行文件>`。离线、未授权、未知 Case 或无效定义会在创建新 run 前失败。不操作手机、不安装应用、不自动登录。

标准输出只返回新 run 的绝对路径。复用 `new_run.py` 的公共创建函数，产物仍位于 `<工程>/.onemulti/output/run-*`，无需先手动调用 new_run.py。

## 产物与隔离

| 新 run 产物 | 内容 |
|---|---|
| `cases/<caseId>/case.json` | 原测试定义，去除运行结果与状态字段；不复制 Case 目录中的其他文件 |
| `execution-receipt.json` | 由现有计划脚本重新初始化为 pending |
| `02-test-cases.json`、`execution-plan.json` | 本次所选 Cases 的新索引和执行安排 |
| `devices/planning-devices.json` | 当前任务授权设备与实测状态 |
| `regression.json` | 来源 run、Case ID、原定义哈希及清理字段记录 |

旧结果、原始模型输出、截图、布局树、回执、报告、覆盖计划、阶段统计及历史 run 内的模型配置文件均不复制（v2.2.148 起判定零配置依赖）。原 coverageTargetIds 仅保留为定义关联，不把历史覆盖完成情况当作本次结果。

平台有阶段统计时，回归准备与计划校验记入 case_generation，不冒充重新设计耗时；后续按当前 Adapt、Health、报告阶段上报。平台真实问题对比仍属于外层评测，不属于 Case 判定。
