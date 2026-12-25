# CustomDialog 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `@CustomDialog` | 装饰器 | 定义自定义弹窗内容组件 |
| `CustomDialogController` | 类 | 弹窗控制器，仅在 @Component struct 成员变量中定义有效 |
| `CustomDialogControllerOptions.builder` | 属性 | 弹窗内容构造器（@CustomDialog struct） |
| `.open()` | 方法 | 打开弹窗，可多次调用 |
| `.close()` | 方法 | 关闭弹窗 |
| `autoCancel` | 属性 | 点击遮罩是否关闭（默认 true） |
| `alignment` | 属性 | DialogAlignment 枚举对齐方式 |
| `offset` | 属性 | 弹窗偏移量 `{dx, dy}` |
| `cancel` | 回调 | 遮罩层/ESC/返回键关闭时回调 |
| `customStyle` | 属性 | 是否自定义容器样式（默认 false） |
| `gridCount` | 属性 | 栅格宽度 |
| `maskColor` | 属性 | 蒙层颜色（默认 0x33000000） |
| `maskRect` | 属性 | 蒙层区域 |
| `openAnimation` | 属性 | 弹出动画参数 `AnimateParam` |
| `closeAnimation` | 属性 | 关闭动画参数 `AnimateParam` |
| `showInSubWindow` | 属性 | 是否在子窗口显示（默认 false） |
| `backgroundColor` | 属性 | 弹窗背板颜色 |
| `cornerRadius` | 属性 | 弹窗圆角 |

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `isModal` | 属性 | 是否模态窗口（默认 true） |
| `onWillDismiss` | 回调 | 交互式关闭拦截，可获取 DismissReason |
| `borderWidth / borderColor / borderStyle` | 属性 | 弹窗边框 |
| `width / height` | 属性 | 弹窗宽高（最大 400vp / 0.9*窗口高） |
| `shadow` | 属性 | 弹窗阴影 |
| `backgroundBlurStyle` | 属性 | 背板模糊材质 |
| `keyboardAvoidMode` | 属性 | 键盘避让模式 |

### 受限 API

| API | 最低版本 | 说明 |
|-----|---------|------|
| `enableHoverMode / hoverModeArea` | API 14+ | 折叠屏悬停态 |
| `keyboardAvoidDistance` | API 15+ | 避让键盘间距 |
| `levelMode / levelUniqueId / immersiveMode` | API 15+ | 弹窗层级管理 |
| `levelOrder` | API 18+ | 弹窗显示顺序 |
| `backgroundBlurStyleOptions / backgroundEffect` | API 19+ | 背景模糊效果 |
| `onWillAppear/onDidAppear/...` | API 19+ | 生命周期回调 |
| `focusable` | API 19+ | 焦点控制 |
| `getState()` | API 20+ | 获取弹窗状态 |

## 核心调用方式

### 基本弹窗

```typescript
// 1. 定义弹窗内容
@CustomDialog
@Component
struct MyDialog {
  controller?: CustomDialogController
  build() {
    Column() {
      Text('弹窗内容')
      Button('关闭').onClick(() => { this.controller?.close() })
    }
  }
}

// 2. 创建控制器并弹出
dialogController: CustomDialogController | null = new CustomDialogController({
  builder: MyDialog(),
  autoCancel: true,
  alignment: DialogAlignment.Center,
  cornerRadius: 16
})

// 3. 弹出
this.dialogController?.open()
```

### 样式定制

```typescript
new CustomDialogController({
  builder: MyDialog(),
  customStyle: false,          // false: 系统容器样式; true: 完全自定义
  backgroundColor: Color.White,
  cornerRadius: 20,
  width: 300,
  borderWidth: 1,
  borderColor: '#007DFF',
  shadow: ({ radius: 20, color: '#66000000', offsetX: 0, offsetY: 4 }),
  maskColor: '#66000000',
  openAnimation: { duration: 500, curve: Curve.EaseOut },
  closeAnimation: { duration: 300, curve: Curve.EaseIn }
})
```

### 关闭拦截 (API 12+)

```typescript
new CustomDialogController({
  builder: MyDialog(),
  onWillDismiss: (action: DismissDialogAction) => {
    if (action.reason === DismissReason.PRESS_BACK) {
      action.dismiss()  // 允许关闭
    }
    // 不调用 dismiss() 则阻止关闭
  }
})
```

## 编译问题

### @Local 不能在 @CustomDialog 中使用

- **错误**: `The '@Local' decorator can only be used in a 'struct' decorated with '@ComponentV2'`
- **原因**: `@CustomDialog` 使用的是 `@Component` 体系，不是 `@ComponentV2`
- **解决**: `@CustomDialog` struct 内部使用 `@State` 而非 `@Local`

### @CustomDialog struct 需要 @Component 装饰器

- `@CustomDialog` 必须与 `@Component` 配合使用
- 导出的主 struct 使用 `@ComponentV2` + `@Local`
- 内部的弹窗 struct 使用 `@CustomDialog` + `@Component` + `@State`

### Controller 置空

- 在 `aboutToDisappear()` 中将 `dialogController` 置空，防止内存泄漏
