# 新增设备补测

**复用完整用例设计，由脚本计算“待验证目标 ∩ 新设备能力”，准备本次执行实例，不重新设计检查内容。**

## 输入

```json
{
  "mode": "new_device",
  "sourceRun": "D:/project/.onemulti/output/run-original",
  "historyRuns": ["D:/project/.onemulti/output/run-last-supplement"],
  "deviceSns": ["本次授权的新设备SN"]
}
```

完整结构见 [输入 Schema](new-device-input.schema.json)。用户可以自然语言提供这些信息，由当前 Agent 整理 JSON。

| 字段 | 含义 |
|---|---|
| sourceRun | 必填，包含完整 coverage-requirements.json 和对应 Adapt Case 定义的历史 run |
| historyRuns | 可选，额外累计覆盖的历史 run；默认只读 sourceRun，不扫描其他任务 |
| deviceSns | 必填，指定本次用于补测的设备；必须属于当前任务授权且在线 |

所有历史 run 必须属于当前被测工程。设计范围以 sourceRun 为准；额外历史只贡献已完成覆盖，不扩展原 Issue 范围。需要修改检查内容时走 Issue 验证，不把旧检查静默当成新设计。

## 脚本处理

| 步骤 | 确定性处理 |
|---|---|
| 设备探测 | 仅查询指定且获授权的在线 SN；按精确产品名/型号表得到全部候选断点和进入方式 |
| 覆盖核对 | 读取明确提供的历史 run，核对 Case 目标关联、正式判定、回执及实际截图/布局树 |
| 差集计算 | 按 Issue、检查内容、断点及硬约束比较；目标 ID、数组位置或原设备 SN 不作为一般等价覆盖键 |
| 设备分配 | 复用 issue_coverage.py，优先集中到能覆盖更多目标的设备，保留明确的设备、方向、折叠及序列约束 |
| Case 准备 | 复制来源中匹配目标的 Case 定义，清除旧执行状态，替换设备 SN 和本次进入参数；生成新索引与分组排序计划 |

已判定 pass 或完成轻量复核的 fail 均算已测，不代表问题已修复。skip、blocked、error、中断、未判定、部分检查未完成或证据缺失不算覆盖。同一前后对比序列只完成部分状态时，补测整个序列，不拆成半段。

设备表表示候选能力，实际进入断点仍需在执行时核验；无法达到时记录受阻，不冒充已覆盖。未知型号或探测失败保留原因，不由 Agent 猜测能力。

复制的是测试语义与采证计划，不是历史设备操作记录。执行时按本次设备的实时布局重新定位，不能盲用历史绝对坐标、旧 SN 或旧窗口尺寸；证据角色必须与本次实际采证场景一致。

### 示例

| Issue 目标 | 历史完成 | 新设备能力 | 本次生成 |
|---|---|---|---|
| sm / md / lg | sm、md | 三折叠支持 sm / md / lg | 仅 lg Case |
| sm / md / lg | sm，通过；md，跳过 | 三折叠支持 sm / md / lg | md、lg Cases |
| 明确要求 phone 上的 sm | 尚未完成 | 仅连接三折叠 | unavailable，不以三折叠 sm 替代 |

## 使用命令

先按当前环境按需确认工程部署和设备实际状态。准备本任务授权设备状态文件，格式与现有分组命令一致：

```json
{"devices":[{"sn":"本次授权的新设备SN","loginState":"anonymous"}]}
```

loginState 来自本次实测，不复制历史状态。脚本只读取新设备身份，不会为了探测能力而操作应用、旋转或折叠设备。

```sh
python <skill>/assets/hypium/new_device_run.py --input <new-device-request.json> --project-root <被测工程绝对路径> --devices <planning-devices.json>
```

脚本复用设备探测模块，HDC 需在 PATH 中。标准输出仅返回新 run 的绝对路径；不先调用 new_run.py，不手写覆盖差集、分组或计划。

## 输出与后续执行

所有产物写入新建的 `<工程>/.onemulti/output/run-*`，原始任务保持只读。

| 产物 | 内容 |
|---|---|
| new-device.json | 来源、历史覆盖依据、忽略覆盖的原因、本次 Case 来源、探测失败及准备状态 |
| coverage-requirements.json | 来源完整设计目标，供后续继续补测累计覆盖 |
| coverage-plan.json | 本次未完成目标的分配与 unavailable 记录 |
| coverage-devices.json、coverage-devices-registry.json | 实际指定设备的探测资料、断点进入方式和运行控制表 |
| cases/*/case.json | 本次独立执行实例；不复制旧证据或判定 |
| 02-test-cases.json、execution-plan.json | 现有报告索引及设备内执行组计划 |

读取 new-device.json 的 status：

- `ready`：有可执行目标，直接进入主流程的按组采证、判定与复核；python-hypium 使用本次生成的 deviceRegistryPath。
- `unavailable`：尚有待测目标，但本次设备无法满足；沿用现有无设备目标记录流程，不能记通过。
- `no_new_targets`：历史已完成全部目标，记录“无新增补测目标”，不导航、不调用 UX Judge，也不额外设计 Case。

按组执行后，Health、审计、报告沿用现有流程；只有实际执行部分计耗时。平台有阶段统计时，将差集与实例准备记入 case_generation，不冒充重新设计。no_new_targets 不进入需要非空 Cases 的执行门禁，仅输出本次无新增目标说明。

脚本不能从 coverage-requirements.json 中凭空生成导航步骤、检查提示词或采证计划。如果来源缺少对应 Case 定义，或定义包含旧 run 的绝对证据路径，准备失败并列出原因；由调用方补齐有效定义后重试，不悄悄改测其他目标。
