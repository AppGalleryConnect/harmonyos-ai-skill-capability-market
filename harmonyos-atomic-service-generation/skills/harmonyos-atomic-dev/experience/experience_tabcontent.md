# TabContent 标签页组件 — 元服务开发经验

## API 可用性清单

### 元服务 API 11+ 可用

| API | 说明 | 默认值 |
|-----|------|--------|
| `Tabs({ barPosition?, index? })` | 标签页容器，仅支持 tab-bar 和 tab-content 子组件 | — |
| `TabContent()` | 标签页内容区，必须在 Tabs 内使用 | — |
| `.tabBar(string \| SubTabBarStyle \| BottomTabBarStyle)` | 设置标签栏内容 | — |
| `SubTabBarStyle(content)` | 顶部标签栏样式 | — |
| `BottomTabBarStyle(icon, text)` | 底部标签栏样式 | — |
| `.barMode(BarMode)` | Fixed（均分） / Scrollable（可滚动） | Fixed |
| `.barPosition(BarPosition)` | Start（顶部/左侧） / End（底部/右侧） | Start |
| `.scrollable(boolean)` | 是否可滑动切换 | false |
| `.onChange((index) => void)` | 切换回调 | — |
| `.onAnimationStart / .onAnimationEnd` | 切换动画回调 | — |
| `IndicatorStyle` | 指示器样式 { color?, height?, marginTop?, borderRadius? } | — |
| `LabelStyle` | 文字样式 { overflow?, maxLines?, minFontSize?, maxFontSize?, heightAdaptivePolicy? } | — |
| `BoardStyle` | 背景板样式 { borderRadius? } | — |
| `SelectedMode` | NOT_SELECTED / SELECTED / INDICATOR | — |

### 元服务 API 12+ 可用 (受限)

| API | 说明 | 降级方案 |
|-----|------|----------|
| `onWillShow / onWillHide` | TabContent 生命周期事件 | 用 onChange 监听切换 |
| `TabBarIconStyle` | 图标颜色 { nonIdleColor?, idleColor? } | 使用默认图标颜色 |
| `TabBarSymbol` | SymbolGlyph 图标支持 | 使用 Resource 图标 |
| `ComponentContent` SubTabBarStyle | 自定义 TabBar 内容 | 用内置样式 |

### 元服务 API 18+ 可用

| API | 说明 |
|-----|------|
| `ComponentContent` tabBar | 完全自定义 TabBar |

### 元服务 API 22+ 可用

| API | 说明 |
|-----|------|
| `DrawableTabBarIndicator` | 图片指示器 |

## 核心调用方式

### 1. 基础标签页

```typescript
Tabs({ barPosition: BarPosition.Start }) {
  TabContent() { /* 内容 */ }.tabBar('首页')
  TabContent() { /* 内容 */ }.tabBar('发现')
}
.barMode(BarMode.Fixed)
.onChange((index: number) => { /* 切换回调 */ })
```

### 2. SubTabBarStyle 顶部样式

```typescript
.tabBar(new SubTabBarStyle('推荐')
  .indicator({ color: '#317AF7', height: 2 })
  .selectedMode(SelectedMode.INDICATOR)
  .labelStyle({ overflow: TextOverflow.Ellipsis })
)
```

### 3. BottomTabBarStyle 底部样式

```typescript
Tabs({ barPosition: BarPosition.End }) {
  TabContent() { /* 内容 */ }
    .tabBar(new BottomTabBarStyle($r('sys.symbol.ohos_wifi'), '首页'))
}
```

## 约束

1. TabContent 宽度不可自行设置，自动填满 Tabs 容器
2. TabContent 高度 = Tabs 高度 - TabBar 高度
3. TabContent 默认 clip=true，内容超出会被裁剪
4. 不支持直接在 TabContent 内滚动，需嵌套 List 组件
5. 修改 TabBar 属性会触发重新渲染，重置所有 tab 位置
6. 所有 TabContent 的 tabBar 应使用一致的参数类型
