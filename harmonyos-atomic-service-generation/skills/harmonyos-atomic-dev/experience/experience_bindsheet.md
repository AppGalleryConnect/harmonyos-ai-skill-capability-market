# bindSheet 半模态转场 — 开发经验总结

## 能力概述

bindSheet 是 HarmonyOS 半模态页面绑定 API，通过 `.bindSheet()` 附加到组件上，实现底部/居中/跟手等样式的半模态弹窗。

## 元服务兼容性

| API | 元服务起始版本 | 说明 |
|-----|---------------|------|
| `.bindSheet()` 基础 | API 11+ | 底部半模态、SheetSize.MEDIUM/LARGE |
| SheetSize.FIT_CONTENT | API 12+ | 自适应内容高度 |
| preferType: SheetType.CENTER | API 12+ | 居中弹窗样式 |
| preferType: SheetType.POPUP | API 12+ | 跟手弹窗（不下滑关闭） |
| detents 多挡位 | API 12+ | 多高度挡位切换 |
| title / showClose / dragBar | API 12+ | 标题配置、关闭按钮 |
| shouldDismiss 二次确认 | API 12+ | 关闭前拦截确认 |
| onHeightDidChange / onDetentsDidChange | API 12+ | 高度变化回调 |
| onWillDismiss / onWillSpringBackWhenDismiss | API 12+ | 交互式关闭控制 |
| maskColor | API 11+ | 蒙层颜色 |
| backgroundColor | API 11+ | 背景色 |
| borderWidth / borderColor / shadow | API 11+ | 边框、阴影 |
| enableOutsideInteractive | API 12+ | 下层可交互 |
| SheetType.SIDE | API 20+ | 侧边弹窗，元服务不可用 |
| SheetType.CONTENT_COVER | API 20+ | 全屏弹窗，元服务不可用 |
| showInSubWindow | API 19+ | 独立子窗口，元服务不可用 |
| enableFloatingDragBar | API 20+ | 浮动拖动条，元服务不可用 |
| modalTransition | API 20+ | 全屏转场，元服务不可用 |

## 核心用法

### 1. $$ 双向绑定（推荐）

```typescript
@Local isShow: boolean = false

Button('显示')
  .bindSheet($$this.isShow, this.sheetBuilder(), {
    height: SheetSize.MEDIUM,
    onAppear: () => { /* 已显示 */ },
    onDisappear: () => { /* 已关闭 */ }
  })
```

- 使用 `$$this.isShow` 双向绑定，下滑关闭时自动同步状态
- 宿主节点必须已挂载到组件树才能拉起

### 2. SheetSize 高度模式

| 枚举 | 说明 |
|------|------|
| MEDIUM | 窗口高度 60% |
| LARGE | 几乎全屏 |
| FIT_CONTENT | 自适应内容高度（API 12+） |

### 3. detents 多挡位

```typescript
.bindSheet($$this.isShow, builder(), {
  detents: [SheetSize.MEDIUM, SheetSize.LARGE, 200],
  dragBar: true,
  onHeightDidChange: (h: number) => { /* 高度变化 */ },
  onDetentsDidChange: (h: number) => { /* 挡位切换完成 */ }
})
```

- 第一个元素为初始高度
- 切换判断：速度 > 1000 或距离 > 50%
- 支持数值和 SheetSize 混合

### 4. shouldDismiss 二次确认

```typescript
.bindSheet($$this.isShow, builder(), {
  shouldDismiss: (sheetDismiss: SheetDismiss) => {
    // 可选：弹确认对话框，确认后调用
    sheetDismiss.dismiss()
  }
})
```

## 关键限制

1. **不支持路由跳转** — 半模态内无法使用 Navigation.push 等路由操作
2. **离场动效期间无法再次拉起** — 需等消失动画完成
3. **宿主节点需已上树** — 组件挂载后才可触发
4. **SIDE/CONTENT_COVER 元服务不可用** — 需 API 20+
5. **showInSubWindow 元服务不可用** — 需 API 19+

## 降级策略

| 不可用 API | 降级方案 |
|-----------|---------|
| SheetType.SIDE | 使用 BOTTOM 或 CENTER |
| SheetType.CONTENT_COVER | 使用 bindContentCover 实现全屏模态 |
| showInSubWindow | 使用默认应用窗口内显示 |
| 路由跳转 | 使用 Navigation + NavDestination 实现多页面 |
