# 折叠形态与折痕

## 布局失效

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 使用 FolderStack，设备半折后仍显示普通布局 | `fold-01`：`upperItems` 未匹配子组件 ID、容器未撑满页面，或父节点是 `if/else` | 保持全屏 FolderStack 和直接子区域节点；配置 `upperItems`，按 `onHoverStatusChange` 的 `isHoverMode` 调整内容；核对 `autoHalfFold` 与已有窗口方向配置 | [系统组件接入](../cases/scenario-fold-form.md#场景3视频播放悬停态分屏适配)、[组件条件](../../domains/fold-form.md#folderstack-的接入条件) |
| 使用自定义布局，半折后不分区，或未满足页面方向要求就进入上下分区 | `fold-01`：漏监听折叠/尺寸变化，仅按宽度识别悬停，或用旧折痕计算布局 | 由 `foldStatusChange` 更新状态；窗口和根容器尺寸变化后重新读取折痕、计算上下区域。需要转向时先请求方向，不要求已横屏才调用旋转接口 | [自定义分区接入](../cases/scenario-fold-form.md#场景4悬停态折痕区域避让)、[方向策略](../window-rotation-policy.md) |

## 截断

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 切换内外屏后内容仍按旧尺寸显示，展开后只占半屏 | `fold-09`：未更新窗口/根容器宽高或断点；多个页面重复注册、注销共享监听 | 将初始窗口尺寸和 `windowSizeChange` 接入工程已有断点管理；局部内容用 `onAreaChange` 的实际约束，不另建一套窗口监听 | [入口注册示例](../../assets/size-layout/BreakpointEntryRegistration.ets) |
| 已进入悬停，文字重叠或主要按钮超出下半屏 | `fold-11`：沿用整屏绝对坐标，或仅按屏宽放大字号、控件，未扣除下半屏安全区 | 按分区高度布局；主要操作 `flexShrink(0)`，次要内容放入有剩余高度约束的 Scroll；底部单独计入导航条避让 | [内容布局与弹层](../cases/scenario-fold-form.md#分区内的内容约束)、[安全区](../../domains/avoid-area.md) |

## 折痕区异常

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 折痕避让偏移、内容跨折痕或空白过大 | `fold-05`：将屏幕 px 当成根容器 vp，漏减窗口/根偏移，或重复加入保护间距 | 将折痕减去窗口原点，用 `UIContext.px2vp()` 换算后再减根容器位置；按折痕上下边界分区，内容 padding 放在分区内部 | [坐标换算与分区公式](../cases/scenario-fold-form.md#几何计算)、[HoverStateUtil.ets](../../assets/fold-form/HoverStateUtil.ets) |
| 悬停后内容消失，只剩空白 | `fold-06`：折痕不属于当前 display、坐标越界或使用旧矩形，导致某一区域高度小于等于 0 | 检查 `displayId`、折痕坐标及上下区高度；无法计算时保留普通布局，不用固定厚度替换错误矩形 | [场景6](../cases/bug-fix-fold-form.md#场景-6悬停态黑屏布局只剩-blank) |

## 状态异常

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 折叠或展开时方向反复切换、偶发反向 | `fold-02`：多个回调调用 `setPreferredOrientation()`，或旧异步请求在退出后再次覆盖方向 | 请求统一交给已有方向管理模块，去重并串行执行；退出时使未执行的旧请求失效，恢复 `getPreferredOrientation()` 保存的原策略 | [场景2](../cases/bug-fix-fold-form.md#场景-2方向反复切换或偶发反向)、[HoverStateUtil.ets](../../assets/fold-form/HoverStateUtil.ets) |
| 页面反复进入后回调重复触发，或离开后仍改变方向 | `fold-08`：监听未用原回调引用注销，或异步初始化完成时页面已经离开 | 按实际页面生命周期成对调用 `on/off`；异步返回后检查页面是否有效；仅恢复本页面曾覆盖的方向策略 | [场景8](../cases/bug-fix-fold-form.md#场景-8生命周期回收缺失导致串态)、[CreaseAvoidance.ets](../../assets/fold-form/CreaseAvoidance.ets) |
| 开合后路由、输入、滚动位置或播放状态丢失 | `fold-07`：有状态组件被条件分支销毁，或恢复时机早于组件就绪 | 优先保留原组件和控制器；List 用 `onScrollIndex/scrollToIndex` 保存恢复；媒体在就绪后恢复进度及播放/暂停状态，阻止旧任务覆盖新状态 | [阅读焦点恢复](../cases/scenario-fold-form.md#场景1列表与瀑布流折叠开合阅读焦点恢复)、[场景7](../cases/bug-fix-fold-form.md#场景-7开合后连续性断档) |
| 帐篷形态未触发专用布局，或悬停/平放被误判为帐篷 | `fold-12`：仅按角度窗口（或仅按外屏/横屏）判定，悬停角度落在窗口内；或冷启动无角度事件直接判否 | 帐篷判定同时要求 FOLDED + 外屏 MAIN + 重力物理横放 + 横折痕；角度窗口仅在事件可用时生效，冷启动回退 foldStatus | [帐篷态检测](../../domains/fold-form.md#帐篷态检测)、[场景9](../cases/bug-fix-fold-form.md#场景-9帐篷姿态误判)、[TentModeDetector.ets](../../assets/fold-form/TentModeDetector.ets) |
| 帐篷进入/退出防抖后判定抖动，或转向永不触发 | `fold-13`：防抖计时器被约 10 Hz 的重力事件反复重置（clearTimeout 重置导致饥饿） | 挂起的切换不被后续事件重置；进入用短防抖、退出用长防抖，重力轴机身固定不会振荡 | [防抖规则](../../domains/fold-form.md#帐篷态检测)、[场景9](../cases/bug-fix-fold-form.md#场景-9帐篷姿态误判) |

## 补充根因

| 根因 ID | 典型现象 | 根因 | 修法 |
|---|---|---|---|
| `fold-03` | 需要横向上下分区，竖屏半折后却未转向 | 用“半折且已横屏”同时判断转向和分区，竖屏时不会发起方向请求 | 半折且窗口条件满足后请求页面指定的方向；`windowSizeChange/onAreaChange` 更新后再计算分区，见 [方向请求顺序](../../domains/fold-form.md#自定义方案先请求方向再根据更新后的尺寸分区) |
| `fold-04` | 旋转后折痕方向判断错误，分区来回跳变 | 将旧屏幕坐标的折痕矩形与旋转后的窗口尺寸直接比较 | API 20+ 参考 `Display.getLiveCreaseRegion()`；旧接口按其坐标定义转换，再判断当前根容器内的折痕方向，不直接交换旧矩形宽高 |
| `fold-10` | 小外屏仍使用内屏的大控件，内容拥挤 | 未按实际可用宽高调整内容密度 | 复用断点和设计资源，按内容需要配置紧凑布局；不直接把设备像素或案例阈值当成通用断点 |
