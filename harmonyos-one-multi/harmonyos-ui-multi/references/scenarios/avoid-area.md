# 场景：安全区与键盘避让

## 截断

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 页面可以滚动，但滚到底后最后一项仍被底栏或系统区域挡住 | `avoid-04`：padding 加错了层：顶部 padding 加在外层容器上而不是需要延伸背景色的标题栏上；底部 padding 加在外层 `Stack` 上而不是 `Scroll` 上 | 需要延伸背景色的那个子组件自己加 padding；滚动避让加在 `Scroll` 上 | bug-fix-avoid-areas.md 场景4、scenario-avoid-areas.md「场景1」 |
| 页面可以滚动，但滚到底后最后一项仍被底栏或系统区域挡住 | `avoid-03`：开了 `setWindowLayoutFullScreen(true)` 但没取 `TYPE_NAVIGATION_INDICATOR`；或底部栏用固定 `margin-bottom` 硬凑 | 取 `TYPE_NAVIGATION_INDICATOR` 的 `bottomRect.height` 做底部 padding。注意 **`TYPE_SYSTEM` 的 bottomRect 恒为 0**，指示条必须单独查 | bug-fix-avoid-areas.md 场景7、scenario-avoid-areas.md「场景2」 |

## 留白

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 页面底部出现多余空白，或顶部出现背景色差空隙 | `avoid-04`：padding 加错了层：顶部 padding 加在外层容器上而不是需要延伸背景色的标题栏上；底部 padding 加在外层 `Stack` 上而不是 `Scroll` 上 | 需要延伸背景色的那个子组件自己加 padding；滚动避让加在 `Scroll` 上 | bug-fix-avoid-areas.md 场景4、scenario-avoid-areas.md「场景1」 |

## 遮挡

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 底部按钮被手势导航条或三键导航区盖住 | `avoid-03`：开了 `setWindowLayoutFullScreen(true)` 但没取 `TYPE_NAVIGATION_INDICATOR`；或底部栏用固定 `margin-bottom` 硬凑 | 取 `TYPE_NAVIGATION_INDICATOR` 的 `bottomRect.height` 做底部 padding。注意 **`TYPE_SYSTEM` 的 bottomRect 恒为 0**，指示条必须单独查 | bug-fix-avoid-areas.md 场景7、scenario-avoid-areas.md「场景2」 |
| 竖屏或横屏下，挖孔遮住内容和点击区域 | `avoid-02`：用了 `ignoreLayoutSafeArea()` 全屏后就没再避让；横屏时挖孔跑到左右两侧，只处理顶部不够 | 取 `TYPE_CUTOUT` 四个方向分别处理。**左上用加、右下用"屏幕尺寸减"**，这一步最容易写反 | CutoutAvoidanceManager.ets |
| 初次进入页面时标题栏/返回按钮被状态栏压住 | `avoid-01`：没动态取状态栏高度，或直接硬编码了一个值——状态栏高度 32~48vp 因设备而异 | 取 `TYPE_SYSTEM` 的 `topRect.height` 作为顶部 padding，并监听 `avoidAreaChange` 持续更新 | bug-fix-avoid-areas.md 场景1、scenario-avoid-areas.md「场景5」 |
| 折叠或展开后标题栏仍被状态栏压住 | `avoid-05`：只在 `onWindowStageCreate` 里读了一次避让区存进 `AppStorage`，之后再没刷新过 | 注册 `avoidAreaChange` 持续更新。**只读一次是最常见的写法错误** | bug-fix-avoid-areas.md 场景11、scenario-avoid-areas.md「场景5」 |
| 折叠或旋转后页面顶部内容先跳动，随后才回到正确位置 | `avoid-06`：在 `windowSizeChange` 或 `display.on('change')` 回调里**主动调** `getWindowAvoidArea()`——这两个回调都早于系统 UI 布局更新完成，拿到的是旧值 | **只信 `avoidAreaChange` 回调参数**，不在任何其它回调里主动查询（覆盖三个同源案例） | bug-fix-avoid-areas.md 场景10、场景12 |
| 软件盘弹起后弹窗顶部与状态栏重叠 | `avoid-01`：没动态取状态栏高度，或直接硬编码了一个值——状态栏高度 32~48vp 因设备而异 | 取 `TYPE_SYSTEM` 的 `topRect.height` 作为顶部 padding，并监听 `avoidAreaChange` 持续更新 | scenario-avoid-areas.md |
| 软件盘弹起后弹窗正文或底部按钮被键盘遮挡，收起后恢复正常 | `avoid-07`：① `RelativeContainer` + `alignRules` 锚定布局，键盘弹起时不会自动调整；② 没设 `KeyboardAvoidMode.RESIZE`，默认模式不压缩可视区；③ 内容区固定高度且不可滚 | `setKeyboardAvoidMode(RESIZE)`（必须在 `loadContent` 回调后调），布局换 `Column` + `Scroll` | scenario-avoid-areas.md |
| 键盘弹起后输入框、协议、提交按钮不可见或不可达 | `avoid-07`：① `RelativeContainer` + `alignRules` 锚定布局，键盘弹起时不会自动调整；② 没设 `KeyboardAvoidMode.RESIZE`，默认模式不压缩可视区；③ 内容区固定高度且不可滚 | `setKeyboardAvoidMode(RESIZE)`（必须在 `loadContent` 回调后调），布局换 `Column` + `Scroll` | KeyboardAvoidanceList.ets |
| 沉浸式页面的状态栏图标与背景同色，看不清 | 页面开启沉浸式后未同步系统栏图标明暗属性 | 使用 `setWindowSystemBarProperties` 或工程已有系统栏状态源，让图标颜色随背景明暗切换 | domains/avoid-area.md「沉浸式」 |

## 补充根因
| 根因 ID | 典型症状 | 根因 | 修法 |
|---|---|---|---|
| `avoid-08` | 竖折态键盘拉起后引用视图被截断 | 竖折屏高本就有限，键盘再占掉底部，引用视图空间被压没 | 按高度断点降级引用视图（缩行数或改单行摘要），别让它和输入框抢固定空间 |
| `avoid-09` | 键盘弹起时底部工具栏内部比例失调 | 给整个底部工具栏设了 `constraintSize({maxHeight})`，引用视图与输入框共享这块固定空间 | 约束加到引用视图上，输入框保持自然高度 |
| `avoid-10` | 短视频/沉浸式页面底部没有真正沉浸 | `Tabs` 默认栏（`barHeight: 56`）占了底部空间；`padding({bottom})` 加在 `Stack` 外层只是把整体上推，不是沉浸 | 隐藏 Tabs 默认栏、去掉外层 padding，只给底部**交互元素**加自定义栏高 padding |
| `avoid-11` | 横屏时输入法关不掉 | 横屏下系统键盘的关闭区域超出屏幕，失焦事件也没触发 | 横屏时给 `TextInput` 旁加显式关闭按钮，调 `inputMethod.getController().stopInputSession()` |
| `avoid-12` | 自定义键盘（`.customKeyboard(builder)`）在宽屏/展开态右侧大片留白，或底部留白、整体过高 | builder 内硬编码了设备宽度（如 `width(459)`，常是某机型外屏宽）且外层 `alignItems(HorizontalAlign.Start)` → 宽屏面板（展开态可达 ~711vp）右侧空一大块；按键区固定 `height` 没填满根 `Column` → 底部空隙；根组件写死 `height` 不随屏高变化 → 整体过高/过矮。手机态面板更窄（内容被裁/填满）所以右侧留白只在宽屏暴露 | 三个症状各对症，不要混用：右侧留白→内容改 `width('100%')` 铺满并去掉左对齐（铺满是自定义键盘的标准形态，直接做即可，不必询问用户）；底部留白→按键区固定高度改 `layoutWeight(1)` 填满剩余高度；整体过高→键盘高度按屏高动态算（`display.getDefaultDisplaySync().height` 经 `px2vp()` 后取比例，如屏高/2），不要写死。完整正反例见 `cases/bug-fix-avoid-areas.md` 场景13 |
