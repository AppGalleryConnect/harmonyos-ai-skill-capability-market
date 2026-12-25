# Popup (bindPopup) 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `.bindPopup(show, popup)` | 方法 | 绑定 Popup 气泡到组件 |
| **PopupOptions** | | 系统文本气泡 |
| `message` | 属性 | 气泡文本内容 |
| `primaryButton` | 属性 | 主按钮 `{value, action}` |
| `secondaryButton` | 属性 | 副按钮 `{value, action}` |
| `onStateChange` | 回调 | 气泡显示状态变化回调 |
| `showInSubWindow` | 属性 | 是否在子窗显示（默认 false） |
| `mask` | 属性 | 遮罩层（true/false/Color） |
| `placement` | 属性 | 弹出位置（Placement 枚举） |
| `offset` | 属性 | 位置偏移 `{x, y}` |
| `enableArrow` | 属性 | 是否显示箭头（默认 true） |
| `targetSpace` | 属性 | 与宿主间距（默认 8vp） |
| `arrowOffset` | 属性 | 箭头偏移 |
| `messageOptions` | 属性 | 文本样式（textColor, font） |
| **CustomPopupOptions** | | 自定义气泡 |
| `builder` | 属性 | 自定义内容构建器 |
| `popupColor` | 属性 | 气泡背景色 |

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `autoCancel` | 属性 | 页面操作时自动关闭（默认 true） |
| `width` | 属性 | 气泡宽度 |
| `radius` | 属性 | 圆角半径（默认 20vp） |
| `shadow` | 属性 | 阴影效果 |
| `backgroundBlurStyle` | 属性 | 模糊背景 |
| `transition` | 属性 | 自定义显示/退出动画 |
| `onWillDismiss` | 回调 | 交互式关闭拦截 |

## 核心调用方式

### 文本气泡

```typescript
Button('显示').bindPopup(this.showPopup, {
  message: '提示内容',
  placement: Placement.Bottom,
  onStateChange: (e) => {
    this.showPopup = e.isVisible
  }
})
```

### 带按钮气泡

```typescript
.bindPopup(this.showPopup, {
  message: '确认操作？',
  primaryButton: { value: '确认', action: () => { this.showPopup = false } },
  secondaryButton: { value: '取消', action: () => { this.showPopup = false } }
})
```

### 自定义气泡

```typescript
@Builder customPopup() {
  Column() {
    Text('自定义内容')
    Button('关闭').onClick(() => { this.showPopup = false })
  }
}

.bindPopup(this.showPopup, {
  builder: this.customPopup,
  placement: Placement.Top
})
```

## 编译问题

### ArkTS 不支持解构参数

- **错误**: `Destructuring variable declarations are not supported`
- **原因**: `onStateChange: (e: { isVisible: boolean }) => {}` 中使用了解构
- **解决**: 使用 `(e) => { e.isVisible }` 不写类型注解

## 注意事项

- `show` 参数控制显示/隐藏，双向绑定 `!!` 语法
- 气泡最大高度 = 窗口高度 - 安全区域 - 80vp
- 组件销毁时气泡自动消失
- 多个气泡同时弹出时，后弹出的层级更高
- PC/2in1 设备默认有双描边
