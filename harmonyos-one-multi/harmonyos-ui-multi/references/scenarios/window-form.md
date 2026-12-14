# 场景：窗口形态

## 布局失效

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 分屏后图片截断、文字挤压或组件遮挡 | `window-01`：没按断点调整布局，也没设小窗口布局变体 | 分屏窗口宽度会落到 sm/md，按断点走已有的响应式分支即可——**分屏适配的本质是断点适配**，几何修法全在 RC-size | bug-fix-size-layout.md LAYOUT-03、domains/window-form.md「分屏适配的本质是断点适配」 |
| 视频或游戏悬浮窗横向显示不正确，内容无法完整显示 | `window-05`：悬浮窗默认竖向；只配了 `preferMultiWindowOrientation` 或只调了 API，两者必须成对 | `module.json5` 配 `"preferMultiWindowOrientation": "landscape_auto"`，并成对调 `enableLandscapeMultiWindow()` / `disableLandscapeMultiWindow()` | domains/window-form.md「横向悬浮窗」 |
| 自由窗口缩小后内容被截断，页面无法正常使用 | `window-06`：没设窗口最小尺寸，窗口可被拖到断点体系覆盖不到的尺寸 | `module.json5` 设 `minWindowWidth`/`minWindowHeight`（vp），或运行时 `setWindowLimits()`；下限值要落在 sm 分支真实可用的范围内 | domains/window-form.md「窗口尺寸下限」 |

## 状态异常

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 已存在的分屏页面再次打开，参数或内容不更新 | `window-03`：目标 Ability 没实现 `onNewWant`（singleton 复用时不走 `onCreate`）；页面 `@Entry` 没声明 `useSharedStorage: true`，`@LocalStorageLink` 绑不上 | 实现 `onNewWant` 更新 `LocalStorage`；页面用 `@Entry({ useSharedStorage: true })` | domains/window-form.md「应用内分屏」 |
| 旋转或窗口切换后页面底部或右侧出现多余留白 | `size-09`：`display.on('change')` 的回调参数只有 display id，不带宽高；回调里再 `getDefaultDisplaySync()` 时属性可能还没更新 | 尺寸变化一律听 `windowSizeChange` 并用回调参数，不在 display 回调里主动查 | bug-fix-size-layout.md SIZE-09 |
| 调大系统显示大小或退出自由多窗后页面没有重新适配 | `size-06`：只监听 `windowSizeChange`。DPI 变化时窗口物理尺寸可能没变，`windowSizeChange` 根本不触发；就算触发了，回调里 `getWindowDensityInfo()` 拿到的也还是旧 DPI，px→vp 换算全错 | 断点一律取 `getWindowWidthBreakpoint()` 系统返回值，不要自己用 px 换算推断点；凡有 vp 参与判断的地方，`windowSizeChange` 与 **`systemDensityChange` 两个监听都要挂** | BreakpointSystem.ets |
| 页面反复进入后出现重复响应，或退出后旧状态仍影响页面 | 窗口监听生命周期未闭环：重复注册、注销时没有使用同一回调引用，或窗口销毁时未清理 | 在 loadContent 入口幂等注册，aboutToDisappear/onDestroy 用相同引用成对 off，并对销毁时窗口异常做降级 | WindowSizeChangeListener.ets、BreakpointEntryRegistration.ets、domains/window-form.md |

## 窗口配置异常

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 目标页面预期分屏打开，却显示为全屏 | `window-02`：① 未传 `StartOptions` 或没指定 `windowMode`（不传就是全屏启动）；② `module.json5` 没声明 `"split"`，或写成不存在的 `"splitScreen"`；③ 用了不存在的 `WINDOW_MODE_FLOATING` 枚举 | `startAbility` 必传 `StartOptions`，`windowMode` 取 `WINDOW_MODE_SPLIT_PRIMARY`/`_SECONDARY`；`supportWindowMode` 补 `"split"` | domains/window-form.md「应用内分屏」 |

## 遮挡

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 页面进入系统悬浮窗后，顶部操作按钮被系统控制条遮挡 | `window-04`：悬浮窗顶部有系统控制条，与隐藏了状态栏的应用 UI 重叠 | 监听 `windowStatusChange`，`FLOATING` 时取 `getWindowAvoidArea(TYPE_SYSTEM).topRect.height` 转 vp 作顶部 padding，其余形态归零 | domains/window-form.md「悬浮窗顶部避让」 |
