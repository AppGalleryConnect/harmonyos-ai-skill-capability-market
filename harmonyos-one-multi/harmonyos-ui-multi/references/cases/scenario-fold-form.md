# 场景开发案例集

> 适用场景：`折叠形态与折痕` 域的折叠开合焦点、悬停分屏、折痕避让和转场。

## 目录

- [场景1：列表与瀑布流折叠开合阅读焦点恢复](#场景1列表与瀑布流折叠开合阅读焦点恢复)
- [场景2：阅读应用折叠布局切换过渡动效](#场景2阅读应用折叠布局切换过渡动效)
- [场景3：视频播放悬停态分屏适配](#场景3视频播放悬停态分屏适配)
- [场景4：悬停态折痕区域避让](#场景4悬停态折痕区域避让)

---

## 场景1：列表与瀑布流折叠开合阅读焦点恢复

**场景描述：**

新闻资讯类应用使用 List 或 WaterFlow 展示内容列表。用户在浏览到第 N 条新闻时折叠/展开设备，屏幕尺寸变化导致布局重新计算——例如 List 在展开态可能显示更多列数，WaterFlow 的列数从 2 列变为 3 列。如果不做处理，列表会跳回顶部或偏移到其他位置，用户正在阅读的内容从视野中消失，需要重新滑动找回。

问题的根因：折叠屏开合时窗口尺寸变化，List / WaterFlow / Scroll 等可滑动组件内部的布局参数（列数、项高、间距等）随之改变，系统默认使用折叠前的滑动偏移量来维持位置，但偏移量相同的像素值在新的布局参数下对应的不再是同一批内容，因此阅读焦点发生偏移。

**多设备体验标准：**

应用在设备折叠/展开后不应出现操作步骤增加，操作更复杂等体验下降的情况。例如：如页面切换到其他页面、页面滚动位置发生偏移、输入内容丢失、图片模糊、播放进度变化。

> 来源：[折叠屏应用开发 - UX体验建议 - 开合连续性](https://developer.huawei.com/consumer/cn/doc/best-practices/bpta-foldable-guide)


**解决方案：**

对于 List 组件，通过 `onScrollIndex()` 记录当前可见项索引，折叠状态变化后使用 `scrollToIndex()` 恢复到该索引位置。对于 WaterFlow 组件，当列数未改变时系统自动保持偏移量；当列数改变时，将布局模式切换为 `SLIDING_WINDOW`，系统会根据最小索引值自动调整焦点位置。

> 来源：示例代码 [SmallWindowScene](https://gitcode.com/harmonyos_samples/SmallWindowScene)、[折叠屏应用开发 - 可滑动组件的阅读焦点不偏移](https://developer.huawei.com/consumer/cn/doc/best-practices/bpta-foldable-guide#section186893019118)

### 步骤 1：List 组件——记录索引，在新布局完成后恢复

优先保留同一个 List 节点和 Scroller，仅调整列数、尺寸等属性。确需恢复阅读位置时，用 `onScrollIndex` 记录首个可见项；切换前保存，完成新布局后再 `scrollToIndex`。不要在 `foldStatusChange` 中立即恢复，此时列表可能仍使用旧尺寸。

下面的 API 12+ 示例由父页面传入 `columns` 和 `hovering`。它们变化时保存阅读位置，通过 `UIContext.postFrameCallback()` 的帧后空闲回调恢复；请求序号防止旧回调覆盖后一次切换，离场后停止恢复。业务数据保持原有稳定顺序；若会插入/删除，应按条目 ID 查找新的索引。

```typescript
import { FrameCallback } from '@kit.ArkUI';

class ReadingRestoreFrame extends FrameCallback {
  private restore: () => void;

  constructor(restore: () => void) {
    super();
    this.restore = restore;
  }

  onIdle(_timeLeftInNano: number): void {
    this.restore();
  }
}

@Component
export struct ReadingListExample {
  @Prop items: string[] = [];
  @Prop @Watch('onLayoutChanged') columns: number = 1;
  @Prop @Watch('onLayoutChanged') hovering: boolean = false;
  private listScroller: Scroller = new Scroller();
  private firstVisibleIndex: number = 0;
  private pendingIndex: number = -1;
  private restoreRevision: number = 0;
  private active: boolean = false;

  aboutToAppear(): void { this.active = true; }
  aboutToDisappear(): void {
    this.active = false;
    this.restoreRevision += 1;
  }

  private onLayoutChanged(): void {
    if (!this.active) { return; }
    if (this.pendingIndex < 0) { this.pendingIndex = this.firstVisibleIndex; }
    const revision: number = ++this.restoreRevision;
    this.getUIContext().postFrameCallback(new ReadingRestoreFrame(() => {
      if (!this.active || revision !== this.restoreRevision) { return; }
      if (this.items.length === 0) { this.pendingIndex = -1; return; }
      const index: number = Math.min(this.pendingIndex, this.items.length - 1);
      this.listScroller.scrollToIndex(index, false, ScrollAlign.START);
      this.firstVisibleIndex = index;
      this.pendingIndex = -1;
    }));
  }

  build() {
    List({ scroller: this.listScroller }) {
      ForEach(this.items, (item: string) => {
        ListItem() { Text(item).width('100%') }
      }, (item: string) => item)
    }
    .lanes(this.columns)
    .width('100%').height('100%')
    .onScrollIndex((start: number) => {
      if (this.pendingIndex < 0) { this.firstVisibleIndex = start; }
    })
  }
}
```

此示例保持 ReadingListExample 实例存在。若整个组件会被条件分支销毁，应将阅读索引与待恢复状态提升到不被销毁的父页面/服务，新 List 创建后再恢复。

这是根据官方阅读焦点示例整理的保存/恢复写法；`hovering` 用于通知组件发生形态切换，不是用窗口宽度猜测悬停。工程已有布局完成通知或恢复调度时，接入现有方法，不再并存第二套恢复任务。只在两套 List 之间复用同一个 Scroller，不能替代上述处理。

> 参考：[SmallWindowScene / Index.ets](https://gitcode.com/harmonyos_samples/SmallWindowScene/blob/master/entry/src/main/ets/pages/Index.ets)。

### 步骤 2：WaterFlow 组件——SLIDING_WINDOW 模式自动保持焦点

WaterFlow 在列数不变时系统默认保持偏移量。但列数变化时（如折叠态 2 列 → 展开态 3 列），需将布局模式改为 `SLIDING_WINDOW`，系统将根据可展示区域的最小索引值自动调整：

```typescript
WaterFlow({ layoutMode: WaterFlowLayoutMode.SLIDING_WINDOW }) {
  LazyForEach(this.dataSource, (item: number) => {
    FlowItem() {
      Column() {
        Text('Num' + item).fontSize(12).height('16')
      }
    }
    .width('100%')
    .height(this.itemHeightArray[item % 100])
    .backgroundColor(this.colors[item % 5])
  }, (item: string) => item)
}
.columnsTemplate(this.waterFlowColumnsTemplate)
```

关键点：`SLIDING_WINDOW` 模式下，当列数因断点变化而改变时，系统自动以最小索引值为锚点重新排列，保证焦点不偏移。`columnsTemplate` 根据断点动态切换列数。

> 来源：[WaterFlowView.ets](https://gitcode.com/harmonyos_samples/SmallWindowScene/blob/master/entry/src/main/ets/views/WaterFlowView.ets)

### 步骤 3：布局驱动——断点而非折叠状态

上述 List 和 WaterFlow 的布局切换应通过 `windowSizeChange` 监听断点变化来驱动，而非直接使用 `foldStatusChange` 驱动布局。`foldStatusChange` 可通知保存阅读位置，恢复应在列表新布局完成后执行；布局列数由断点系统统一管理。悬停分区另按场景3、4处理：

```typescript
// EntryAbility 中注册窗口尺寸监听
private onWindowSizeChange: (windowSize: window.Size) => void = (windowSize: window.Size) => {
  AppStorage.setOrCreate('currentWidthBreakpoint', this.uiContext!.getWindowWidthBreakpoint());
  AppStorage.setOrCreate('currentHeightBreakpoint', this.uiContext!.getWindowHeightBreakpoint());
};

// 页面中根据断点切换列数
@StorageProp('currentWidthBreakpoint') currentBreakpoint: string = 'sm';

// WaterFlow 列数：sm=2列，md及以上=3列
get waterFlowColumnsTemplate() {
  return this.currentBreakpoint === 'sm' ? '1fr 1fr' : '1fr 1fr 1fr';
}
```

关键点：列数随实际窗口/容器宽度变化，阅读位置在切换前保存、新布局后恢复。分屏和悬浮窗也会改变列数，不能只监听折叠事件。

> 来源：[EntryAbility.ets](https://gitcode.com/harmonyos_samples/SmallWindowScene/blob/master/entry/src/main/ets/entryability/EntryAbility.ets)、[折叠屏应用开发 - 适配应用界面开合连续](https://developer.huawei.com/consumer/cn/doc/best-practices/bpta-foldable-guide#section186893019118)

---

## 场景2：阅读应用折叠布局切换过渡动效

**场景描述：**
- 阅读类应用在折叠屏上运行，折叠态为单列布局，展开态切换为双列布局
- 直接切换布局会导致内容突然跳变，用户体验生硬
- 需要在折叠/展开时通过过渡动效实现平滑的布局切换

**多设备体验标准：**

设备在折叠/展开时，变化过程有连续动效，而不是硬切换。

**解决方案：** 使用 **animateTo({ duration, curve }) 包裹 layoutMode 状态变更驱动几何属性平滑过渡** + **TransitionEffect.OPACITY + scale 为折展时插入/移除的组件添加出现/消失转场效果**

### 步骤 1：用 animateTo 包裹折展触发的布局切换

折叠/展开导致布局模式变化时，通过 `animateTo` 包裹状态变更，使几何属性（宽度、列数）产生平滑过渡，而非硬切：

```ts
private switchLayout(nextMode: string) {
  this.getUIContext().animateTo({
    duration: 350,
    curve: Curve.EaseInOut,
  }, () => {
    this.layoutMode = nextMode;
  });
}
```

关键点：需要对尺寸和位置变化添加过渡时，可在 `animateTo` 中更新可动画属性；列数等离散布局变化是否需要额外转场，按实际组件选择，不要求所有折展切换都套用同一动效。

### 步骤 2：TransitionEffect 为组件添加折展转场效果

布局切换时部分组件因列数变化而插入或移除，通过 `TransitionEffect` 为这些组件添加出现/消失的过渡效果：

```ts
ArticleCard({ item })
  .transition(
    TransitionEffect.OPACITY
      .animation({ duration: 300, curve: Curve.Ease })
      .combine(TransitionEffect.scale({ x: 0.9, y: 0.9 })
        .animation({ duration: 300, curve: Curve.Ease }))
  )
```

关键点：`TransitionEffect.OPACITY` + `scale` 组合使卡片在折展布局切换时平滑出现/消失，而非突然弹出或消失。`animation` 参数内嵌在 `TransitionEffect` 中，状态变更即自动触发转场。

---

## 场景3：视频播放悬停态分屏适配

### 选型与官方代码来源

视频画面、专辑或通话画面适合移到上半屏，播放、收藏、进度等操作放在下半屏。适配需要同时处理系统分区与分区内的内容布局；业务数据、控制器和资源继续沿用原工程。

| 官方来源 | 适用内容 | 引用边界 |
|---|---|---|
| [FoldedHover](https://gitcode.com/HarmonyOS_Samples/FoldedHover)，参考版本 `2281d1da7edc28b81219f419d1a183984cca077a` | 三种实现路径；`Index.ets`、`WindowUtil.ets` 与悬停页面之间的完整依赖 | 历史示例的横屏/断点条件和页面重置逻辑不作为所有业务默认值；不能只摘状态判断 |
| [OpenHarmony MusicPlayer](https://gitcode.com/openharmony/applications_app_samples/tree/master/code/SystemFeature/Media/MusicPlayer) | 展示区/播控区拆分，`MusicPlayerPage.ets` 与 `WindowModel.ets` 配套 | API 12 历史案例，借鉴职责划分；方向枚举、条件节点写法按当前 SDK 重新选择 |
| [MultiDeviceLibrary](https://gitcode.com/HarmonyOS_Samples/MultiDeviceLibrary)，参考版本 `d09145845f35309ed02d6ea370af29a786952db7` | `HoverDataStore`、`OrientationController` 的职责分离，实时折痕和方向快照 | 库整体要求以其 README 为准；借鉴必要机制，不强制引入整个场景库，也不扩展本 Skill 的设备范围 |

新适配先按页面结构选择 FolderStack 或 FoldSplitContainer；已有自定义方案只修已确认的缺陷。组件条件及版本见 [折展域说明](../../domains/fold-form.md#悬停态)。下文分别给出接入代码，不将两种系统组件的条件混用。

### FolderStack：通用展示区与操作区

参考资产：[NativeHoverLayout.ets](../../assets/fold-form/NativeHoverLayout.ets)，Stage / API 12+。它封装 FolderStack 的两个直接子区域，用 `onHoverStatusChange` 的 `isHoverMode` 更新 Builder 参数；业务状态保存在调用页面。

```typescript
import { NativeHoverLayout } from './NativeHoverLayout';

@Entry
@Component
struct HoverPage {
  @State private playing: boolean = false;
  @State private progress: number = 0;

  @Builder
  displayContent(hovering: boolean) {
    Column() {
      Text(hovering ? '上半屏展示内容' : '普通展示内容')
    }.width('100%').height('100%')
  }

  @Builder
  actionContent(hovering: boolean) {
    Column() {
      Scroll() {
        Text(hovering ? '下半屏次要信息' : '普通操作区信息')
      }.layoutWeight(1).width('100%')
      Slider({ value: this.progress, min: 0, max: 100 })
        .onChange((value: number) => { this.progress = value; }).flexShrink(0)
      Button(this.playing ? '暂停' : '播放')
        .onClick(() => { this.playing = !this.playing; }).flexShrink(0)
    }.width('100%').height('100%')
  }

  build() {
    Stack() {
      NativeHoverLayout({
        displayBuilder: this.displayContent,
        actionBuilder: this.actionContent,
        autoRotateWhenLocked: true
      })
    }.width('100%').height('100%')
  }
}
```

这里的文字和进度百分比用于演示结构；接入业务时调用原有展示、播放和进度组件，不复制示例文字或建立另一份播放状态。两个 Builder 在普通态和悬停态都读取页面中同一份 `playing/progress`。

FolderStack 的接入条件：

- `upperItems` 匹配展示区域直接子节点的 `.id()`；其余直接子节点在悬停时进入下半屏。
- 容器和父布局撑满页面，不将 FolderStack 的父节点写成 `if/else`。需要改变内容时调整区域内属性；有状态组件不应分别放进两套条件分支。
- 使用原生 `isHoverMode`；不要再用 `pageWidth >= 某阈值` 或仅用 `HALF_FOLDED` 覆盖它。
- `autoRotateWhenLocked` 映射到 `.autoHalfFold()`：`true` 沿用系统组件默认行为，仅在系统自动旋转关闭时控制半折自动旋转；`false` 时需要由已有窗口方向管理逻辑提供所需方向。它不是悬停总开关，见 [方向策略](../window-rotation-policy.md)。

容器只负责分区。安全区、List 阅读位置、主要按钮尺寸和区域内弹层仍需按 [分区内的内容约束](#分区内的内容约束) 处理。

> 来源：[FolderStack API](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-container-folderstack)、[官方悬停最佳实践](https://developer.huawei.com/consumer/cn/doc/best-practices/bpta-folded-hover)。

### FoldSplitContainer：固定二分栏或三分栏

页面在普通态和悬停态都适合固定二分栏或三分栏时采用。下面是接口结构片段，`primaryArea/secondaryArea` 为工程 Builder；各布局选项应填入页面需要的方向、比例等配置，而不是把空配置视为完整业务方案：

```typescript
import { FoldSplitContainer } from '@kit.ArkUI';

FoldSplitContainer({
  primary: () => {
    this.primaryArea();
  },
  secondary: () => {
    this.secondaryArea();
  },
  expandedLayoutOptions: {},
  hoverModeLayoutOptions: {},
  foldedLayoutOptions: {}
})
```

`primaryArea`、`secondaryArea` 是工程的 Builder。需要侧栏时再提供 `extra`。当前 API 的悬停条件包含窗口宽度大于 600vp、横屏半折；该条件只属于此系统组件，不推广到其他方案。比例值是区域比值，不能按百分数理解。

> 来源：[FoldSplitContainer API](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ohos-arkui-advanced-foldsplitcontainer)。

## 场景4：悬停态折痕区域避让

### 自定义方案的文件与适用范围

只有系统组件无法满足需求，或工程已有自定义方案时使用。两个参考文件需要配套接入：

- [HoverStateUtil.ets](../../assets/fold-form/HoverStateUtil.ets)：监听 `foldStatusChange`、窗口/显示变化，执行方向请求，读取实时折痕并计算区域。
- [CreaseAvoidance.ets](../../assets/fold-form/CreaseAvoidance.ets)：由 `onAreaChange` 提供根容器宽高和窗口内位置，再按计算结果放置两个业务区域。

范围是 API 20+、全屏主窗口（`WindowStatusType.FULL_SCREEN`）、单条横向折痕的上下分区。多折痕、左右分区和旧 SDK 需另行适配。已有窗口或方向管理模块时，合并必要事件和计算方法，不重复注册另一套监听；也不再叠加 FolderStack 的系统分区。

### 先明确页面的方向策略

| 页面策略 | `enterOrientation` | 行为 |
|---|---|---|
| 沿用窗口/系统方向 | `undefined` | 不调用 setPreferredOrientation；折痕可用于当前根容器的上下分区时显示悬停布局 |
| 半折时主动请求某方向 | 页面明确选定的 `window.Orientation` | 检测到半折后先请求目标方向；窗口/根尺寸更新后重算分区；退出恢复调用前的方向策略 |

例如，需求明确是“临时转横屏，随后遵循传感器及旋转锁”时可选 `USER_ROTATION_LANDSCAPE`；竖向上下分区或其他旋转语义应选择相应策略。这是页面参数，不是按机型写死的默认规则。

```typescript
import { window } from '@kit.ArkUI';
import { CreaseAvoidance } from './CreaseAvoidance';
import { HoverLayoutState } from './HoverStateUtil';

@Entry
@Component
struct CustomHoverPage {
  @State private pageActive: boolean = true;

  onPageShow(): void { this.pageActive = true; }
  onPageHide(): void { this.pageActive = false; }

  @Builder
  displayContent(state: HoverLayoutState) {
    Column() { Text('展示内容') }.width('100%').height('100%')
  }

  @Builder
  actionContent(state: HoverLayoutState) {
    Column() {
      Scroll() { Text('可滚动的次要信息') }.layoutWeight(1)
      Button('主要操作')
    }.width('100%').height('100%')
  }

  build() {
    Stack() {
      CreaseAvoidance({
        sessionActive: this.pageActive,
        // 仅此独立示例选择临时横屏。接入时按页面策略传入，或省略以沿用原策略。
        enterOrientation: window.Orientation.USER_ROTATION_LANDSCAPE,
        displayBuilder: this.displayContent,
        actionBuilder: this.actionContent
      })
    }.width('100%').height('100%')
  }
}
```

`displayBottomGapVp` 是展示内容距折痕上边界的额外底部 padding，`actionTopGapVp` 是操作内容距折痕下边界的额外顶部 padding。数值来自工程设计资源，默认 0 仅表示容器不额外增加间距，不是推荐设计值。安全区、字体和触控尺寸由业务内容处理。

### 事件处理与生命周期

| 入口 | 处理 |
|---|---|
| 初始化 | 从组件实际绑定的主窗口取得 UIContext、窗口状态、原方向策略，初始化折叠状态。不能直接将 `getLastWindow()` 返回的子窗口当成主窗口 |
| `foldStatusChange` | 使用回调参数更新 FoldStatus；半折且窗口条件满足时，按 `enterOrientation` 请求方向；随后计算布局 |
| `windowSizeChange`、`windowStatusChange`、`display.on('change', callback)`、`foldDisplayModeChange` | 调用同一个 `refresh()`，读取当前窗口/折痕，重新计算分区 |
| 根容器 `onAreaChange` | 缓存宽高和 `globalPosition`，通过 `setViewport()` 传给监听器并刷新；根布局可能早于异步取窗口完成，因此先缓存再补传 |
| 页面离场或不再激活 | 使用注册时的回调引用逐项 `off()`，使旧方向请求失效，恢复进入前保存的方向策略 |

半折状态和窗口条件满足时，方向请求必须在分区计算之前发起。不要写成“已横屏才请求横屏”；也不要把 `setPreferredOrientation()` 的 Promise 完成当成根容器尺寸已更新。

参考代码的 `HoverPhase` 只描述本实现的三种状态：未半折/窗口不支持时为 `NORMAL`；半折但尺寸或折痕尚不可用时为 `WAITING_GEOMETRY`；折痕在根容器内横向覆盖，上下区域高度均大于 0 时为 `ACTIVE`。前两种状态沿用普通 Stack 布局。

NavDestination 或 Tabs 隐藏时可能不会销毁组件。通过页面实际的 `onShown/onHidden`、页签激活事件更新 `sessionActive`，不能只依赖 `aboutToDisappear`。异步取得窗口后需检查组件仍激活及请求序号是否匹配；重新接入前等待上次方向恢复，避免把临时方向误存成原策略。

### 几何计算

由 `getWindowProperties().displayId` 查找 `display.Display`，调用 `getLiveCreaseRegion()`。取 `creaseRects[0]`，按以下单位和坐标顺序转换：

```text
实时折痕（所在屏幕 px）
  → 减去窗口原点（px），以 UIContext.px2vp 换算
  → 减去根容器在窗口内的位置（vp）
  → 根容器局部折痕（vp）

展示区高度 = 局部折痕上边界
折痕区高度 = 真实折痕高度
操作区起点 = 局部折痕下边界
操作区高度 = 根容器高度 − 操作区起点
```

根位置使用未经过绘制变换的布局数据；若页面存在 `translate/scale/transform`，需明确转换后再复用。旧折痕接口不能在此转换中直接替换实时接口。`convertGlobalToRelativeCoordinate` 只处理屏幕间坐标，不替代窗口偏移或旋转转换。

要求 `region.displayId` 匹配当前显示区域，矩形数值有限、宽高大于 0，转换后横向覆盖根容器且上下区高度均大于 0。数据越界、多折痕或读取失败时保留普通布局。代码中的一个物理像素容差只用于量化精度，不是折痕厚度或设计间距。

### 分区内的内容约束

系统组件和自定义布局都需要处理以下内容，不应把“区域位置正确”视为整页适配完成：

1. **展示内容**：图片/视频受上半屏实际宽高约束，保持纵横比；确认素材的 SVG `viewBox` 或裁剪参数适合独立展示。`ImageFit.Contain` 不能恢复已被素材裁掉的部分。
2. **操作区**：用 Column 分配高度，主要按钮和进度条使用 `flexShrink(0)`，次要信息放入 `.layoutWeight(1)` 的 Scroll。沿用工程字号、图标和触控资源，保留主要操作的视觉层级，不能按整屏宽度统一放大或缩小。
3. **安全区**：复用工程已有避让管理。沉浸式页面单独读取 `TYPE_NAVIGATION_INDICATOR`；变化时按 `avoidAreaChange` 的 `type/area` 更新缓存，再用当前 UIContext 换算。不要只取 `TYPE_SYSTEM.bottomRect`，也不要复制另一套监听。详见 [安全区规则](../../domains/avoid-area.md)。
4. **连续性**：两个区域容器存在不代表内部 List/Video 节点没有重建。优先保持同一业务组件和控制器，切换布局属性；确需重建时，显式保存并恢复阅读项、进度及播放/暂停状态。参考 [场景1](#场景1列表与瀑布流折叠开合阅读焦点恢复) 和 [媒体恢复](bug-fix-fold-form.md#场景-7开合后连续性断档)。

**区域内底部弹层示例。** 下面是操作区内部的 Builder 片段：`actionRegionHeightVp` 由该区域的 `onAreaChange` 更新，`panelMaxHeightVp` 为工程已有的弹层高度配置，`panelContent()` 为原有内容 Builder，`closePanel()` 为原有关闭方法。

```typescript
@Builder
private actionRegionPanel() {
  Stack({ alignContent: Alignment.Bottom }) {
    Column()
      .width('100%').height('100%')
      .backgroundColor('#33000000') // 示例遮罩色，接入时使用工程资源
      .onClick(() => { this.closePanel(); })
    Scroll() {
      this.panelContent()
    }
    .width('100%')
    .height(Math.min(this.panelMaxHeightVp, this.actionRegionHeightVp))
    .scrollBar(BarState.Off)
    .backgroundColor(Color.White)
    .align(Alignment.Bottom)
  }.width('100%').height('100%')
}
```

这个 Stack 挂在下半屏操作区，弹层打开时才显示。只有卡片自身按限制高度占位、内部内容滚动；遮罩仍覆盖其余区域。不要把 Scroll 设为整个操作区的 `height('100%')` 后只限宽内部卡片，否则可能出现卡片悬空、透明滚动区域拦截遮罩点击。卡片底部内容继续计入导航条安全区；跟随触发元素的菜单则沿用原有锚定方式，不统一改成底部弹层。

> 参考：[MultiDeviceLibrary 的 HoverDataStore 与 OrientationController](https://gitcode.com/HarmonyOS_Samples/MultiDeviceLibrary)、[Display.getLiveCreaseRegion API 20+](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-display)、[区域变化事件](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-component-area-change-event)。
