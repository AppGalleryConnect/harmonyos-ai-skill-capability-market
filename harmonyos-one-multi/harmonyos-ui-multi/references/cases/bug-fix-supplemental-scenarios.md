# 补充场景修复案例

> 适用场景：`size-28`～`size-34`、`orient-11` 以及 `startup-media.md` 中新增的启动页、启动视频和圆角屏问题。

本文件提供可直接改造的配置和 ArkTS 片段。接入业务前先复用工程已有的断点、窗口和播放器状态源；示例中的资源名、页面 ID 和尺寸不是产品设计值。

## 1. 启动页图片与底部文字：从简易配置迁移到增强配置

简易配置的 `startWindowIcon` 不随窗口缩放，适合应用图标，不适合整屏插画或需要保持底部文字安全区的图片：

```json5
// entry/src/main/module.json5
{
  "module": {
    "abilities": [
      {
        "name": "EntryAbility",
        "startWindowIcon": "$media:startIcon",
        "startWindowBackground": "$color:start_window_background",
        "startWindow": "$profile:start_window"
      }
    ]
  }
}
```

启用 `startWindow` 后，简易配置的 `startWindowIcon`/`startWindowBackground` 失效。增强配置示例：

```json
// entry/src/main/resources/base/profile/start_window.json
{
  "startWindowType": "REQUIRED_SHOW",
  "startWindowAppIcon": "$media:startIcon",
  "startWindowIllustration": "$media:start_illustration",
  "startWindowBrandingImage": "$media:start_brand",
  "startWindowBackgroundColor": "$color:start_window_background",
  "startWindowBackgroundImage": "$media:start_background",
  "startWindowBackgroundImageFit": "Contain",
  "startWindowColorModeType": "FOLLOW_SYSTEM"
}
```

选择规则：插画或图标放上部展示区；底部品牌图在窗口高度不足时可能被隐藏，不能把关键业务文字只放在那里；需要铺满背景时才选择 `Cover`，需要完整显示图片时选择 `Contain`。启动资源仍建议控制在不超过 256×256 的合理分辨率，避免启动解码开销。

## 2. 自绘启动视频两侧留白：Stack 双视频背景

这个方案只用于应用自绘欢迎页或启动视频页面。先获取视频真实宽高并计算 `sourceAspect`，不要直接套用示例比例。背景视频不承载控制栏和业务状态，前景视频才负责交互。**前景 `Video` 不能同时设 `width('100%').height('100%')` 再使用 `Contain`**：原生 surface 可能把自身的黑色留白绘制到全窗口，覆盖背景视频。

```ts
@Entry
@Component
struct StartupVideoPage {
  private readonly source: Resource = $rawfile('startup.mp4')
  private readonly backgroundController: VideoController = new VideoController()
  private readonly foregroundController: VideoController = new VideoController()

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Video({
        src: this.source,
        previewUri: this.source,
        controller: this.backgroundController
      })
        .width('100%')
        .height('100%')
        .objectFit(ImageFit.Cover)
        .autoPlay(true)
        .loop(true)
        .controls(false)
        .blur(24)
        .opacity(0.82)

      Video({
        src: this.source,
        previewUri: this.source,
        controller: this.foregroundController
      })
        // 当前示例假设 startup.mp4 是竖屏素材；接入时替换为真实 sourceAspect。
        .height('100%')
        .aspectRatio(9 / 16)
        .objectFit(ImageFit.Contain)
        .autoPlay(true)
        .loop(true)
        .controls(false)
    }
    .width('100%')
    .height('100%')
  }
}
```

两个视频需要同步生命周期；页面退出时停止并释放两个 controller。若使用 XComponent + AVPlayer，则每个 surface 都要有对应播放器实例，不要让背景层复用前景 surface。

## 3. 圆角屏：按 API 23+ 圆角几何增加安全边距

`getRoundedCorner()` 返回四角位置和 px 半径。转换为 vp 后只抬高贴近圆角的关键控件，背景和非关键装饰不需要全部缩进：

```ts
import display from '@ohos.display'

interface CornerPadding {
  top: number
  right: number
  bottom: number
  left: number
}

function getRoundedCornerPadding(uiContext: UIContext): CornerPadding {
  const result: CornerPadding = { top: 0, right: 0, bottom: 0, left: 0 }
  try {
    const corners = display.getDefaultDisplaySync().getRoundedCorner()
    for (const corner of corners) {
      const radiusVp = uiContext.px2vp(corner.radius)
      switch (corner.type) {
        case display.CornerType.TOP_LEFT:
        case display.CornerType.TOP_RIGHT:
          result.top = Math.max(result.top, radiusVp)
          break
        case display.CornerType.BOTTOM_LEFT:
        case display.CornerType.BOTTOM_RIGHT:
          result.bottom = Math.max(result.bottom, radiusVp)
          break
      }
    }
  } catch (_) {
    // API 不可用或 display 状态异常时使用工程已有安全区兜底。
  }
  return result
}
```

生产代码应在窗口/形态变化后重新计算，并把圆角 padding 与 `TYPE_SYSTEM`、`TYPE_CUTOUT`、`TYPE_NAVIGATION_INDICATOR` 分开管理；圆角半径不是状态栏高度，不能互相替代。

## 4. 窄窗口宽高约束：layoutWeight + constraintSize

`constraintSize` 只有在组件已经拥有父宽高基准时才有效；剩余空间用权重承接，避免同时写固定主轴尺寸：

```ts
Column() {
  Header()
    .height(56)

  Scroll() {
    FormContent()
  }
  .layoutWeight(1)
  .width('100%')
  .constraintSize({ minHeight: 120 })
}
.width('100%')
.height('100%')
```

不要在没有 `.width()`/`.height()` 基准的弹窗根组件上只写 `constraintSize({ maxWidth })`；不要同时给同一主轴写固定高度和 `layoutWeight(1)`，否则剩余空间分配结果不符合预期。

## 5. Tabs 断点双向切换

使用统一断点状态源，所有布局属性在两个方向完整赋值：

```ts
@ComponentV2
export struct ResponsiveTabs {
  @Local private bpState: BreakpointState = BreakpointSystem.state
  @Local private selectedIndex: number = 0

  private useSideTabs(): boolean {
    return this.bpState.isLg || this.bpState.isXl
  }

  build() {
    const side = this.useSideTabs()
    Tabs({ barPosition: side ? BarPosition.Start : BarPosition.End }) {
      // TabContent...
    }
    .vertical(side)
    .barWidth(side ? 96 : '100%')
    .barHeight(side ? '100%' : 56)
    .barMode(side ? BarMode.Scrollable : BarMode.Fixed)
    .barOverlap(false)
    .width('100%')
    .height('100%')
  }
}
```

断点系统只在 `loadContent` 加载的入口页注册；业务页不能重复注册或注销。LG→MD→LG 必须验证侧边栏、底部栏和正文布局均恢复。

## 6. Row/Flex 溢出：换行、收缩和权重三选一

先给容器主轴宽度，再根据业务是否允许换行选择策略：

```ts
Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
  ForEach(this.items, (item: Item) => {
    Row() {
      Text(item.title)
    }
    .layoutWeight(1)
    .constraintSize({ minWidth: 96 })
  })
}
.width('100%')
```

必须保持单行时，使用 `flexShrink`/`displayPriority`；允许信息换行时使用 `FlexWrap.Wrap`；需要等宽分配时使用 `layoutWeight`/`flexGrow`。不要同时用窗口宽度手算 `visibleCount` 和 `displayPriority`。

## 7. 方向判断：宽高断点 + windowSizeChange

窗口方向策略需要同时考虑宽度和高度，不以 `deviceType` 单独锁竖屏：

```ts
@State private widthBp: WidthBreakpoint = this.getUIContext().getWindowWidthBreakpoint()
@State private heightBp: HeightBreakpoint = this.getUIContext().getWindowHeightBreakpoint()
private mainWindow?: window.Window

private readonly onWindowSizeChange = (_size: window.Size): void => {
  this.widthBp = this.getUIContext().getWindowWidthBreakpoint()
  this.heightBp = this.getUIContext().getWindowHeightBreakpoint()
}

aboutToAppear(): void {
  this.mainWindow?.on('windowSizeChange', this.onWindowSizeChange)
}

aboutToDisappear(): void {
  this.mainWindow?.off('windowSizeChange', this.onWindowSizeChange)
}

private shouldAllowRotation(): boolean {
  return this.widthBp === WidthBreakpoint.WIDTH_MD
    || this.widthBp === WidthBreakpoint.WIDTH_LG
    || this.heightBp === HeightBreakpoint.HEIGHT_LG
}
```

真实工程中应沿用已有 `BreakpointSystem`，不要为单页再建一套监听。方向锁属于窗口级状态，进入页面保存原策略，离开页面恢复原策略。
