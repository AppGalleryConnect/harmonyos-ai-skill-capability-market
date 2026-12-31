# 宿主视觉判定

运行 `judgments <run目录>`。当前契约会返回配对证据 reviewPairs 和可填写的 observationsFile，并在 run 内保留带哈希的 judgments.json。再次调用会保留已填写的文件。

本能力只消费固定判据和有效证据，不操作设备、不修改用例、不代替功能断言。

先读取run的manifest.json、inputs/plan.json和audit.json，确认明确的runId、包身份、设备、caseId和采集点。逐个读取实际before/after图片及对应布局树，核对被测页面、容器、操作时刻与断言；未成功读取的图不能标通过。

逐阶段判断是否满足该阶段业务预期，再解释前后变化是否落在allowedDifferences内。不把两张图相同等同业务正确，不以像素相等替代语义判断；布局树、实际分辨率和系统信息用于核对对象及尺度。非视觉功能无需制造截图。

生成草稿后，按 reviewPairs 逐对调用 `judgments <run目录> --case <用例> --capture <采集点>`，根据 files 打开每个阶段的实际图片与布局树，再填写返回的 observations。只登记实际读过的阶段；每对可单独提交，也可合并已读条目一次提交。抽读一部分时，其余条目保留未验证。功能断言已有充分的动作和实测值证据时，用例仅为获批的视觉判据声明截图。

填写 observationsFile 的 reviewer 和实际审阅条目，执行 `judgments <run目录> --observations <observationsFile>`。工具自动关联路径、证据哈希和审阅时间，并按完整审阅的规则校验。分次提交时只保留本次已读、已判的条目。历史 schemaVersion:1 归档沿用原审计方式。

- reviews 已填入 phase、caseId、captureId。以 phase、caseId、captureId 三项定位每条观察；branchId 与 pointId 由冻结计划提供，用于核对业务场景。新 COMPARE 的 reviews 同时填写 layoutWitness，记录证据树中与判据相关的一个节点，例如 `{"attribute":"text","value":"保存成功","bounds":"[28,40][210,96]"}`。使用该阶段文件中的实际属性、值及 bounds；消失或跳转后的画面选择结果页标志。工具会核对同一节点的属性与边界，命中只证明节点存在，完整入镜和业务含义仍由审阅者判断。逐项读取本图和布局，键值找不到时保留未审阅，禁止用兜底文字填满草稿。分别写入截图和布局观察，并逐图核对目标是否完整入镜。
- checks 保留 assertionId。按本阶段业务预期填写 status、difference 和原因。
- pageChecks 按同一分支说明两阶段差异及原因。只有两阶段均满足冻结判据且差异符合预期时才添加 `stageExpectationsMet: true`。获批变化须引用对应依据。

按同一分支和采集点读取 before 和 after 的 target 截图与各自的布局树，核对冻结导航与实际操作。缺图或错点填写 UNVERIFIED。历史计划若声明 overview，仍须审阅该采集点的两阶段证据。页面路径、rowRefs、证据关联和哈希由工具填写。

页面差异使用 SAME、EXPECTED_CHANGE、UNEXPECTED_CHANGE、UNVERIFIED。EXPECTED_CHANGE 的 allowedDifferenceIds 引用本分支冻结的 allowedChanges，逐项说明实际变化如何落在获批 spec 和官方原文范围内。旧计划使用 specSource 和 officialSource。依据不足时使用 UNVERIFIED，填写 reasonCode。

共享用例中，同分支的页面判定与单条视觉断言使用完全相同的行和采集点时，可合并提交。确认两阶段**各自满足冻结视觉判据**后，在 SAME 或 EXPECTED_CHANGE 的 pageChecks 项填写 `stageExpectationsMet:true`，在 reason 中记录两阶段的实际表现与判据依据。此时对应 checks 保留草稿或省略，由工具生成两个阶段的 PASS，获批差异使用阶段枚举 ALLOWED_CHANGE。其他情形逐阶段填写 checks。UNVERIFIED 状态的 checks 只接受 UNVERIFIED 差异。

status只使用PASS/FAIL/UNVERIFIED；difference使用SAME/ALLOWED_CHANGE/REGRESSION/UNVERIFIED。after的差异结论须同时读取对应before证据，获批变化须说明来源；新任务的 ALLOWED_CHANGE 同样填写断言允许的 allowedDifferenceIds。一个视觉断言声明的全部采集点都必须引用，不按文件名猜证据。完成后用任务模式的 `runtime csv` 重审并登记本轮证据。旧run或不同哈希的判定不得关联本轮。

REGRESSION 必须对应 FAIL，PASS 与 REGRESSION 的矛盾判定由工具拒收并保留未验证，宿主读取原证据后更正；不能因格式合法就收为通过。阶段 PASS 可以同时保留差异 UNVERIFIED，表示本阶段满足判据但尚未完成前后比较。已确认 NO_VISIBLE_PAGE 属于页面不适用，由原始白盒范围记录，不伪造页面判定或图片；功能断言仍独立验收。

宿主没有视觉能力、工具中断或图片打不开时，不生成虚假PASS，保留UNVERIFIED及原因；不自动配置外部模型服务，不将工具失败称为产品视觉缺陷。

页面各分支独立判定；同页某分支失败/受阻不能覆盖其他分支。证据完整但判定缺失时补充当前run的judgments并重新审计，不必重装应用。

新冻结 run 的 manifest 带 visualReviewVersion:1。每张被用于通过、失败或差异结论的图片必须具有唯一 reviews 项：实际读取本图及对应布局后填写 REVIEWED、审阅时间、imageObservation、layoutObservation，哈希匹配本次采集。after 的前后差异结论还需要同例同点 before 的审阅记录。未读、打不开或仅看到同页面其他截图时保持 UNVERIFIED；禁止抽样后批量复制 PASS、SAME、targetFullyVisible 或声称逐像素一致。目标是否完整入镜需逐图核对，不能因 capture 成功而推定。

工具可以拒绝遗漏、重复、过期和不完整的审阅记录，无法独立证明宿主确实看过图片或保证其语义判断正确。审阅者须如实填写；旧 run 保留历史格式兼容，不自动获得新契约的可信度。
