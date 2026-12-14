# 场景：布局适配

## 元素错位

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 按钮与文字相对位置、功能区排列在不同窗口下错乱 | `size-04`：① 都不设 `flexShrink`，全部参与等比收缩；② 容器缺主轴尺寸约束（Row 缺 `width`、Column 缺 `height`），`flexShrink` 根本不触发；③ 缺 `displayPriority`，超宽时截断而非按优先级隐藏；④ 已有 `displayPriority`，仍按宽度计算 `visibleCount` 并 `slice` / `filter`，两套显隐逻辑冲突；⑤ 误以为同优先级会从尾部逐项隐藏，因而错误弃用 `displayPriority` | 给必须完整的组件设 `flexShrink(0)`、可压缩的设 `1`；补容器主轴尺寸；按重要性隐藏时完整渲染子节点，只用 `displayPriority` 决定显隐（值越大越优先显示，同一整数区间成组显隐），不再手算宽度和可见数量；同优先级子节点同时显隐，多个元素需要整体显隐时先封装为一个直接子组件再设置优先级（对 `Row`/`Column`/`Flex(单行)` 的直接子节点生效；`Flex` 多行换行模式下不生效。必须保持完整的关键子项可额外设置 `flexShrink(0)`，但它不是优先级隐藏的前提） | `bug-fix-size-layout.md` SIZE-04、`row-flexshrink-text-ellipsis.ets`、`displaypriority-container-priority.ets` |
| 按钮、卡片等随窗口拉宽或缩小时发生不合理拉伸、压扁 | `size-04`：① 都不设 `flexShrink`，全部参与等比收缩；② 容器缺主轴尺寸约束（Row 缺 `width`、Column 缺 `height`），`flexShrink` 根本不触发；③ 缺 `displayPriority`，超宽时截断而非按优先级隐藏；④ 已有 `displayPriority`，仍按宽度计算 `visibleCount` 并 `slice` / `filter`，两套显隐逻辑冲突；⑤ 误以为同优先级会从尾部逐项隐藏，因而错误弃用 `displayPriority` | 给必须完整的组件设 `flexShrink(0)`、可压缩的设 `1`；补容器主轴尺寸；按重要性隐藏时完整渲染子节点，只用 `displayPriority` 决定显隐（值越大越优先显示，同一整数区间成组显隐），不再手算宽度和可见数量；同优先级子节点同时显隐，多个元素需要整体显隐时先封装为一个直接子组件再设置优先级（对 `Row`/`Column`/`Flex(单行)` 的直接子节点生效；`Flex` 多行换行模式下不生效。必须保持完整的关键子项可额外设置 `flexShrink(0)`，但它不是优先级隐藏的前提） | `bug-fix-size-layout.md` SIZE-04、`row-flexshrink-text-ellipsis.ets`、`displaypriority-container-priority.ets` |
| 按钮、卡片等随窗口拉宽或缩小时发生不合理拉伸、压扁 | `size-17`：元素宽度写死，没按断点重算数量与间距 | 用断点取值决定列数与 `space`，不要固定宽度硬排 | GridRowExample.ets |
| 预期的大屏侧边导航不出现，或切回手机仍保留错误导航形态 | `size-34`：没有监听窗口断点，或消费端只保存了初始化时的断点快照 | 在统一断点状态源中监听窗口变化，V2 消费端持有响应式状态引用；按断点完整切换 Tabs 五属性并验证 LG→MD→LG。 | BreakpointSystem.ets、ResponsiveTabsExample.ets |

## 布局失效

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 平行视界未出现左右分栏，或仅在部分宽屏形态下生效 | `size-35`：① `easyGo` 未在 entry 模块的 `module.json5` 中引用 profile 配置；② `wideWindowMode`/`squareWindowMode` 未匹配实际路由框架，或方形宽屏缺少 `squareWindowMode`；③ `phone`/`tablet` 专用配置覆盖了 `common`，专用配置中未启用分栏；④ 当前为自由多窗，或系统分屏下未配置 API 26 起的 `enableInSplitScreen`，或窗口宽高不满足分栏条件 | 在 entry 模块用 `easyGo` 引用 `$profile:easy_go`；按实际框架成对配置显示模式与 `navigationSplitOptions` 或 `routerSplitOptions`，两种 options 不同时存在；分别核对有效的设备配置及长方形/方形窗口分支。系统分屏需在 API 26+ 配置 `enableInSplitScreen: true` 且窗口仍满足条件；自由多窗不支持时沿用普通响应式布局，不靠配置强制分栏 | bug-fix-easygo-parallel.md |
| 平行视界中左侧主页或右侧关联内容不正确，页面跳转后的左右配对不符合预期 | `size-36`：① 系统默认主页识别不符合业务，或 `homePage`/`relatedPage` 标识错误；② Navigation 页面标识误写成 Router 路径，`homeNavigationId` 与全局 Navigation 的 `.id()` 不匹配或绑定了其他 Navigation；③ `relatedPage` 依赖动态参数，或没有配置 `homePage`；④ API 26 起 `mode` 写成字符串或模式选错，`pagePairs`/`transPages` 用在错误模式；⑤ 开启后混用 Router 与 Navigation 导致路由行为异常 | 显式配置业务主页，Navigation 使用 NavDestination 的 `name`（Navigation 首页可用 `navBar`），Router 使用 pages 列表中的完整路径；`homeNavigationId` 绑定实际全局路由 Navigation 的 `.id()`。关联页必须有主页且不依赖动态参数。API 26+ 用数值 `mode: 1` 表示导航模式、`mode: 0` 表示购物模式；`pagePairs` 仅在导航模式配置成对的 from/to，`transPages` 仅在购物模式配置固定在右侧的过渡页；统一使用一种路由框架 | bug-fix-easygo-parallel.md |

## 变形

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 按钮、卡片等随窗口拉宽或缩小时发生不合理拉伸、压扁 | 宽高约束失衡：组件没有有效父约束，或固定尺寸与剩余空间分配同时生效 | 用 `constraintSize` 保护必要的最小/最大尺寸，用 `layoutWeight` 分配剩余空间；组件必须先有有效父宽度/高度基准 | `domains/size-layout.md`「固定尺寸的三种替代」「高度参照系连环坑」 |
| 展开态宫格图片、功能图标过大，挤占主要内容 | 图片或图标被简单按宽屏尺寸放大，没有比例和尺寸上限 | 图片使用 `aspectRatio`/`constraintSize` 约束比例和大小；不要在宽屏布局中只放大图片或图标 | domains/size-layout.md「媒体尺寸约束」 |
| 展开态宫格图片、功能图标过大，挤占主要内容 | `font-01`：错误使用**`lpx` 单位**——它按屏幕宽度等比缩放，宽屏下同样的数字对应更大的显示尺寸。 | 字号用 `fp`、尺寸用 `vp`；需要随断点变化时按断点取值，别让单位替你做缩放 | domains/size-layout.md「文本容器约束」 |
| 宽屏窗口上，网格排列的图片或功能图标过大，挤占主要内容或可视内容减少 | `size-21`：`GridRow.breakpoints.value` 被写成两个值（`['600vp','840vp']`），lg/xl 两档边界缺失、**永不触发**；或漏写 `GridRow.columns`，`span` 找不到分母、退化成按内容排布 | `value` 写完整四值 `['320vp','600vp','840vp','1440vp']`（每个元素必须带 vp 单位）；`columns` 显式声明各档总格数（详见 `domains/size-layout.md`「GridRow 配置」） | GridRowBreakpoints.ets |
| 宽屏窗口上，网格排列的图片或功能图标过大，挤占主要内容或可视内容减少 | `size-24`：未根据设备断点配置列数/边距递增，或列数序列配成 md 与 lg 持平（如 `span` sm 12 / md 6 / lg 6 / xl 4），递增被推迟到 xl | 列数逐档递增（基线 1 → 1/2/3）；md→lg 持平仅在项数固定已排满、最小宽度限制等内容侧理由成立时允许，并把理由写入说明；交付前把各档配置换算成列数序列自查形状（见 `domains/size-layout.md`「列数递增原则」） | domains/size-layout.md |
| 轮播图、功能图片或应用自绘启动页图片被拉伸、压缩 | `size-05`：① 只设 `width` 不设 `height`，大屏下按原图比例把高度也放大；② `width('100%')`+`height('100%')`+`ImageFit.Cover` 且容器高度是固定像素算出来的，Cover 强行拉伸裁剪；③ 直接用了 `ImageFit.Fill` | 用 `aspectRatio` 锁比例，或给高度加 `constraintSize` 上限；`Fill` 换 `Cover`/`Contain` | `bug-fix-size-layout.md` SIZE-05 |
| 轮播图、功能图片或应用自绘启动页图片被拉伸、压缩 | `size-18`：`displayCount` 默认 1；`itemSpace` 不设时多张之间没间距；`prevMargin`/`nextMargin` 只管视口边缘露出，**不是项间距**；把轮播当"一张图"加限宽是归类错误——轮播是同质内容的重复模式 | 五个属性一起按断点设：`displayCount` 1/2/3/3、`itemSpace` 0/12/16/16vp，并联动 `indicator`（多张可见时应关掉）、`prevMargin`、`nextMargin`；去掉 `Swiper` 自身的 `maxWidth`，防变形用 `ImageFit`/`aspectRatio` | domains/size-layout.md「重复布局要点」、layout-strategies.md「轮播/横幅」 |

## 截断

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 跳转后目标页面显示白屏 | `size-14`：目标页 `build()` 直接返回 `Column`，没有用 `NavDestination()` 包装——框架识别不了 | 目标页根容器必须是 `NavDestination` | bug-fix-size-layout.md LAYOUT-05 |
| 宽屏或平行视界下页面内容区不显示，或整页只剩导航栏 | `size-15`：`Navigation` 包在分区容器**外面**了。Navigation 把直接子组件当 navBar 内容，分区容器整体被当成了 navBar，它的内容区无法独立显示 | 反过来：分区容器（`SideBarContainer`/`Tabs`）在外，`Navigation` 放进它的内容区 | bug-fix-size-layout.md LAYOUT-06 |
| 宽屏或平行视界下页面只显示左侧内容，右侧为空白 | `size-23`：`Navigation` 未显式设置 `.mode()`，而其默认值是 `NavigationMode.Auto`：窗口宽 ≥600vp 自动切 Split 双栏，右侧详情栏无路由而空白；手机宽度（<600vp）一直是 Stack，单设备工程从未暴露 | 分栏前提不满足时显式 `.mode(NavigationMode.Stack)` 固定单栏基线，大屏改用重复（增列）/缩进自适应；若用户确认采用分栏，用 `onNavigationModeChange` 在切到 Split 时推默认路由，避免右栏空白（详见 `domains/size-layout.md`「分栏布局要点」） | domains/size-layout.md |
| 平行视界中左侧主页或右侧关联内容不正确，右栏为空或页面配对错误 | `size-36`：① 系统默认主页识别不符合业务，或 `homePage`/`relatedPage` 标识错误；② Navigation 页面标识误写成 Router 路径，`homeNavigationId` 与全局 Navigation 的 `.id()` 不匹配或绑定了其他 Navigation；③ `relatedPage` 依赖动态参数，或没有配置 `homePage`；④ API 26 起 `mode` 写成字符串或模式选错，`pagePairs`/`transPages` 用在错误模式；⑤ 开启后混用 Router 与 Navigation 导致路由行为异常 | 显式配置业务主页，Navigation 使用 NavDestination 的 `name`（Navigation 首页可用 `navBar`），Router 使用 pages 列表中的完整路径；`homeNavigationId` 绑定实际全局路由 Navigation 的 `.id()`。关联页必须有主页且不依赖动态参数。API 26+ 用数值 `mode: 1` 表示导航模式、`mode: 0` 表示购物模式；`pagePairs` 仅在导航模式配置成对的 from/to，`transPages` 仅在购物模式配置固定在右侧的过渡页；统一使用一种路由框架 | bug-fix-easygo-parallel.md |
| 平行视界左右页面中，同一图片或内容只在一侧显示，另一侧为空白 | `size-38`：左右两个页面通过组件复用（如 `NodeContainer`）共用同一个 UI 资源实例，该资源同一时刻只能挂载并显示在一个页面 | 两侧使用独立的 UI 资源实例或节点树；业务数据和资源地址可以共享，但不要把同一个节点实例同时挂载到左右两页。分别维护各实例的挂载和释放，按自定义组件复用规则处理生命周期 | bug-fix-easygo-parallel.md |
| 平行视界分栏后图片或文字越出页面边界，内容被截断 | `size-37`：① 页面实际只有单栏空间，`enableReducedContainerSize` 默认关闭，页面仍用整窗的 lpx 基准、横向断点或窗口/屏幕宽度计算布局；② 分栏比例变化后仍保留原来的宽度和坐标；③ API 26 起读取 `WindowProperties.drawableRect` 的内容未启用 `drawableRectHook`，仍使用整窗绘制范围；④ 固定尺寸或绝对定位子内容超出所属页面边界 | 优先让内容依赖有界父容器的自适应布局；需要兼容原有整窗计算时开启 `enableReducedContainerSize: true`，按右侧页面尺寸缩放相关基准，退出分栏时该能力自动失效，不硬编码为整窗的一半。API 23+ 使用 navDestinationUpdate/routerPageUpdate 中的页面大小，或 onNavDestinationSizeChange()/onRouterPageSizeChange() 更新页面尺寸；API 26+ 使用 drawableRect 的页面可配置 `drawableRectHook: true`。随所属页面尺寸变化更新宽度与位置，移除跨栏固定定位，不能只裁剪内容掩盖错误约束 | bug-fix-easygo-parallel.md |
| 分栏后局部区域变窄，内容被截断 | `size-10`：断点参考系绑到了窗口宽度，而组件自身宽度才是要跟的量（**注意方向**：整页布局要 `WindowSize`，局部容器反而要 `ComponentSize`，两者不能一刀切） | 明确这段栅格跟谁：跟窗口用 `WindowSize`，跟自身用 `ComponentSize`，别混 | GridRowBreakpoints.ets |
| 窄屏、横屏或分屏后，页面右侧、顶部或底部超出可用区域 | 页面固定宽高且只按窄屏尺寸设计，父容器约束没有随窗口变化 | 使用窗口断点和 `windowSizeChange` 更新响应式状态，优先用百分比尺寸/`layoutWeight`；多设备重排时用 `GridRow`/`GridCol` 调整布局 | domains/size-layout.md「固定尺寸的三种替代」 |
| 窄屏、横屏或分屏后，页面右侧、顶部或底部超出可用区域 | 局部 GridRow 仍按整窗断点排列，或内容没有滚动承接 | 局部容器使用 `ComponentSize`，长内容使用 `List`/`Scroll`，避免把固定高度传给子组件 | GridRowBreakpoints.ets |
| 系统启动窗口中的启动图标显示不全 | `size-07`：`module.json5` 的 `startWindowIcon` 用了超大尺寸图（**超过 256×256** 即被按上限裁切）；简易启动页按原始尺寸居中显示且**不缩放** | 换成 ≤256×256 的图标资源，别为单一机型全屏尺寸设计；需要复杂启动画面时改用增强启动页 `startWindow`（API 19+） | bug-fix-size-layout.md SIZE-07 |
| 长列表、登录表单超出屏高，末尾内容或操作按钮无法到达 | `size-02`：三种：① 主体没有 `Scroll` 承接；② 用 `Row`/`Column`/`Stack` + `ForEach` 渲染长列表；③ 外层 `maxHeight`/`sheetMaxHeight` 限死了高度 | 主体套 `Scroll`；长列表换 `List`/`LazyForEach`；去掉过紧的高度上限 | ist-scroll-extension-avoid-truncation.ets |
| 长列表、登录表单超出屏高，末尾内容或操作按钮无法到达 | `size-27`：页面为「固定高度头栏（如 NavHeaderBar）+ Column」结构：Column 设 `height('100%')`（= 整页高），内部 Scroll 设 `layoutWeight(1)`，则 Scroll 高 = 整页高 − 按钮高。**`layoutWeight` 的参照系是父容器 Column**，没有扣除同级头栏占位；头栏高 > 按钮高时 NavHeaderBar + Column 总高超出页面，按钮被顶出视口，键盘弹出进一步压缩可视区后症状加剧 | 子组件设 `layoutWeight(1)`、父组件设 `height('100%')` 且父组件在页面中还有其他同级占位组件（头栏/页签/底栏）时，**父组件也改设 `layoutWeight(1)`** 占据剩余空间，让权重参照系先扣掉同级占位再分配；不要去调 `KeyboardAvoidMode`——根因与键盘无关（完整正反例见 `cases/bug-fix-size-layout.md` SIZE-11） | bug-fix-size-layout.md SIZE-11 |
| 轮播、首页头图或分享预览页中的图片被非预期裁切 | `size-05`：① 只设 `width` 不设 `height`，大屏下按原图比例把高度也放大；② `width('100%')`+`height('100%')`+`ImageFit.Cover` 且容器高度是固定像素算出来的，Cover 强行拉伸裁剪；③ 直接用了 `ImageFit.Fill` | 用 `aspectRatio` 锁比例，或给高度加 `constraintSize` 上限；`Fill` 换 `Cover`/`Contain` | bug-fix-size-layout.md SIZE-05、domains/size-layout.md「媒体尺寸约束」 |
| 轮播、首页头图或分享预览页中的图片被非预期裁切 | `size-18`：`displayCount` 默认 1；`itemSpace` 不设时多张之间没间距；`prevMargin`/`nextMargin` 只管视口边缘露出，**不是项间距**；把轮播当"一张图"加限宽是归类错误——轮播是同质内容的重复模式 | 五个属性一起按断点设：`displayCount` 1/2/3/3、`itemSpace` 0/12/16/16vp，并联动 `indicator`（多张可见时应关掉）、`prevMargin`、`nextMargin`；去掉 `Swiper` 自身的 `maxWidth`，防变形用 `ImageFit`/`aspectRatio` | domains/size-layout.md「重复布局要点」、layout-strategies.md「轮播/横幅」 |
| 启动页图片或图片中底部文字截断 | `size-28`：简易启动页的 `startWindowIcon` 按实际尺寸居中显示，不随窗口缩放；把针对单一设备设计的整屏图片或文字放入简易配置会超出展示区域 | 复杂启动页改用 API 19 起的 `startWindow` 增强配置；使用 `startWindowIllustration`、`startWindowBrandingImage` 和背景图的比例填充，关键文字不要放在窗口高度不足时可能隐藏的品牌区域；资源分辨率仍建议不超过 256×256。详见 `references/startup-media.md` | startup-media.md、bug-fix-supplemental-scenarios.md |
| 横屏或短窗口下，弹窗顶部、正文或关闭按钮越界 | `size-19`：弹窗写死高度，横屏窗口高度不够 | 改 `bindSheet` + `detents`，或限制最大高度 `'90%'`；小方形屏上内容区还要套 `Scroll` | domains/size-layout.md「高度参照系连环坑」、bug-fix-size-layout.md SIZE-02（相关高度约束案例；无 bindSheet 专项资产） |
| 自定义弹窗内容横向溢出，无法保持在窗口内 | `size-08`：外层组件**没有显式宽度**——宽度由子内容撑开时 `maxWidth` 没有基准可约束。高发于 `@CustomDialog`、`bindContentCover` 的 `@Builder`、`promptAction.openCustomDialog` 的根组件（都不在有宽度约束的父容器内） | 给根组件补 `.width('100%')` 或 `layoutWeight`，再用 `constraintSize` 限上限 | bug-fix-size-layout.md SIZE-08 |
| constraintSize 的 maxWidth/maxHeight 不生效，内容横向溢出或纵向溢出 | `size-39`：组件在该方向**没有尺寸基准**（宽度与高度各自独立判断；三来源全无——无 `.width()`/`.height()`、父容器该方向无有界约束、无 `layoutWeight`）——父子约束关系反转，**子组件不被父组件约束，反而把父组件撑开**，max 约束没有基准可触发 | 先辨析是否真无基准：有界容器链中（如 `Scroll` 非滚动方向透传约束）不写尺寸 max 约束也生效，别盲目补宽高；确认无界环境后给组件补显式 `.width()`/`.height()` 基准（`layoutWeight` 在交叉轴、无界父容器、`Flex`/`Stack`/`Grid` 中都不算），再用 `constraintSize` 限上限 | bug-fix-size-layout.md SIZE-39 |
| 空间不足时，关键按钮被压缩，次要内容仍完整占位 | `size-04`：① 都不设 `flexShrink`，全部参与等比收缩；② 容器缺主轴尺寸约束（Row 缺 `width`、Column 缺 `height`），`flexShrink` 根本不触发；③ 缺 `displayPriority`，超宽时截断而非按优先级隐藏；④ 已有 `displayPriority`，仍按宽度计算 `visibleCount` 并 `slice` / `filter`，两套显隐逻辑冲突；⑤ 误以为同优先级会从尾部逐项隐藏，因而错误弃用 `displayPriority` | 给必须完整的组件设 `flexShrink(0)`、可压缩的设 `1`；补容器主轴尺寸；按重要性隐藏时完整渲染子节点，只用 `displayPriority` 决定显隐（值越大越优先显示，同一整数区间成组显隐），不再手算宽度和可见数量；同优先级子节点同时显隐，多个元素需要整体显隐时先封装为一个直接子组件再设置优先级（对 `Row`/`Column`/`Flex(单行)` 的直接子节点生效；`Flex` 多行换行模式下不生效。必须保持完整的关键子项可额外设置 `flexShrink(0)`，但它不是优先级隐藏的前提） | `bug-fix-size-layout.md` SIZE-04、`displaypriority-container-priority.ets`、`row-displaypriority-truncation.ets` |
| 金刚区、九宫格在窗口变窄后，边缘按钮被裁掉 | `size-04`：① 都不设 `flexShrink`，全部参与等比收缩；② 容器缺主轴尺寸约束（Row 缺 `width`、Column 缺 `height`），`flexShrink` 根本不触发；③ 缺 `displayPriority`，超宽时截断而非按优先级隐藏；④ 已有 `displayPriority`，仍按宽度计算 `visibleCount` 并 `slice` / `filter`，两套显隐逻辑冲突；⑤ 误以为同优先级会从尾部逐项隐藏，因而错误弃用 `displayPriority` | 给必须完整的组件设 `flexShrink(0)`、可压缩的设 `1`；补容器主轴尺寸；按重要性隐藏时完整渲染子节点，只用 `displayPriority` 决定显隐（值越大越优先显示，同一整数区间成组显隐），不再手算宽度和可见数量；同优先级子节点同时显隐，多个元素需要整体显隐时先封装为一个直接子组件再设置优先级（对 `Row`/`Column`/`Flex(单行)` 的直接子节点生效；`Flex` 多行换行模式下不生效。必须保持完整的关键子项可额外设置 `flexShrink(0)`，但它不是优先级隐藏的前提） | `bug-fix-size-layout.md` SIZE-04、`displaypriority-container-priority.ets`、`row-displaypriority-truncation.ets` |

## 留白

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 业务区之间间距过大，或页面底部出现多余空白 | 固定大间距或占位高度不合理，或两端对齐方式与内容高度不匹配 | 用 `Blank().layoutWeight(1)` 配合合理 `constraintSize` 分配剩余空间；短列表按需使用 `FlexAlign.Start`/`HorizontalAlign.Start` | domains/size-layout.md「半屏/分屏压缩：弹性 Blank 替代固定大间距」 |
| 上方内容过高时下方区域被挤出或上下区域重叠 | `size-13`：`SpaceBetween` 要求子内容总高 ≤ 容器高才能把子项推到两端；小屏上区超高后它直接失效 | 上区套 `Scroll` 或 `layoutWeight(1)`，别依赖 `SpaceBetween` 兜底 | bug-fix-size-layout.md LAYOUT-04 |
| 短列表居中显示，没有从页面顶部开始 | `size-25`：① `breakpoints.value` 含非法元素——格式必须是「数字+vp」，`'0'`/`'600'` 这类无单位值导致**整个数组静默回退默认** `['320vp','600vp','840vp']`（无 xl 档），编译运行都不报错；② 默认首值 320vp 使 xs 档 [0,320) 真实存在，`span` 对象未写 `xs` 时没有前档可继承、落到默认值 1；③ 滚动容器未撑满父容器或宿主主轴对齐非 Start，短列表被按内容尺寸居中放置 | ① 每个元素带 vp 单位的完整四值 `['320vp','600vp','840vp','1440vp']`；② `GridCol.span` 从 `xs` 显式给起（通常与 sm 基线一致）；③ 首选滚动容器撑满可用空间（`layoutWeight(1)`/`height('100%')`），其次父容器 `justifyContent(FlexAlign.Start)`；`Scroll` 加 `.alignSelf(ItemAlign.Start)` 实证有效但不通用，加完必须在目标形态验证顶部对齐（详见 `domains/size-layout.md`「GridRow 配置」） | GridRowBreakpoints.ets |
| 窗口变化后网格列数或排列没有变化 | 断点数组、columns、xs/span 或列数递增配置不完整 | 使用已有 `size-21`、`size-24`、`size-25` 规则，按需配置完整自定义断点和 GridRow | GridRowBreakpoints.ets |
| 窗口变化后网格列数或排列异常 | `size-21`：`GridRow.breakpoints.value` 被写成两个值（`['600vp','840vp']`），lg/xl 两档边界缺失、**永不触发**；或漏写 `GridRow.columns`，`span` 找不到分母、退化成按内容排布 | `value` 写完整四值 `['320vp','600vp','840vp','1440vp']`（每个元素必须带 vp 单位）；`columns` 显式声明各档总格数 `{ sm:12, md:12, lg:12, xl:12 }`（详见 `domains/size-layout.md`「GridRow 配置」） | GridRowBreakpoints.ets |
| 宽屏的卡片内容列数不增加，内容区域大小不变，出现左右或上下留白 | `size-24`：列数序列配成 md 与 lg 持平（如 `span` sm 12 / md 6 / lg 6 / xl 4），递增被推迟到 xl；xl 要求窗口 ≥1440vp，覆盖设备清单里没有任何设备到得了（最大约 1137vp，全在 lg） | 列数逐档递增（基线 1 → 1/2/3）；md→lg 持平仅在项数固定已排满、最小宽度限制等内容侧理由成立时允许，并把理由写入说明；交付前把各档配置换算成列数序列自查形状（见 `domains/size-layout.md`「列数递增原则」） | domains/size-layout.md |
| 自定义键盘在展开态右侧、底部留白，或面板过高 | `avoid-12`：builder 内硬编码了设备宽度（如 `width(459)`，常是某机型外屏宽）且外层 `alignItems(HorizontalAlign.Start)` → 宽屏面板（展开态可达 ~711vp）右侧空一大块；按键区固定 `height` 没填满根 `Column` → 底部空隙；根组件写死 `height` 不随屏高变化 → 整体过高/过矮。手机态面板更窄（内容被裁/填满）所以右侧留白只在宽屏暴露 | 三个症状各对症，不要混用：右侧留白→内容改 `width('100%')` 铺满并去掉左对齐（铺满是自定义键盘的标准形态，直接做即可，不必询问用户）；底部留白→按键区固定高度改 `layoutWeight(1)` 填满剩余高度；整体过高→键盘高度按屏高动态算（`display.getDefaultDisplaySync().height` 经 `px2vp()` 后取比例，如屏高/2），不要写死。完整正反例见 `cases/bug-fix-avoid-areas.md` 场景13 | bug-fix-avoid-areas.md 场景13 |
| 宽屏业务页缩成中间窄条，两侧大片空白 | `size-16`：容器宽度不随窗口伸展；或整页仍是单列堆叠，没有重复/分栏变体 | 先判页面类型再选模式：同质内容加列数、有主从关系走分栏、单列内容用 `GridCol` span+offset 限宽居中 | domains/size-layout.md「重复布局要点」 |
| 应用自绘启动页缩成中间窄条，两侧大片空白 | `size-16`：容器宽度不随窗口伸展；或整页仍是单列堆叠，没有重复/分栏变体 | 先判页面类型再选模式：同质内容加列数、有主从关系走分栏、单列内容用 `GridCol` span+offset 限宽居中 | layout-strategies.md |
| 宽屏列表、卡片或轮播仍保持单列，增大窗口也不增加信息量 | `size-16`：容器宽度不随窗口伸展；或整页仍是单列堆叠，没有重复/分栏变体 | 先判页面类型再选模式：同质内容加列数、有主从关系走分栏、单列内容用 `GridCol` span+offset 限宽居中 | layout-strategies.md |
| 宽屏列表、卡片或轮播仍保持单列，增大窗口也不增加信息量 | `size-18`：`displayCount` 默认 1；`itemSpace` 不设时多张之间没间距；`prevMargin`/`nextMargin` 只管视口边缘露出，**不是项间距**；把轮播当"一张图"加限宽是归类错误——轮播是同质内容的重复模式 | 五个属性一起按断点设：`displayCount` 1/2/3/3、`itemSpace` 0/12/16/16vp，并联动 `indicator`（多张可见时应关掉）、`prevMargin`、`nextMargin`；去掉 `Swiper` 自身的 `maxWidth`，防变形用 `ImageFit`/`aspectRatio` | domains/size-layout.md「重复布局要点」、layout-strategies.md「轮播/横幅」 |
| 宽屏页面只显示左侧内容，右侧为空白 | `size-23`：`Navigation` 未显式设置 `.mode()`，而其默认值是 `NavigationMode.Auto`：窗口宽 ≥600vp 自动切 Split 双栏，右侧详情栏无路由而空白；手机宽度（<600vp）一直是 Stack，单设备工程从未暴露 | 分栏前提不满足时显式 `.mode(NavigationMode.Stack)` 固定单栏基线，大屏改用重复（增列）/缩进自适应；若用户确认采用分栏，用 `onNavigationModeChange` 在切到 Split 时推默认路由，避免右栏空白（详见 `domains/size-layout.md`「分栏布局要点」） | SplitNavTwoColumn.ets |
| 子项之间的间距没有随父容器宽度均分 | 间距均分语义：容器未使用主轴 `SpaceEvenly` | 在明确主轴宽度的容器上使用 `justifyContent(FlexAlign.SpaceEvenly)`，由布局引擎按剩余空间均分间距 | domains/size-layout.md「均分布局优先 SpaceEvenly」 |
| 子项宽度没有均分父容器，出现宽屏留白或窄屏挤压 | 尺寸均分语义：子项固定宽度或未分配权重 | 使用 `layoutWeight`、`flexGrow` 或百分比让子项等宽，不用固定 margin 模拟尺寸均分 | domains/size-layout.md「均分布局优先 SpaceEvenly」 |
| 启动页播放视频两侧留白 | `size-29`：① 视频保持原始比例时无法填满窗口，直接使用 `Contain` 会保留两侧空白；② 前景 `Video` 同时占满全窗口并使用 `Contain`，原生 surface 自己绘制黑色留白，覆盖了下面的背景视频 | 在应用自绘视频页面使用独立双 surface：背景 `Video` 全窗口 `Cover` 并直接施加模糊；前景 `Video` 按媒体真实宽高比建立自身 bounds（竖屏以 `height('100%').aspectRatio(sourceAspect)` 为基准，再居中叠放；背景不承载交互、音频和业务状态。详见 `references/startup-media.md` | startup-media.md、bug-fix-supplemental-scenarios.md |

## 遮挡

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| 固定底栏、悬浮操作区盖住正文或隐私协议入口 | `size-11`：用 `Stack` 当根容器 + `alignContent: BottomStart` 定位底部栏，层叠必然覆盖 | 根容器换 `Column`，底部栏作为兄弟节点；确需层叠时给主内容留出等高 padding | bug-fix-size-layout.md LAYOUT-02 |
| 左右分栏的显示窗口中，右栏变宽后覆盖左栏 | 左右栏使用固定宽度、固定定位或层叠布局，右栏变宽后没有重新扣除左栏占位，内容继续绘制到左栏范围 | 让两栏在有界父容器中按实际剩余空间分配宽度，更新右栏及其子内容的宽度和位置；移除跨栏的固定定位或非必要叠放，需要保留浮层时限定到所属栏位 | bug-fix-easygo-parallel.md「右栏变宽后覆盖左栏」 |
| 平行视界左右分栏的显示窗口中，右栏变宽后内容覆盖左栏 | `size-37`：① 页面实际只有单栏空间，`enableReducedContainerSize` 默认关闭，页面仍用整窗的 lpx 基准、横向断点或窗口/屏幕宽度计算布局；② 分栏比例变化后仍保留原来的宽度和坐标；③ API 26 起读取 `WindowProperties.drawableRect` 的内容未启用 `drawableRectHook`，仍使用整窗绘制范围；④ 固定尺寸或绝对定位子内容超出所属页面边界 | 优先让内容依赖有界父容器的自适应布局；需要兼容原有整窗计算时开启 `enableReducedContainerSize: true`，按右侧页面尺寸缩放相关基准，退出分栏时该能力自动失效，不硬编码为整窗的一半。API 23+ 使用 navDestinationUpdate/routerPageUpdate 中的页面大小，或 onNavDestinationSizeChange()/onRouterPageSizeChange() 更新页面尺寸；API 26+ 使用 drawableRect 的页面可配置 `drawableRectHook: true`。随所属页面尺寸变化更新宽度与位置，移除跨栏固定定位，不能只裁剪内容掩盖错误约束 | bug-fix-easygo-parallel.md |
| Pura X View等圆角屏的贴边内容被圆角裁切 | `size-30`：圆角半径和圆心随设备/显示屏变化，固定边距不能覆盖真实圆角几何 | API 23 起读取 `display.getDefaultDisplaySync().getRoundedCorner()` 的四角 `position`/`radius`，转换为 vp 后对贴边控件加动态安全边距；接口不可用时回退到已有避让区或经过设计确认的固定边距。详见 `references/startup-media.md` | startup-media.md、bug-fix-supplemental-scenarios.md |
| 登录页在短窗口下，上方品牌区压住协议、按钮或其他表单元素 | `size-31`：品牌区按直板手机高度设计，窄折叠外屏/内屏的首屏高度不足，固定品牌占位挤压表单 | 当产品要求首屏完整呈现且不允许滚动时，按高度断点压缩或隐藏 logo/品牌区，保留协议和操作按钮的完整可见空间；这是登录页专用降级规则，不替代一般长表单的 `Scroll`。 | bug-fix-supplemental-scenarios.md、domains/size-layout.md |
| 登录页在短窗口下，上方品牌区压住协议、按钮或其他表单元素 | `size-01`：底部栏/标题栏用固定 `height`，或固定 `padding`/`margin`/包裹层高度占位；小屏上这些固定占位吃掉了大半屏高 | 按高度断点收起底部栏；固定占位改成随断点取值 | bug-fix-size-layout.md SIZE-01 |
| 登录页在短窗口下，上方品牌区压住协议、按钮或其他表单元素 | `size-02`：三种：① 主体没有 `Scroll` 承接；② 用 `Row`/`Column`/`Stack` + `ForEach` 渲染长列表；③ 外层 `maxHeight`/`sheetMaxHeight` 限死了高度 | 主体套 `Scroll`；长列表换 `List`/`LazyForEach`；去掉过紧的高度上限 | list-scroll-extension-avoid-truncation.ets |
| 登录页在短窗口下，上方品牌区压住协议、按钮或其他表单元素 | `size-11`：用 `Stack` 当根容器 + `alignContent: BottomStart` 定位底部栏，层叠必然覆盖 | 根容器换 `Column`，底部栏作为兄弟节点；确需层叠时给主内容留出等高 padding | bug-fix-size-layout.md LAYOUT-02 |

## 重叠

| 现象 | 根因 | 解决方案 | 实施资料 |
|---|---|---|---|
| Tab 图标、名称或相邻页签挤在一起 | `font-01`：**`lpx` 单位**——它按屏幕宽度等比缩放，宽屏下同样的数字对应更大的显示尺寸。这是大屏字体变大的头号原因 | 字号用 `fp`、尺寸用 `vp`；需要随断点变化时按断点取值，别让单位替你做缩放 | domains/size-layout.md「文本容器约束」 |
| Tab 图标、名称或相邻页签挤在一起 | `size-32`：只更新了 Tabs 的方向或位置，未同步 `barPosition`、`vertical`、`barWidth`、`barHeight`、`barMode` 等整组属性 | 用同一断点回调完整、双向赋值五个属性；LG 侧边栏使用 `Scrollable`，SM/MD 恢复底部栏的完整属性链。 | bug-fix-supplemental-scenarios.md、ResponsiveTabsExample.ets |
| Tab 图标、名称或相邻页签挤在一起 | `size-22`：切换 Tabs 容器方向和尺寸后，没有在自定义 `tabBar` 的页签项根节点设置上下边距 | 参考 `cases/bug-fix-size-layout.md` 的 LAYOUT-07，在 LG 下为每个页签项根节点同时设置 `top`、`bottom` margin；数值由模型结合实际布局判断并验证，保持 `BarMode.Scrollable` 处理溢出 | ResponsiveTabsExample.ets |
| 按钮与文字、多个卡片在窗口变窄后重叠 | `size-33`：父容器没有有界主轴宽度，子项没有收缩或换行策略 | 给 Row/Flex 建立有效宽度，按内容设置 `flexShrink`，需要保留信息时使用 `FlexWrap.Wrap` 或 `layoutWeight`；不要把 `displayPriority` 与手算可见数量混用。 | bug-fix-supplemental-scenarios.md、domains/size-layout.md |
| 按钮与文字、多个卡片在窗口变窄后重叠 | `size-04`：① 都不设 `flexShrink`，全部参与等比收缩；② 容器缺主轴尺寸约束（Row 缺 `width`、Column 缺 `height`），`flexShrink` 根本不触发；③ 缺 `displayPriority`，超宽时截断而非按优先级隐藏；④ 已有 `displayPriority`，仍按宽度计算 `visibleCount` 并 `slice` / `filter`，两套显隐逻辑冲突；⑤ 误以为同优先级会从尾部逐项隐藏，因而错误弃用 `displayPriority` | 给必须完整的组件设 `flexShrink(0)`、可压缩的设 `1`；补容器主轴尺寸；按重要性隐藏时完整渲染子节点，只用 `displayPriority` 决定显隐（值越大越优先显示，同一整数区间成组显隐），不再手算宽度和可见数量；同优先级子节点同时显隐，多个元素需要整体显隐时先封装为一个直接子组件再设置优先级（对 `Row`/`Column`/`Flex(单行)` 的直接子节点生效；`Flex` 多行换行模式下不生效。必须保持完整的关键子项可额外设置 `flexShrink(0)`，但它不是优先级隐藏的前提） | `bug-fix-size-layout.md` SIZE-04、`displaypriority-container-priority.ets`、`row-displaypriority-truncation.ets` |
| 按钮与文字、多个卡片在窗口变窄后重叠 | `size-11`：用 `Stack` 当根容器 + `alignContent: BottomStart` 定位底部栏，层叠必然覆盖 | 根容器换 `Column`，底部栏作为兄弟节点；确需层叠时给主内容留出等高 padding | bug-fix-size-layout.md LAYOUT-02 |

## 补充根因
| 根因 ID | 典型症状 | 根因 | 修法 |
|---|---|---|---|
| `size-03` | `AlphabetIndexer` 索引条在高度不足时挤成一团 | 设了 `.autoCollapse(false)`，高度不够也不折叠 | 删掉该设置或改 `true`，让系统按可用高度自动折叠 |
| `size-06` | 用户调大"显示大小"后断点算错、布局跳档；退出自由多窗后断点不刷新 | 只监听 `windowSizeChange`。DPI 变化时窗口物理尺寸可能没变，`windowSizeChange` 根本不触发；就算触发了，回调里 `getWindowDensityInfo()` 拿到的也还是旧 DPI，px→vp 换算全错 | 断点一律取 `getWindowWidthBreakpoint()` 系统返回值，不要自己用 px 换算推断点；凡有 vp 参与判断的地方，`windowSizeChange` 与 **`systemDensityChange` 两个监听都要挂** |
| `size-20` | 扫码框太小/有白条；视频直播两侧黑边或被压缩 | `XComponent` 的 Surface 用了固定尺寸，不随窗口变化更新 | 扫码框用 `width('100%').aspectRatio(1)`；视频监听窗口尺寸变化后重设 Surface 尺寸，横屏保持 16:9 |
| `size-26` | 列表单条记录占满整屏 | 列表项容器（如 `ListItem`）设了 `constraintSize({ minHeight })` 或 `.height()` 型最小高度，其子组件又设了 `.height('100%')`——**设了最小高度后当前组件高度会和父组件一致**（取到 List 可视区高度），子组件 `100%` 再继承这个被撑大的高度，行高失控 | 去掉子组件的 `.height('100%')`，让其按内容自然高度布局；`minHeight` 只留在列表项自身，防止子组件经百分比高度放大到父组件的父组件的高度（完整正反例见 `cases/bug-fix-size-layout.md` SIZE-10） |
