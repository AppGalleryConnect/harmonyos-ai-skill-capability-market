# bindContentCover 全模态转场 — 开发经验总结

## 能力概述

bindContentCover 是 HarmonyOS 全屏模态页面绑定 API，通过 `.bindContentCover()` 附加到组件上，实现全屏覆盖的模态页面，适用于查看大图、全屏查看文稿等场景。

## 元服务兼容性

| API | 元服务起始版本 | 说明 |
|-----|---------------|------|
| `.bindContentCover()` 基础 | API 11+ | 全屏模态页面绑定 |
| modalTransition: ModalTransition | API 11+ | DEFAULT/NONE/ALPHA 转场 |
| backgroundColor | API 11+ | 背景色 (继承自 BindOptions) |
| onAppear / onDisappear | API 11+ | 显示/消失回调 (继承自 BindOptions) |
| onWillAppear / onWillDisappear | API 12+ | 即将显示/消失回调 |
| transition: TransitionEffect | API 12+ | 自定义转场动画 |
| onWillDismiss: DismissContentCoverAction | API 12+ | 交互式关闭拦截 |
| enableSafeArea: boolean | API 20+ | 安全区适配，元服务不可用 |

## 核心用法

### 1. $$ 双向绑定（推荐）

```typescript
@Local isShow: boolean = false

Button('显示')
  .bindContentCover($$this.isShow, this.builder(), {
    modalTransition: ModalTransition.DEFAULT,
    onAppear: () => { /* 已显示 */ },
    onDisappear: () => { /* 已关闭 */ }
  })
```

### 2. ModalTransition 转场类型

| 枚举 | 值 | 说明 |
|------|-----|------|
| DEFAULT | 0 | 上下切换动画（默认） |
| NONE | 1 | 无转场动画 |
| ALPHA | 2 | 透明度渐变动画 |

### 3. TransitionEffect 自定义转场 (API 12+)

```typescript
.bindContentCover($$this.isShow, builder(), {
  modalTransition: ModalTransition.NONE,
  transition: TransitionEffect.SLIDE,
  onAppear: () => { /* ... */ }
})
```

- 与 modalTransition 同时设置时，**transition 优先**
- 支持 SLIDE、OPACITY、translate、rotate、scale 等
- 支持组合动画和不对称转场 (TransitionEffect.asymmetric)

### 4. onWillDismiss 交互式关闭 (API 12+)

```typescript
.bindContentCover($$this.isShow, builder(), {
  onWillDismiss: (dismissAction: DismissContentCoverAction) => {
    if (dismissAction.reason === DismissReason.PRESS_BACK) {
      // 可弹确认对话框后决定是否关闭
    }
    dismissAction.dismiss()
  }
})
```

- 注册后不会立刻关闭，需要手动调用 `dismissAction.dismiss()`
- `reason` 可获取关闭原因 (PRESS_BACK / TOUCH_OUTSIDE)
- 回调内不能再做 onWillDismiss 拦截

### 5. 嵌套全模态

- 后拉起的模态覆盖先前的模态
- 关闭上层后下层仍然显示
- 可在 builder 内的组件上再绑定 `.bindContentCover()`

## 关键限制

1. **不支持路由跳转** — 全模态内无法使用 Navigation.push 等路由操作
2. **不支持横竖屏切换** — 全模态显示期间无法切换屏幕方向
3. **builder 根节点需唯一** — builder 内的根组件必须只有一个
4. **不支持 attributeModifier** — 不能在 attributeModifier 中调用
5. **enableSafeArea 元服务不可用** — 需 API 20+

## 降级策略

| 不可用 API | 降级方案 |
|-----------|---------|
| enableSafeArea | 手动处理安全区内边距 |
| 路由跳转 | 使用 Navigation + NavDestination |
| 横竖屏切换 | 在全模态显示期间锁定屏幕方向 |

## 与 bindSheet 的关系

- 全模态与半模态存在弹窗式层级交互
- 后拉起的模态覆盖先前的模态
- bindContentCover 可在 bindSheet 内拉起，覆盖半模态
- 关闭全模态后半模态仍保持显示
