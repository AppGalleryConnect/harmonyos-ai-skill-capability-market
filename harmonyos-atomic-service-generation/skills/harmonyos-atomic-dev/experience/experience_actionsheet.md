# ActionSheet 开发经验

## API 兼容性清单

### 核心调用方式

| 调用方式 | 元服务可用性 | 说明 |
|---------|------------|------|
| `getUIContext().showActionSheet(options)` | API 11+ | **推荐方式**，明确 UI 上下文 |
| `ActionSheet.show(options)` | API 11+ (元服务) | **API 18 起已废弃**，仍可用但不推荐 |

### ActionSheetOptions 参数兼容性

| 参数 | 元服务最低版本 | 类型 | 说明 |
|------|--------------|------|------|
| `title` | API 11 | Resource | 必填，弹窗标题，超长省略 |
| `message` | API 11 | Resource | 必填，弹窗内容，超长触发滚动 |
| `sheets` | API 11 | SheetInfo[] | 必填，选项数组，每项含 title/icon/action |
| `autoCancel` | API 11 | boolean | 默认 true，点击遮罩是否关闭 |
| `confirm` | API 11 | ActionSheetButtonOptions | 确认按钮 (value/action/defaultFocus/enabled/style) |
| `cancel` | API 11 | VoidCallback | 遮罩关闭回调 |
| `alignment` | API 11 | DialogAlignment | 默认 Bottom |
| `offset` | API 11 | { dx, dy } | 弹窗偏移量 |
| `subtitle` | API 11 | ResourceStr | 副标题 (原始 API 10+) |
| `maskRect` | API 11 | Rectangle | 遮罩区域 (原始 API 10+) |
| `showInSubWindow` | API 12 | boolean | 子窗口显示，默认 false |
| `isModal` | API 12 | boolean | 模态窗口，默认 true |
| `backgroundColor` | API 12 | ResourceColor | 背景色，默认 Transparent |
| `backgroundBlurStyle` | API 12 | BlurStyle | 背景模糊，默认 COMPONENT_ULTRA_THICK |
| `onWillDismiss` | API 12 | DismissDialogAction | 关闭拦截回调 |
| `cornerRadius` | API 12 | Dimension | 圆角半径，默认 32vp |
| `borderWidth` | API 12 | Dimension | 边框宽度 |
| `borderColor` | API 12 | ResourceColor | 边框颜色，需配合 borderWidth |
| `borderStyle` | API 12 | BorderStyle | 边框样式，需配合 borderWidth |
| `width` | API 12 | Dimension | 弹窗宽度，默认最大 400vp |
| `height` | API 12 | Dimension | 弹窗高度，默认最大 0.9*(窗口高-安全区) |
| `shadow` | API 12 | ShadowOptions | 阴影效果 |
| `transition` | API 12 | TransitionEffect | 显示/退出过渡动画 |
| `enableHoverMode` | API 14 | boolean | 折叠屏悬停态，默认 false |
| `hoverModeArea` | API 14 | HoverModeAreaType | 悬停态区域，默认 BOTTOM_SCREEN |
| `levelMode` | API 15 | LevelMode | 显示层级，默认 OVERLAY |
| `immersiveMode` | API 15 | ImmersiveMode | 蒙层效果，需 levelMode=EMBEDDED |
| `levelOrder` | API 18 | LevelOrder | 显示顺序 |
| `backgroundBlurStyleOptions` | API 19 | BackgroundBlurStyleOptions | 背景模糊参数 |
| `backgroundEffect` | API 19 | BackgroundEffectOptions | 背景效果参数 |
| `onWillAppear` | API 19 | Callback | 显示动效前回调 |
| `onDidAppear` | API 19 | Callback | 弹出后回调 |
| `onWillDisappear` | API 19 | Callback | 退出动效前回调 |
| `onDidDisappear` | API 19 | Callback | 消失后回调 |

## 各场景核心调用方式

### 1. 基础弹窗

```typescript
this.getUIContext().showActionSheet({
  title: '标题',
  subtitle: '副标题',
  message: '内容',
  autoCancel: true,
  confirm: { value: '取消', action: () => {} },
  cancel: () => {},
  sheets: [
    { title: '选项1', action: () => {} },
    { title: '选项2', icon: $r('sys.symbol.share'), action: () => {} }
  ]
})
```

- `sheets` 中每个选项可通过 `icon` 设置图标（Resource 类型，支持系统符号和本地图片）
- `confirm` 按钮在弹窗获焦且未走焦时默认响应 Enter 键

### 2. 样式定制

```typescript
this.getUIContext().showActionSheet({
  title: '样式',
  width: 320,           // API 12+
  height: 400,          // API 12+
  cornerRadius: 24,     // API 12+
  borderWidth: 1,       // API 12+，需配合 borderColor/borderStyle
  borderStyle: BorderStyle.Solid,
  borderColor: '#DDDDDD',
  backgroundColor: Color.White,
  backgroundBlurStyle: BlurStyle.NONE,  // 关闭模糊
  shadow: { radius: 20, color: Color.Grey, offsetX: 0, offsetY: 8 }  // API 12+
})
```

- `backgroundColor` 会与 `backgroundBlurStyle` 叠加产生效果
- 如不需要模糊，设 `backgroundBlurStyle: BlurStyle.NONE`
- 设置了非 NONE 的 `backgroundBlurStyle` 时，不要同时设置 `backgroundColor`，否则颜色显示不符合预期

### 3. 位置与遮罩

```typescript
this.getUIContext().showActionSheet({
  alignment: DialogAlignment.Center,  // 支持 Bottom/Center/Top/TopStart/TopEnd/BottomStart/BottomEnd
  offset: { dx: 0, dy: -20 },
  maskRect: { x: 0, y: 0, width: '100%', height: '50%' },  // 遮罩区域
  isModal: false,    // API 12+，false 为非模态（无蒙层）
  showInSubWindow: true  // API 12+，在子窗口显示
})
```

- `maskRect` 在 `showInSubWindow: true` 时不生效
- `showInSubWindow: true` 的弹窗无法触发显示另一个 `showInSubWindow: true` 的弹窗

### 4. 关闭拦截

```typescript
this.getUIContext().showActionSheet({
  onWillDismiss: (dismissDialogAction: DismissDialogAction) => {
    if (dismissDialogAction.reason === DismissReason.PRESS_BACK) {
      dismissDialogAction.dismiss()  // 允许关闭
    }
    // 不调用 dismiss() 则阻止关闭
  }
})
```

- `onWillDismiss` 中不能再做 `onWillDismiss` 拦截
- `DismissReason` 支持 `PRESS_BACK` 和 `TOUCH_OUTSIDE`，暂不支持 `CLOSE_BUTTON`

### 5. 过渡动画

```typescript
this.getUIContext().showActionSheet({
  transition: TransitionEffect.asymmetric(
    TransitionEffect.OPACITY
      .animation({ duration: 300, curve: Curve.Sharp })
      .combine(TransitionEffect.scale({ x: 1.2, y: 1.2 }).animation({ duration: 300 })),
    TransitionEffect.OPACITY
      .animation({ duration: 200, curve: Curve.Smooth })
      .combine(TransitionEffect.scale({ x: 0.8, y: 0.8 }).animation({ duration: 200 }))
  )
})
```

- 不设置 `transition` 时使用默认动效
- 显示动效中按 back 键会打断并执行退出动效
- `TransitionEffect.NONE` 不存在，要用 `TransitionEffect.OPACITY.animation({ duration: 0 })` 实现无动画效果

## 编译问题与解决方案

### 问题 1: TransitionEffect.NONE 不存在

**错误**: `Property 'NONE' does not exist on type 'typeof TransitionEffect'`

**原因**: `TransitionEffect` 没有 `NONE` 静态属性。API 文档中提到"如果不设置则使用默认动效"，但不存在直接取消动画的枚举值。

**解决**: 使用 `TransitionEffect.OPACITY.animation({ duration: 0 })` 模拟无动画效果。

### 问题 2: ActionSheet.show() 废弃警告

**现象**: 使用 `ActionSheet.show()` 会触发废弃警告。

**解决**: 统一使用 `this.getUIContext().showActionSheet()` 替代，这也是官方推荐的方式，可避免 UI 上下文不明确的问题。

## 降级处理策略

由于本项目 target SDK 为 API 22，所有 ActionSheet API 均可在元服务中使用。如果需要兼容更低版本的设备，建议：

1. **核心功能** (API 11+): title, message, sheets, confirm, cancel, alignment, autoCancel — 所有元服务设备均可用
2. **样式增强** (API 12+): width, height, backgroundColor, cornerRadius, border, shadow, transition, onWillDismiss, isModal, showInSubWindow — 样式降级时仅保留核心功能
3. **高级特性** (API 14+/19+): hoverMode, 生命周期回调 — 功能降级时跳过这些特性

降级检测示例：
```typescript
// 检查 API 版本后决定是否使用高级参数
const options: ActionSheetOptions = {
  title: '标题',
  message: '内容',
  sheets: [...]
}
// API 12+ 才支持样式定制
if (deviceSdkVersion >= 12) {
  options.backgroundColor = Color.White
  options.cornerRadius = 20
}
```
