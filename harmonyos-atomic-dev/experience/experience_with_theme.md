# WithTheme (with_theme) 开发经验

## 能力概述

WithTheme 是 HarmonyOS 提供的局部主题换肤组件 (API 12+)，可在应用内设置局部页面的自定义主题风格，支持深浅色模式切换和自定义配色。**元服务从 API 12 开始完全支持**。

## API 兼容性清单

### 可用 API (元服务 API 12+)

| API | 说明 | 元服务支持 |
|-----|------|-----------|
| `WithTheme(options: WithThemeOptions)` | 局部主题容器组件 | API 12+ |
| `WithThemeOptions.theme: CustomTheme` | 自定义主题配色 | API 12+ |
| `WithThemeOptions.colorMode: ThemeColorMode` | 深浅色模式 | API 12+ |
| `CustomTheme` (from `@kit.ArkUI`) | 自定义主题接口 | API 12+ |
| `CustomColors` (from `@kit.ArkUI`) | 自定义颜色接口 | API 12+ |
| `ThemeColorMode.SYSTEM` | 跟随系统模式 (默认) | API 12+ |
| `ThemeColorMode.LIGHT` | 强制浅色模式 | API 12+ |
| `ThemeColorMode.DARK` | 强制深色模式 | API 12+ |
| `ThemeControl.setDefaultTheme()` | 全局默认主题设置 | API 12+ |

### 不支持的能力

| 能力 | 说明 | 降级方案 |
|------|------|----------|
| 通用属性 | WithTheme 不支持 width/height/margin/padding 等 | 在子组件上设置样式 |
| 通用事件 | WithTheme 不支持 onClick/onTouch 等 | 在子组件上绑定事件 |
| 多子组件 | 只支持单个子组件 | 用 Column/Row 包裹多个子组件 |
| C-API / Node-API | 不支持非 ArkTS 层面设置 | 仅 ArkTS 可用 |
| UIAbility/窗口层面 | 不支持在 Ability 或窗口层设置 | 使用 WithTheme 局部设置或 ThemeControl |

## 核心调用方式

### 1. 局部深浅色模式

```typescript
WithTheme({ colorMode: ThemeColorMode.DARK }) {
  Column() {
    Text('深色模式区域')
    Button('按钮')
      .buttonStyle(ButtonStyleMode.NORMAL)
  }
  .width('100%')
  .backgroundColor($r('sys.color.background_primary'))
}
```

**注意**: WithTheme 上不能直接设置 `.width()` 等属性，需要在外层包裹容器或在子组件上设置。

### 2. 自定义主题配色

```typescript
import { CustomTheme, CustomColors } from '@kit.ArkUI'

class BlueColors implements CustomColors {
  fontPrimary: ResourceColor = '#FF007DFF'
  fontEmphasize: ResourceColor = '#FF0055CC'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FF007DFF'
  compBackgroundTertiary: ResourceColor = '#11007DFF'
  compEmphasizeSecondary: ResourceColor = '#33007DFF'
}

class PageCustomTheme implements CustomTheme {
  colors?: CustomColors
  constructor(colors: CustomColors) {
    this.colors = colors
  }
}

// 使用
WithTheme({ theme: new PageCustomTheme(new BlueColors()) }) {
  Column() {
    Button('蓝色主题按钮')
      .buttonStyle(ButtonStyleMode.NORMAL)
  }
}
```

CustomColors 属性均为可选，仅需修改需要变更的 token，其余继承系统默认色值。

### 3. 动态切换主题

```typescript
@Local customTheme: CustomTheme | undefined = undefined

// 切换时重新赋值
this.customTheme = new PageCustomTheme(new BlueColors())

WithTheme({ theme: this.customTheme }) {
  // 作用域内组件自动跟随切换
}
```

### 4. theme + colorMode 组合使用

```typescript
WithTheme({
  theme: this.customTheme,
  colorMode: this.isDarkMode ? ThemeColorMode.DARK : ThemeColorMode.LIGHT
}) {
  // 同时生效自定义配色 + 深浅色模式
}
```

## WithTheme 支持的系统组件 (21个)

Button, Text, TextInput, Search, Select, Menu, TimePicker, DatePicker, TextPicker, Checkbox, CheckboxGroup, Radio, Slider, Progress, QRCode, Toggle, TextClock, PatternLock, Divider, Badge, Swiper

## 编译过程中的问题和解决方案

### 问题1: WithTheme 不支持通用属性

**现象**: 在 WithTheme 组件上设置 `.width('90%')` 编译报错:
```
Property 'width' does not exist on type 'WithThemeAttribute'.
```

**解决方案**: 在 WithTheme 外层包裹 Column 容器，将 `.width()` 设置在外层容器上:
```typescript
// 错误写法
WithTheme({ ... }) { ... }.width('90%')

// 正确写法
Column() {
  WithTheme({ ... }) { ... }
}.width('90%')
```

## 降级处理策略

1. **需要通用属性时**: 外层包裹 Column/Row 容器，在容器上设置属性
2. **需要通用事件时**: 在子组件上绑定事件
3. **需要全局主题时**: 使用 `ThemeControl.setDefaultTheme()` (需在 windowStage.loadContent 回调中调用)
4. **深浅色模式需 dark.json**: 设置局部深浅色时需要在资源文件中添加 dark.json，否则模式切换不生效
