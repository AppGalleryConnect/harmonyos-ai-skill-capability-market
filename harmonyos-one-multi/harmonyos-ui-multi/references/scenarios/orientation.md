# 场景：方向与旋转

> 边界：扫码 customScan、拍照、录像预览等使用相机的页面的方向问题（被系统强制横屏、退出未恢复、横竖屏来回互搏、预览只占一小块）不适用本场景，交给 `harmonyos-camera-multi` 的 `references/camera-orientation-window.md`。

## 元素错位

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 横屏或竖屏切换后页面仍按原方向排布，或旋转 180° 后页面没有同样翻转 | `orient-09`：没定义横向断点变体；`List`/`Scroll` 没设高度，父容器高度被内容撑开，手势识别不了 | 补横屏布局分支；`List` 给 `height('100%')` 或 `layoutWeight(1)` | domains/orientation.md「旋转不等于断点变化」、domains/size-layout.md「窗口监听」（原则参考，无专项资产） |
| 旋转 180° 后页面没有同样翻转 | ① 页面方向策略固定在单向，或受系统旋转锁和设备允许方向限制；② 自定义定位或方向相关内容只监听 windowSizeChange，180° 旋转不改变宽高，回调不触发 | 先核对产品允许方向、窗口模式与旋转锁，沿用适合目标形态的窗口策略；需要随 180° 更新的自定义内容同时消费 display change 的方向信息，监听成对回收并保留回调引用；宽高仍使用 windowSizeChange 的回调参数，不在 display 回调中查询旧尺寸 | domains/orientation.md「旋转不等于断点变化」、window-rotation-policy.md |

## 状态异常

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 折叠开合时画面连续闪烁两次，内容位置反复变化 | `orient-05`：在 `foldStatusChange` 里更新布局，但此刻窗口尺寸还没变；随后 `windowSizeChange` 又算一遍 | 布局响应式一律听 `windowSizeChange`/断点，`foldStatusChange` 不用于布局 | bug-fix-orientation.md 案例5 |
| 横竖屏切换时页面白屏、无响应、明显卡顿或被重置 | `orient-10`：旋转触发全量重建，或布局计算阻塞主线程 | 耗时初始化移到 `taskpool`；旋转前后内容不变的子组件加 `@Component({freezeWhenInactive: true})` | domains/orientation.md「横竖屏切换的性能」 |

## 留白

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 旋转或窗口切换后页面底部或右侧出现多余留白 | `size-09`：`display.on('change')` 的回调参数只有 display id，不带宽高；回调里再 `getDefaultDisplaySync()` 时属性可能还没更新 | 尺寸变化一律听 `windowSizeChange` 并用回调参数，不在 display 回调里主动查 | bug-fix-size-layout.md SIZE-09 |
| 横屏或竖屏切换后页面仍按原方向排布，出现页面留白 | `orient-09`：没定义横向断点变体；`List`/`Scroll` 没设高度，父容器高度被内容撑开，手势识别不了 | 补横屏布局分支；`List` 给 `height('100%')` 或 `layoutWeight(1)` | domains/orientation.md「旋转不等于断点变化」、domains/size-layout.md「窗口监听」（原则参考，无专项资产） |

## 截断

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 横竖屏切换时，轮播图区域被非预期裁切 | `size-05`：① 只设 `width` 不设 `height`，大屏下按原图比例把高度也放大；② `width('100%')`+`height('100%')`+`ImageFit.Cover` 且容器高度是固定像素算出来的，Cover 强行拉伸裁剪；③ 直接用了 `ImageFit.Fill` | 用 `aspectRatio` 锁比例，或给高度加 `constraintSize` 上限；`Fill` 换 `Cover`/`Contain` | bug-fix-size-layout.md SIZE-05 |
| 横竖屏切换时，轮播图区域被非预期裁切 | `size-18`：`displayCount` 默认 1；`itemSpace` 不设时多张之间没间距；`prevMargin`/`nextMargin` 只管视口边缘露出，**不是项间距**；把轮播当"一张图"加限宽是归类错误——轮播是同质内容的重复模式 | 五个属性一起按断点设：`displayCount` 1/2/3/3、`itemSpace` 0/12/16/16vp，并联动 `indicator`（多张可见时应关掉）、`prevMargin`、`nextMargin`；去掉 `Swiper` 自身的 `maxWidth`，防变形用 `ImageFit`/`aspectRatio` | domains/size-layout.md |
| 横竖屏切换后，轮播图等内容区出现图片或文字截断 | `size-09`：`display.on('change')` 的回调参数只有 display id，不带宽高；回调里再 `getDefaultDisplaySync()` 时属性可能还没更新 | 尺寸变化一律听 `windowSizeChange` 并用回调参数，不在 display 回调里主动查 | bug-fix-size-layout.md SIZE-09 |

## 自然方向

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 分屏、悬浮窗或自由窗口中页面方向与窗口不匹配 | `orient-03`：系统在分屏、悬浮窗、自由多窗下**忽略**应用旋转策略。调用不报错但无效，是系统级行为，绕不过去 | 核对所用配置层级的生效条件，再确认窗口模式；页面级属性要求 API 19+、Navigation 路由、全屏主窗口、Navigation 占满页面及 STANDARD 模式。这些多窗模式下仍改用布局适配，不能靠换配置层级绕过系统限制 | bug-fix-orientation.md 案例3、domains/orientation.md「setPreferredOrientation 的适用边界」、[三级配置对比](../window-rotation-configuration.md#三级配置与方案对比)、[页面级配置前提](../window-rotation-configuration.md#页面级配置navigation-自动交接) |
| 折叠屏展开态横屏使用中却被强制竖屏 | `orient-01`：用 `deviceInfo.deviceType === 'phone'` 判手机后锁竖屏——**折叠屏的 deviceType 也返回 `'phone'`** | 不按设备类型单独锁竖屏；需求与桌面一致时在目标 Ability 声明 orientation: follow_desktop；确有自定义差异时，沿用已有方案区分折叠设备或结合窗口断点判断 | bug-fix-orientation.md 案例1、domains/orientation.md、[应用级配置与示例](../window-rotation-configuration.md#应用级配置启动方向与统一基线) |
| 调大系统显示大小后应用错误切换为竖屏 | `orient-06`：官方最佳实践推荐的 `348vp` 阈值判断依赖 `px2vp()`，而 DPI 一变换算结果就变。**Mate 60 Pro 实测：DPI 480→630，最小边 vp 从 390 跌到 320**，跌破阈值 | 阈值改用**物理像素**判定（约 520px 并留余量），或改用系统断点返回值。这条推翻了官方示例代码 | bug-fix-orientation.md 案例6、domains/orientation.md「遗留 348vp 业务判据与它的坑」 |
| 折叠展开态或平板显示成手机竖屏，窗口变化后仍保持错误方向 | `orient-11`：以设备类型或单一宽度阈值推断方向，没有结合窗口宽度和高度断点，也没有在窗口尺寸变化后刷新判断 | 先对照需求是否等价于 FOLLOW_DESKTOP，等价时用应用级声明；确有自定义差异才用宽高断点组合并监听 windowSizeChange 更新；不要用设备类型单独锁竖屏 | bug-fix-supplemental-scenarios.md、domains/orientation.md、[window-rotation-configuration.md](../window-rotation-configuration.md) |
| 退出视频、直播或特定页面后，其他页面未切换到初始方向 | `orient-04`：`setPreferredOrientation` 是窗口级状态；未恢复策略，或把进入时的 `display.rotation` 物理方向快照翻译成固定方向恢复，折叠开合后快照已过期 | 手动路径进入时保存 getPreferredOrientation() 的策略枚举，退出时恢复；API 19+ Navigation 满足条件时可按页声明并由系统交接，两条路径不叠加。全局策略按产品选型，UNSPECIFIED(0) 不作通用重置值；查询接口自身从 API 12 起支持，旧版本由现有管理器记录策略 | bug-fix-orientation.md 案例4、案例8、[窗口级恢复示例](../window-rotation-configuration.md#临时页面设置与恢复示例)、[页面级自动交接示例](../window-rotation-configuration.md#页面级配置navigation-自动交接) |

## 补充根因
| 根因 ID | 典型症状 | 根因 | 修法 |
|---|---|---|---|
| `orient-02` | Tabs + Swiper 的短视频页方向锁死或错乱 | ① `Tabs` 懒创建导致 `aboutToAppear` 只触发一次；② `Swiper.onChange` 里重复锁方向；③ 没区分设备类型 | 方向控制放 `Tabs.onChange`，不放子组件生命周期 |
| `orient-08` | 折叠内屏竖屏下 Navigation 分栏挤成一团 | `Split` 只看**宽度**：内屏竖屏宽度够（Mate X5 约 2204px）就触发分栏，但真正不够的是高度 | 分栏条件同时看宽高断点，竖屏内屏回退单栏 |
