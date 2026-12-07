# 域：折展状态与折痕

覆盖折叠状态检测、悬停布局、折痕避让和开合连续性。系统组件接入见 [场景3](../references/cases/scenario-fold-form.md#场景3视频播放悬停态分屏适配)，自定义分区见 [场景4](../references/cases/scenario-fold-form.md#场景4悬停态折痕区域避让)。

## 布局尺寸与折叠状态的分工

- 普通页面的列数、断点和内容排列使用窗口或容器的实际可用宽高。窗口宽度不能区分展开与半折，两者可能具有相同尺寸。
- 使用 `FolderStack` 时，以 `onHoverStatusChange` 回调的 `isHoverMode` 判断是否已进入悬停布局，不另写一套半折判定替代组件结果。
- 使用自定义布局时，`foldStatusChange` 更新折叠状态，`windowSizeChange` 和根容器 `onAreaChange` 更新尺寸，再根据当前折痕矩形计算分区。
- 不依赖这些事件的固定先后顺序。折叠、窗口、显示和根容器数据变化后，都调用同一个布局刷新方法，避免只在半折事件中按旧尺寸计算一次。

## 折叠状态检测

`display.FoldStatus` 表示折叠状态，`display.FoldDisplayMode` 表示当前显示区域，两者不能互相替代。自定义方案需要初始化折叠状态并监听变化：

```typescript
import { display } from '@kit.ArkUI';

private foldStatus: display.FoldStatus = display.FoldStatus.FOLD_STATUS_UNKNOWN;
private readonly foldCallback = (status: display.FoldStatus): void => {
  this.foldStatus = status;
  this.refreshHoverLayout(); // 合并到工程已有的布局刷新方法
};

// 放入已有的初始化方法，不在每个业务子组件中重复注册。
if (display.isFoldable()) {
  display.on('foldStatusChange', this.foldCallback);
  this.foldStatus = display.getFoldStatus();
  this.refreshHoverLayout();
}
// 对应的释放方法中调用：
// display.off('foldStatusChange', this.foldCallback);
```

使用 `FOLD_STATUS_EXPANDED`、`FOLD_STATUS_FOLDED`、`FOLD_STATUS_HALF_FOLDED` 等 SDK 枚举，不用数字代替。多折轴设备还有组合状态，不能仅处理这三种状态就声称覆盖全部设备。需要区分显示区域时，再接入 `foldDisplayModeChange`。

## 帐篷态检测

系统没有 TENT 枚举。帐篷姿态（合拢后立起、像帐篷一样支在桌面）必须由多个信号组合判定，缺一不可，可复用 [TentModeDetector.ets](../assets/fold-form/TentModeDetector.ets)：

| 信号 | 判定 | 说明 |
|---|---|---|
| 折叠状态 | `FOLD_STATUS_FOLDED` | **严格门槛**。悬停是 `HALF_FOLDED`，其角度（如外屏立起约 100°）可能落在帐篷角度窗口内，不加此门槛悬停会被误判为帐篷并遮蔽悬停布局；二者必须互斥 |
| 显示模式 | `FOLD_DISPLAY_MODE_MAIN` | 帐篷态使用合拢后的外屏；悬停通常在内屏（`FULL`），不能互相替代 |
| 重力横放 | 水平模长超过阈值且 `|gx| > |gy|×倍率` | 重力轴固定于机身，窗口旋转**不改变**读数，因此按重力轴驱动转向不会振荡；水平模长过小表示平放，平放不是帐篷 |
| 折痕轴向 | 原生坐标系矩形 `width > height` | 折痕矩形在原生坐标系中始终是横向条带，与窗口旋转无关；不要用旋转后的窗口内几何判断轴向 |
| 折叠角度 | 任一角度落在窗口内（如 15°–135°） | 仅在收到角度事件后生效；悬停角度也落在窗口内，所以角度窗口不能单独作为判定 |

关键事实与陷阱：

- **没有同步的折叠角度获取接口**。只有 `display.on('foldAngleChange')` 事件（移动时约 10 Hz）；冷启动已处于折叠态时可能收不到任何事件，须回退到 `foldStatus` 判定，不能因“无角度”直接判否。
- 重力首样本到达前（`start()` 后约 100 ms）判定必须保持 false，避免首帧误报。
- 重力监听需要在 `module.json5` 声明 `ohos.permission.ACCELEROMETER`。
- 消费端对进入/退出做防抖时，**挂起的切换不能被后续事件重置**：重力以约 10 Hz 持续回调，“每次事件 clearTimeout 重置”会让防抖永远不触发（表现为转向永不执行）。进入用较短防抖、退出用较长防抖即可，不需要重置逻辑。
- 阈值（角度窗口、轴比、模长）是单机实测起点，不同铰链阻尼和折轴数下需按设备校准，全部保留为配置项。

## 悬停态

### 三种实现方案

| 方案 | 适用结构 | 需要实现的部分 |
|---|---|---|
| `FolderStack` | 普通态按 Stack 堆叠，悬停时将展示内容移到上半屏，其余内容放到下半屏 | 配置 `upperItems`，保持容器全屏，用 `isHoverMode` 调整分区内部的内容 |
| `FoldSplitContainer` | 普通态和悬停态都适合固定二分栏或三分栏 | 提供 `primary`、`secondary` 等 Builder，以及各形态的布局选项 |
| 自定义布局 | 已有自定义实现需要修复，或系统组件无法表达所需的触发条件和布局 | 监听折叠与窗口变化、管理窗口方向、转换折痕坐标、计算分区并恢复退出前的方向策略 |

新适配在结构匹配时优先使用系统组件。修复已有自定义方案时保留现有架构，只补齐缺失的处理；不能把一个 `HALF_FOLDED` 判断函数当成完整方案。

### FolderStack 的接入条件

`FolderStack` 从 API 11 起支持，下面使用的 `onHoverStatusChange` 从 API 12 起支持；仅用于 Stage 模型，其悬停能力有折叠设备限制，详见当前 SDK 的组件说明。

- `upperItems` 不能为空，其中的 ID 应对应要移到上半屏的直接子组件。未配置时，容器作为普通 Stack 使用。
- 容器及父布局应撑满页面；未撑满时会作为普通 Stack 使用。
- `FolderStack` 的父节点不能是 `if/else` 条件渲染节点。需要切换内容时，保持容器和两个区域节点存在，在区域内调整属性或必要的显隐。
- 保留区域节点不代表其中的 `List`、`Video` 等业务组件也被保留。将有状态组件分别写进两套 `if/else` 分支仍会销毁、重建，见 [开合连续性](#开合连续性)。
- 不用容器的 `offset`、`margin` 改变系统分区位置。业务留白放在区域内部处理。
- `.autoHalfFold(true)` 控制系统自动旋转关闭时的半折自动旋转，默认值为 `true`；它不是悬停能力总开关。系统自动旋转开启时遵循系统行为。
- 使用 `.autoHalfFold(false)` 时，如果页面仍需转向，应由已有窗口方向管理逻辑处理，不能同时指望该属性负责转向。

### FoldSplitContainer 的接入条件

该组件从 API 12 起支持。提供 `expandedLayoutOptions`、`hoverModeLayoutOptions`、`foldedLayoutOptions`，并按当前 SDK 类型配置各形态的区域布局。

组件说明中的悬停条件包含窗口宽度大于 600vp、横屏半折；小于等于 600vp 时默认二分栏。这是此组件的规则，不能推广为所有悬停方案的判断条件。`PresetSplitRatio` 表示区域比例，例如 3:2，不是百分数。

### 自定义方案：先请求方向，再根据更新后的尺寸分区

配套示例以 `window.WindowStatusType.FULL_SCREEN` 作为窗口条件。`HoverPhase` 是参考代码定义的枚举，不是 HarmonyOS API：

| 枚举 | 进入条件 | 布局 |
|---|---|---|
| `NORMAL` | 未半折，或窗口不满足该方案的条件 | 普通布局 |
| `WAITING_GEOMETRY` | 已半折且窗口条件满足，但根容器尚无尺寸，或折痕不能用于上下分区 | 保留普通布局，继续处理后续尺寸/显示变化事件 |
| `ACTIVE` | 当前折痕已转换到根容器坐标，上区和下区高度均大于 0 | 根据折痕边界显示上下区域 |

页面要求半折时主动转向时：

1. 检测到 `FOLD_STATUS_HALF_FOLDED` 且窗口条件满足后，调用 `window.setPreferredOrientation()` 请求页面指定的方向。
2. 窗口尺寸、显示属性或根容器 `onAreaChange` 更新后，重新读取折痕并计算布局。方向请求的 Promise 完成不代表根容器已完成重新布局。
3. 折痕在根容器中呈横向带状、覆盖容器宽度，且上下都有可用高度时，才显示上下分区。

不要把“窗口已横屏”作为发起横屏请求的前提，否则竖屏半折时既不请求转向，也无法进入布局。页面不需要主动转向时，沿用已有窗口方向策略；“半折且横屏”不是全部自定义方案的统一定义。

方向枚举按 [窗口旋转策略](../references/window-rotation-policy.md) 选择。调用前用 `getPreferredOrientation()` 保存原策略；所有请求经同一个方向管理模块去重、串行执行，退出时使未执行的旧请求失效，再恢复保存的策略。不要统一恢复为 `PORTRAIT`、`LANDSCAPE` 或 `AUTO_ROTATION`，也不要把案例中的固定延迟当成系统要求。

## 折痕避让

### 折痕接口、单位和坐标转换

API 20+ 自定义参考通过主窗口的 `displayId` 找到 `display.Display`，调用 `getLiveCreaseRegion()` 取得当前显示状态下的折痕。旧接口 `display.getCurrentFoldCreaseRegion()` 的数据需按对应版本的坐标定义处理，不能直接替换实时接口。

`FoldCreaseRegion.creaseRects` 中的矩形单位为 px。当前参考按以下步骤换算到根容器：

1. 读取 `mainWindow.getWindowProperties()`，取得 `displayId` 和 `windowRect`。
2. 从折痕的屏幕坐标减去同一屏幕坐标系中的 `windowRect.left/top`。
3. 用当前窗口的 `UIContext.px2vp()` 换成 vp，再减去根容器 `Area.globalPosition` 中的窗口内位置。
4. 使用根容器实际宽高计算区域，不混用屏幕分辨率和页面尺寸。

```text
creaseTopVp = uiContext.px2vp(rect.top - windowRect.top) - rootTopInWindowVp
creaseHeightVp = uiContext.px2vp(rect.height)
displayHeightVp = creaseTopVp
actionTopVp = creaseTopVp + creaseHeightVp
actionHeightVp = rootHeightVp - actionTopVp
```

`Area.globalPosition` 是组件在窗口/页面中的位置，不是屏幕原点。参考要求根容器没有 `translate/scale/transform` 等绘制变换；有变换时需另外处理变换后的坐标。`display.convertGlobalToRelativeCoordinate()` 用于屏幕之间的坐标换算，不能代替屏幕旋转或屏幕到窗口的转换。

### 判断折痕能否用于当前分区

参考代码仅处理全屏主窗口中的单条横向折痕，要求：

- 折痕属于窗口当前所在的 display，矩形各数值有限，宽高大于 0。
- 矩形转换到根容器后横向覆盖容器，且 `0 < creaseTopVp`、`actionTopVp < rootHeightVp`。
- 多折痕、竖向折痕、坐标越界或读取失败时，保留普通布局，等待后续事件或由业务选择其他布局。

不要按窗口中线或固定 50% 代替折痕，不要把异常矩形强行钳成固定厚度。历史案例中的轴比阈值、几何评分、厚度占比是局部经验；优先修正接口来源、坐标转换和刷新时机。

### 分区内的内容与安全区

真实折痕边界决定区域位置；保护间距与安全区通过区域内的 `padding` 等约束处理。设计距离须明确从折痕中线还是边界起算，避免与系统分区或已有 padding 重复叠加。

- 展示内容按分区的宽高约束图片或视频，保持原有纵横比。素材本身的 SVG `viewBox` 若已裁切，改 `objectFit` 不能补回被裁部分。
- 操作区先保留主要按钮、进度条和底部安全区，再将次要信息放入 `.layoutWeight(1)` 的 `Scroll`。主要操作可用 `.flexShrink(0)` 防止被压缩，不能沿用整屏的绝对 y 坐标。
- 字号、图标和触控尺寸使用工程已有资源，保留主要操作与次要操作的视觉层级，不按整屏宽度统一等比缩放。
- 沉浸式页面需单独处理 `TYPE_NAVIGATION_INDICATOR`，不能用 `TYPE_SYSTEM.bottomRect` 代替底部导航条。安全区监听与取值规则见 [安全区域说明](avoid-area.md)。
- 下半屏底部弹层应限制卡片的高度并贴底，仅卡片内容滚动；不要让透明的全区 Scroll 覆盖遮罩，导致点击遮罩无法关闭。示例见 [分区内的内容约束](../references/cases/scenario-fold-form.md#分区内的内容约束)。

## 开合连续性

布局切换应尽量只改变同一业务组件的尺寸、位置和显示属性，播放器控制器、Scroller、输入、路由及业务状态继续由原页面或服务持有。

- **List**：通过 `onScrollIndex` 记录首个可见项，在布局切换前保存；列表完成新布局后用 `scrollToIndex` 恢复。保留 Scroller 对象并不能保证两套条件分支中的 List 共享滚动位置，见 [阅读焦点恢复](../references/cases/scenario-fold-form.md#场景1列表与瀑布流折叠开合阅读焦点恢复)。
- **播放器**：能保留控制器和媒体组件时不额外 seek；确需重建时保存播放进度和播放/暂停状态，在 `onPrepared` 等就绪回调后恢复，以请求序号阻止旧恢复任务覆盖新状态。定时器只能作为辅助。
- **路由、输入和弹层**：先判断组件是否被条件渲染销毁、状态是否只保存在该组件中；必要时提升到工程已有的页面或服务状态。不要默认添加当前 SDK 未支持的 `module.json5` 配置字段。
- **图片**：使用满足当前显示尺寸的资源，避免直接放大折叠态的小图。

`if/else` 可以用于无状态装饰内容。对于 List、Video、输入框等有状态内容，应优先保留同一节点；确需重建时提供明确的保存/恢复代码。只保留外层两个 Builder 容器不能自动保证内部业务状态连续。

## 内外屏与多折轴设备

使用折叠状态和显示模式区分形态，使用窗口/容器实际尺寸决定内容密度。紧凑布局阈值来自内容、字号、触控和安全区需求，优先复用工程断点，不把某次设备测量值推广为通用阈值。多折轴组合态和多折痕布局需单独处理。

## 完整案例与来源

- [场景3：系统组件选型与接入](../references/cases/scenario-fold-form.md#场景3视频播放悬停态分屏适配)
- [场景4：自定义分区接入](../references/cases/scenario-fold-form.md#场景4悬停态折痕区域避让)
- [局部问题正反例](../references/cases/bug-fix-fold-form.md)
- [官方悬停最佳实践](https://developer.huawei.com/consumer/cn/doc/best-practices/bpta-folded-hover)
- [FolderStack API](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-folderstack)
- [FoldSplitContainer API](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-foldsplitcontainer)
- [屏幕属性 API](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-display)
