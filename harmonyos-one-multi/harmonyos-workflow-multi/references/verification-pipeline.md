# multi-form-test-pipeline 接入

仅在 `testBackend=pipeline` 且用户选择设备测试时使用。Workflow 只负责告知测试范围、读取测试结果；不向测试目录写文件，不直接调用该 Skill 的任何内部脚本，不编排其环境准备、用例生成、采证或判定。

## 1. 告知测试范围

Agent 加载并调用当前环境的 `multi-form-test-pipeline`，每轮说明工程根、当前批次，并随调用传递以下四字段 JSON，**不由 Workflow 写成文件**：

```json
{
  "schema_version": "onemulti.test-input/v1",
  "issueIds": ["B01-UI-001", "B01-UI-002"],
  "decisions": ".onemulti/decisions.json",
  "routeMap": ".onemulti/output/route-map.json"
}
```

`schema_version` 固定为上述值；两条路径相对工程根，使用本次账本及 `task.routeMap` 的实际位置，不另建输入副本。首测的 `issueIds` 为本批已修改问题，非空且不重复；测试只覆盖指定 Issue，不得因读取整个账本而扩展到其他问题或批次。测试侧如需保存范围文件，由它自行处理。

由该 Skill 直接读取指定账本和路由文件，检查要求读取外层 `issues[].verification` 的 `form/checkId/routeId/check` 及可选方向、折展条件；`status/reason` 只是上次结果，不作为本次预设结论。

修复后每轮仍使用同一账本、批次和原 Issue ID，按相同格式再次调用；`issueIds` 只列本轮需复验的失败用例所属 Issue，同时在调用说明中提供失败用例 ID 和上轮实际结果目录，限定只复验这些用例。例如第二轮仅复验 `B01-UI-002`：

```json
{
  "schema_version": "onemulti.test-input/v1",
  "issueIds": ["B01-UI-002"],
  "decisions": ".onemulti/decisions.json",
  "routeMap": ".onemulti/output/route-map.json"
}
```

每轮读取返回结果，更新原 Issue 的对应验证状态，未参与复验的已通过项保留，不把整批状态清空。回归如何执行由该 Skill 自己决定，Workflow 不生成回归请求文件、不调用回归脚本。沿用共用修复循环，最多 5 轮。

用户选择仅基础测试时不调用本 Skill，设备验证保持未验证，进入报告；不在此重复运行构建和静态检查。

## 2. 读取测试结果

使用该 Skill 实际返回的结果目录，不搜索“最新 run”。Workflow 自己的读取器可直接读取，无需测试前登记或绑定：

```bash
python3 $OM/scripts/verification/test-backend.py read . --run-dir <实际返回的结果目录>
```

修复后的结果读取可追加 `--round <轮次> --repair-summary "实际修改内容"`。中断时读取已落盘结果并加 `--interrupted`；恢复后加 `--resume`。这些参数只更新 Workflow 自身记录，不操作测试过程。

ADAPT 结果只回写对应 `verification[].status/reason`，不改检查要求。读取器使用明确的原 `checkId`，或现有 `verifyStates[].checkKey + coverageTargetIds` 与 `coverage-requirements.json` 关联；不凭页面名或描述猜测。执行进度、实际用例及原始判定保留在测试产物，来源与轮次记录在 evidence 的 `test_run`；UX Health 只在报告展示。

对接要求：测试能力需读取新 `verification`，并在首测和复验保留原检查项关联。当前仍只识别旧计划字段的版本需由测试团队适配；Workflow 不生成旧输入副本或修改其脚本。缺少关联、覆盖或产物时明确提示并记未验证。

第五步汇总已读取结果并链接原测试报告，不重新执行测试。
