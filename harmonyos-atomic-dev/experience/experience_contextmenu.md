# ContextMenu 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `.bindMenu(content, options?)` | 属性 | 点击弹出菜单，content 为 MenuElement[] 或 CustomBuilder |
| `.bindContextMenu(content, responseType, options?)` | 属性 | 长按/右键弹出菜单，content 为 CustomBuilder |
| `ContextMenu.close()` | 静态方法 | 关闭页面内所有 bindContextMenu 菜单（API 18 废弃） |
| `MenuElement` | 类型 | `{ value: string, icon?: ResourceStr, action: () => void }` |
| `ResponseType` | 枚举 | `LongPress` / `RightClick` |
| `ContextMenuOptions.offset` | 属性 | 菜单偏移量 `{x, y}` |
| `ContextMenuOptions.placement` | 属性 | Placement 枚举（Top/Bottom/Left/Right 等） |
| `ContextMenuOptions.enableArrow` | 属性 | 是否显示箭头（默认 false） |
| `ContextMenuOptions.arrowOffset` | 属性 | 箭头偏移量 |
| `ContextMenuOptions.onAppear` | 回调 | 菜单弹出后回调 |
| `ContextMenuOptions.onDisappear` | 回调 | 菜单消失后回调 |

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `.bindMenu(isShow, content, options?)` | 属性 | 状态控制菜单显隐 |
| `.bindContextMenu(isShown, content, options?)` | 属性 | 状态控制上下文菜单 |
| `ContextMenuController.close()` | 方法 | 通过 UIContext 获取控制器关闭菜单 |
| `MenuPreviewMode` | 枚举 | `NONE(0)` / `IMAGE(1)` |
| `ContextMenuOptions.preview` | 属性 | 预览样式 |
| `ContextMenuOptions.previewAnimationOptions` | 属性 | 预览动画 `{ scale, transition, hoverScale }` |
| `ContextMenuOptions.backgroundColor` | 属性 | 菜单背板颜色 |
| `ContextMenuOptions.backgroundBlurStyle` | 属性 | 菜单模糊材质 |
| `ContextMenuOptions.borderRadius` | 属性 | 菜单边框圆角 |
| `ContextMenuOptions.transition` | 属性 | 过渡动画 |
| `ContextMenuOptions.aboutToAppear` | 回调 | 显示动效前 |
| `ContextMenuOptions.aboutToDisappear` | 回调 | 退出动效前 |

### 受限 API（高版本）

| API | 最低版本 | 说明 |
|-----|---------|------|
| `hapticFeedbackMode` | API 18+ | 菜单弹出振动 |
| `backgroundBlurStyleOptions / backgroundEffect` | API 18+ | 背景模糊效果 |
| `enableHoverMode` | API 18+ | 悬停态响应 |
| `previewBorderRadius` | API 19+ | 预览图圆角 |
| `mask / modalMode` | API 20+ | 蒙层/模态 |
| `outlineWidth / outlineColor` | API 20+ | 外描边 |
| `anchorPosition` | API 20+ | 相对组件弹出位置 |
| `onWillAppear/onDidAppear/...` | API 20+ | 生命周期回调 |

## 核心调用方式

### 点击菜单（bindMenu）

```typescript
// 方式1：MenuElement 数组
.bindMenu([
  { value: '选项1', action: () => {} },
  { value: '选项2', action: () => {} }
])

// 方式2：CustomBuilder
.bindMenu(this.MyMenuBuilder)
```

### 长按/右键菜单（bindContextMenu）

```typescript
.bindContextMenu(this.MenuBuilder, ResponseType.LongPress, {
  enableArrow: true,
  placement: Placement.Bottom,
  offset: { x: 0, y: 10 }
})
```

### 状态控制弹出（API 12+）

```typescript
.bindMenu(this.isShow, this.MenuBuilder, {
  onDisappear: () => { this.isShow = false }
})
.bindContextMenu(this.isShown, this.MenuBuilder, {
  aboutToDisappear: () => { this.isShown = false }
})
```

### 代码关闭菜单

```typescript
// 推荐 (API 12+)
this.getUIContext().getContextMenuController().close()
// 已废弃 (API 18)
ContextMenu.close()
```

### bindContextMenu 限制

- 仅支持子窗显示，不支持 CustomBuilder 中弹多级菜单
- 菜单最大宽度受设备栅格限制
- 菜单文本不支持长按选中
