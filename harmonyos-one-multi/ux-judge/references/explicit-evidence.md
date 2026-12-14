# 显式证据引用（ux-judge.evidence/v1）

规则的证据角色与最少数量由 `assets/hypium/ux_judge_prompts.json` 的 `evidenceRequirements` 定义。Agent 在写 case.json、生成操作脚本之前读取该配置，为目标页面制定实际采集点；不得为通过校验而把同一张图冒充不同操作时刻。

- UX-H-01：page_top，至少1张顶部首屏。
- UX-H-02：before_scroll、after_scroll，各至少1张，两个角色不能引用相同采集点。
- UX-H-03、UX-H-06：page_views，至少1张；实际需要覆盖页面顶部和可滚动内容，不以达到最小数量代替覆盖。
- UX-H-04：before_keyboard、keyboard_shown，各至少1张；应覆盖被测输入框。
- UX-H-05：popup_open，至少1张；应覆盖被测弹窗。
- 内联自定义判据：observations，至少1张。

case.json 格式见 [schema](evidence.schema.json) 和 [示例](explicit-evidence-example.json)。每个 capturePoints.id 在用例内唯一；不同检测项可以复用同一采集点。detectionItems.evidence 的键必须来自对应规则的角色定义，值为 capturePoints.id 数组，不能包含重复引用。每个检测项必须使用对象形式并提供 evidence。

captures.json 中每条记录必须写 capture_id，指向声明的采集点，且用例内唯一。例如：

```json
[
  {"capture_id":"home_top","name":"01_initial","screenshot":"screenshots/a.jpeg","layout_tree":"layout_trees/a.json"},
  {"capture_id":"home_scrolled","name":"02_initial","screenshot":"screenshots/b.jpeg","layout_tree":"layout_trees/b.json"}
]
```

两个文件名称即使都含 initial 也无影响。判定器只通过 capture_id 引用选图，将证据角色一并发送给模型；所有引用的截图与布局树都会保留，不按朝向合并或截取末张。文件名、tag、purpose 不用于推断角色。脚本需在对应操作完成后登记真实 capture_id；复用同一个截图路径冒充前后状态不合法。

无键盘、无弹窗等情形，Agent 应按被测页面和规则决定检测范围，不得伪造 keyboard_shown 或 popup_open 来凑齐引用。本版本不把缺少证据自动解释为不适用或通过。文件和引用校验只能保证关联完整，不能证明操作真实发生；操作日志、截图和布局树仍用于核验真实性。

判定前执行零模型校验：

```sh
python assets/hypium/llm_judge.py --case-dir <case_dir> --check-input
```

校验不需要模型配置或 API key，不写入判定结果。正式 judge_case 使用同一套引用校验；所有选中项检查完成后才允许发送模型请求。layout_tree 沿用公共契约为可选，但声明路径时必须存在。

旧 name/tag 选图机制已删除。所有输入都必须满足显式契约；旧输入应使用 legacy-filename-tag-evidence-selection 标签版本，或迁移后运行。输出契约仍为 ux-judge.result/v1。
