# 判定失败后的轻量复核

由当前执行 Agent 对 UX 正常返回的每个 fail 检查做一次复核，不调用独立审核 Agent。先读取该检测项判定理由、case 要求、截图/布局及已保存的页面和设备状态证据；最多补一次必要的只读数量/源码核查或有界加载确认。所有补充界面动作共用原组预算，不重领探索额度，不重复搜索不同关键词或重启来凑数据。

核对四点：目标页面与内容态正确；实际设备/断点/方向满足要求；证据对应正确操作时刻；必要业务数据已具备。只复核失败检查，不再完整跑一轮所有 case。

必要时在上述核查预算内定向查看相关源码，例如数据查询与过滤、加载条件、路由分支、布局显示条件，帮助判断失败是否来自数据不足或检查前提不成立。源码结论须结合实际截图、布局树及运行状态，不能仅凭代码宣称页面无问题或修改应用来消除失败；复核理由记录相关源码路径及其支持的结论。

- 遮挡、截断类 fail：先核对被判异常内容所属容器及滚动方向。布局树显示该容器可滚动，且既有证据能确认相关内容可滚动完整查看时，视为正常视口裁切，decision=false_positive，最终 verdict=pass。证据不足时，允许在现有复核预算内做一次有界滚动确认并保存截图/布局树；reason 写明对应容器、滚动依据和内容可完整查看的结论，evidence 引用实际证据。仅存在其他无关滚动容器不能作为通过依据；滚动后仍被固定层遮挡、文本自身省略/截断或内容始终不可达，仍保留 fail；无法确认则 uncertain。Adapt 与独立 Health 使用同一规则，不新增无限滚动或反复判定。
- 判定输出自相矛盾（不可审计 fail，v2.2.141）：verdict 为 fail 但 checks 非空且无任何 fail 检查项、推理文本亦无 fail 依据（ux-judge 标 `unsubstantiated-fail` 或 `rejudge_conflict` 的项）——先读两轮判定产物（原始 + 重判归档），再以截图/布局树独立量化核对；全部指标达标即「实际页面无问题」，decision=false_positive、verdict=pass，reason 注明「判定输出矛盾（两轮 verdict 字段均无 fail 支撑）+ 复核量化达标」。uncertain 仅用于页面状态本身无法确认；不得以「不能手改模型输出」为由把已证无依据的 fail 原样保留（run-20261023-182708 HEALTH-38f5d2 UX-H-03 实证：两轮 checks 5/5 pass、reason 自认 pass 而 verdict 字段均 fail）。
- 确认误报、实际页面无问题：decision=false_positive，正式 result.json 对应项 verdict=pass，reason 写 AI 复核理由；post_judgment_review=true，保留 case_id、原始 ux-judge-result.json 和 execution_review.items 的理由及 case 内证据。调用 sync-case 自动重算计数、同步生命周期，列表和统计按最终 pass 处理。不得仅凭不确定性判通过。
- 确认条件正确、问题真实：保留 fail，decision=confirmed_fail，不再次调用模型。confirmed_fail 的处置到复核记录落盘为止——不得修复该缺陷或修改被测工程源码，本 run 继续 Health 与报告后交还调用方，修复由调用方以新 run 复验（身份裁决与实证见 SKILL.md「测试职责边界」节，v2.2.153）。
- 无法明确排除布局隐藏、视口外、遮挡或加载中：保留 fail，decision=uncertain，说明不确定性；不能把看到一条就视为只有一条。
- 确定采证页/形态/时刻错误或证据不完整：在剩余预算内最多纠正、补采、重判一次，不修改应用修复缺陷，不放宽原检查要求。仍有错误按执行失败或判定受阻记录。更新回执和正式结果，保留原始请求响应及各次真实用量；原始输出按尝试归档，不能覆盖后消失。
- 确认数据不足使检查无法成立：decision=data_insufficient，明确 requiredCondition、observedCondition、excludedAlternatives 及实际证据。例如要求验证至少三个物品组成三列，结果数提示/源码证实查询仅返回一条，并已排除未加载、隐藏、错误页面。只跳过依赖该数据的检查，不重搜、不刷新、不补 ID、不再调用模型；其他检查继续保留真实结果。

## Health 复核的证据边界（v2.2.141，判定体系隔离）

独立 Health 的复核依据只能来自两类：本 case 的页面事实（截图/布局树/DOM bounds/量化数值，及必要的源码布局约束），与 Health 自身规则集的豁免（弹窗页面豁免、断点分档、大屏分屏例外等）。**不得引用 Adapt 用例的判定结果、issue 修复方案或 decisions.json 设计意图作为 Health 改判依据**——Adapt 验证修改点是否按设计实现，Health 按通用健康标准独立判定，两者结论互不授权（与生成层「Health 不关联原 issue」对齐；run-20261024-203756 HEALTH-73a596 复核借 Adapt 判定与 issue 意图翻转 UX-H-01 的实证回灌——该页面在 H-01 v4.17 断点分档规则下本就 pass，无需越界引用）。

复核中发现 Health 规则与合法设计模式冲突（如居中限宽被留白合计阈值误伤）：记录 golden case（页面、断点档、两侧留白数值、容器 bounds），按 ux-judge 规则演进修复（H-01 v4.15/v4.17 断点分档即此类回灌先例），不得在复核层就地豁免——规则不修，同类误报下轮还会出现。

## 复核记录与结果写回

执行侧复核示例（只补到调用方 result.json，禁止改写 ux-judge-result.json 原文）：

```json
{
  "execution_review": {
    "items": [{
      "item_id": "three-columns",
      "decision": "data_insufficient",
      "reason": "查询结果实际仅1条，不足以验证三列排列",
      "requiredCondition": "至少3个可展示物品",
      "observedCondition": "结果数量提示为1，响应数据逻辑及布局证据一致",
      "excludedAlternatives": "已确认目标页、加载完成，并排除视口外或遮挡",
      "evidence": ["screenshots/search.png", "layout_trees/search.json"]
    }]
  }
}
```

每项复核至少含 item_id、decision、reason、case 内可解析的相对 evidence 路径。confirmed_fail/uncertain 不改变原 fail；补采重判使用 ux-judge 真实新输出，除有证据的 false_positive 复核外不能改 fail 为 pass。门禁会检查当前 fail 及原始输出的 fail 复核记录，拒绝空说明或缺失证据。

数据不足的执行侧归因：保留原始 ux-judge-result.json 和请求响应，在调用方 result.json 设置 post_judgment_review=true、case_id 和上述 execution_review；受影响检测项保留原 item_id，verdict=skip、reason 写具体数据原因，明确这是执行侧复核，不冒充模型原始判断。按实际明细重算 total/passed/failed/skipped/blocked/success，保留真实 tokens 和耗时。部分跳过仍沿用兼容结果结构，未受影响的原 fail/pass 不变。全部检查均因数据不足而无法验证时，不声明原生 schema_version，记录 execution_status=not_executed_gated、skip_reason=test_data_insufficient、reason；回执 status=skipped，并保留已执行导航/采证及实际开始结束信息。组门禁会检查保留的原始结果及复核证据；报告不计入质量分母，但已发生的模型用量仍计入。

判定前确认数据不足时沿用前一节零模型 skip；判定后发现不足不应沿用 tokens=0。不能把实际模型 fail 直接删掉或无依据改写 skip。复核记录属于当前执行 Agent 的证据归因，不属于平台最终真实问题对比，也不启动额外模型审核流程。

