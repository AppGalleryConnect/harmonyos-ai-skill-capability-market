# UI Design Kit 元服务开发经验

## 概述

UI Design Kit 是符合 HarmonyOS Design System 规范的 UI 界面开发套件，但在元服务中存在一些限制。本文档总结了在元服务中使用 UI Design Kit 的开发经验。

## 可用/不可用 API 清单

### 元服务不支持的 HDS 组件

| 组件名 | 状态 | 替代方案 |
|--------|------|----------|
| HdsNavigation | 不支持 | 使用标准 Navigation 组件 |
| HdsTabs | 不支持 | 使用标准 Tabs 组件 |
| HdsSideMenu | 不支持 | 使用标准 SideBarContainer 组件 |
| HdsEffectBuilder | 不支持 | 使用标准 blur() 和 shadow() 方法 |
| HdsActionBar | 不支持 | 使用标准组件组合实现 |
| 沉浸光感材质 | 不支持 | 使用 blur() 实现类似效果 |

### 元服务支持的标准组件

| 组件名 | 状态 | 说明 |
|--------|------|------|
| Navigation | 支持 | 完全支持标准导航组件 |
| Tabs | 支持 | 完全支持底部页签 |
| SideBarContainer | 支持 | 完全支持侧边栏容器 |
| SymbolGlyph | 支持 | 支持系统图标，但部分图标名称可能不存在 |
| blur() | 支持 | 使用模糊半径实现模糊效果 |
| shadow() | 支持 | 完全支持阴影效果 |
| Badge | 支持 | 完全支持徽标组件 |

### 已知限制

1. **PatternLock 组件**: 元服务暂不支持图案密码锁组件
2. **HDS 专属组件**: 所有 `@kit.UIDesignKit` 下的 HDS 组件在元服务中均不可用
3. **沉浸光感材质**: 需要 API 23+，元服务暂不支持
4. **Symbol 图标**: 部分系统图标名称在元服务中可能不存在

## 各场景的核心调用方式和参数说明

### Navigation 导航组件

```typescript
Navigation() {
  NavDestination() {
    // 页面内容
  }
  .title('页面标题')
  .titleMode(NavigationTitleMode.Full) // 标准/迷你/自由
}
```

**注意**: 元服务不支持 HdsNavigation，应使用标准 Navigation。

### Tabs 底部页签组件

```typescript
Tabs({
  barPosition: BarPosition.End,
  index: currentIndex
}) {
  TabContent() {
    // 内容
  }
  .tabBar(tabBuilder)
}
```

**注意**: 
- 元服务不支持 HdsTabs 和 HdsTabContent
- barOverlap 属性在元服务中可能不可用
- TabsFloatingStyle 需要检查兼容性

### SideBarContainer 侧边栏

```typescript
SideBarContainer(SideBarType.Embed) {
  // 侧边栏内容
  Column() {}
  // 主内容区域
  Column() {}
}
```

**注意**: 
- 元服务不支持 HdsSideMenu
- 部分属性如 SideBarMode 可能需要检查兼容性

### 模糊效果

```typescript
Column()
  .blur(40) // 模糊半径
  .backgroundColor('rgba(255,255,255,0.5)')
```

**注意**: 
- 使用数字作为模糊半径，而非 BlurStyle 枚举
- 背景色需要使用 rgba 格式实现透明效果

### 阴影效果

```typescript
Button()
  .shadow({
    radius: 8,
    color: '#000000',
    offsetX: 2,
    offsetY: 4
  })
```

**注意**: 
- shadow.color 需要使用字符串格式，而非数组格式

### SymbolGlyph 图标

```typescript
SymbolGlyph($r('sys.symbol.home'))
  .fontSize(24)
  .fontColor(['#333333'])
```

**注意**: 
- fontColor 必须使用数组格式 `['#颜色']`
- 部分系统图标名称可能不存在，需要先验证

## 编译过程中遇到的问题和解决方案

### 问题 1: HDS 组件不支持

**错误**: `'HdsNavigation' can't support atomicservice application.`

**原因**: HDS 组件专为普通应用设计，元服务暂不支持。

**解决方案**: 使用标准组件实现相同功能：
- HdsNavigation → Navigation
- HdsTabs → Tabs
- HdsSideMenu → SideBarContainer
- HdsEffectBuilder → blur() 和 shadow()

### 问题 2: 颜色类型错误

**错误**: `Argument of type 'string' is not assignable to parameter of type 'ResourceColor[]'.`

**原因**: SymbolGlyph 的 fontColor 属性必须使用数组格式。

**解决方案**: 
```typescript
// 错误写法
.fontColor('#333333')

// 正确写法
.fontColor(['#333333'])
```

### 问题 3: 模糊样式类型错误

**错误**: `Module '"@kit.ArkUI"' has no exported member 'BlurStyle'.`

**原因**: BlurStyle 在元服务中可能不可用或导入路径不同。

**解决方案**: 直接使用数字作为模糊半径：
```typescript
.blur(40) // 而非 .blur(BlurStyle.COMPONENT_ULTRA_THICK)
```

### 问题 4: Symbol 图标不存在

**错误**: `Unknown resource name 'photo_fill'.`

**原因**: 某些系统图标在元服务中不可用。

**解决方案**: 使用其他可用的图标名称，或使用通用图标：
- photo_fill → square / image
- ellipsis → circle / more

### 问题 5: 组件导出问题

**错误**: `'XXX()' does not meet UI component syntax.`

**原因**: struct 定义缺少 `export` 关键字。

**解决方案**: 在所有需要导出的组件前添加 `export`：
```typescript
@ComponentV2
export struct ComponentName {
  // ...
}
```

## 降级处理策略

### HDS 组件降级方案

当需要使用 HDS 组件功能时，采用以下降级策略：

1. **导航组件降级**
   - HdsNavigation → Navigation
   - 移除 HDS 特有属性（如 titleBarStyle）
   - 使用 blur() 实现动态模糊效果

2. **页签组件降级**
   - HdsTabs → Tabs
   - 移除悬浮样式（barOverlap）
   - 使用自定义 tabBar 替代 HdsTabContent

3. **视效降级**
   - HdsEffectBuilder → blur() + shadow()
   - 使用数值参数替代枚举类型
   - 实现简化的视觉效果

4. **操作栏降级**
   - HdsActionBar → Stack + Button 组合
   - 手动实现展开/收起动效
   - 使用 animation() 控制动画

### 兼容性检查

在开发过程中，建议采用以下兼容性检查策略：

1. **类型检查**: 使用 `as` 类型断言处理可能不存在的类型
2. **功能检测**: 运行时检查组件功能是否可用
3. **渐进增强**: 先实现基础功能，再逐步添加高级特性

## 开发建议

1. **使用标准组件**: 优先使用 ArkUI 标准组件，避免使用 HDS 专属组件
2. **颜色格式统一**: SymbolGlyph 的 fontColor 使用数组格式，Text 的 fontColor 使用字符串格式
3. **图标验证**: 使用 SymbolGlyph 前，先验证图标名称是否存在
4. **类型声明**: 对于可能不存在的 API，使用类型断言或可选链操作
5. **测试覆盖**: 在真机上测试，验证所有视觉效果的正确性

## 总结

UI Design Kit 在元服务中的支持有限制，主要通过以下方式实现类似效果：

1. 使用 ArkUI 标准组件替代 HDS 组件
2. 使用 blur() 和 shadow() 实现视效
3. 注意颜色和图标格式的特殊性
4. 做好降级处理，确保基础功能可用

在元服务开发中，应以组件可用性为首要考虑，避免过度依赖 HDS 专属功能。