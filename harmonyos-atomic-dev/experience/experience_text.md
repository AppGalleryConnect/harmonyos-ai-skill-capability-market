# Text 组件开发经验

## 组件概述

Text 是 HarmonyOS 最基础的文本展示组件，支持丰富的字体样式、装饰线、对齐排版、溢出处理、文字阴影、自适应字号等能力。

## 元服务 API 兼容性

### API 11+ 可用（核心属性）

| API | 说明 | 类型 |
|-----|------|------|
| `Text(content?: string \| Resource)` | 组件接口 | 接口 |
| `fontColor(ResourceColor)` | 字体颜色 | 属性 |
| `fontSize(number \| string \| Resource)` | 字体大小 | 属性 |
| `fontStyle(FontStyle)` | Normal / Italic | 属性 |
| `fontWeight(number \| FontWeight \| ResourceStr)` | 字体粗细 | 属性 |
| `fontFamily(string \| Resource)` | 字体族 | 属性 |
| `letterSpacing(number \| ResourceStr)` | 字符间距 | 属性 |
| `lineHeight(number \| string \| Resource)` | 行高 | 属性 |
| `textAlign(TextAlign)` | 文本对齐 (Start/Center/End/Justify) | 属性 |
| `textCase(TextCase)` | 大小写 (Normal/LowerCase/UpperCase) | 属性 |
| `baselineOffset(number \| ResourceStr)` | 基线偏移 | 属性 |
| `textIndent(Length)` | 首行缩进 (API 10+) | 属性 |
| `decoration({ type, color, style })` | 装饰线 | 属性 |
| `textShadow(ShadowOptions \| Array)` | 文字阴影 | 属性 |
| `textOverflow({ overflow })` | 溢出处理 (None/Clip/Ellipsis/MARQUEE) | 属性 |
| `maxLines(number)` | 最大行数 | 属性 |
| `copyOption(CopyOptions)` | 复制支持 (None/LocalDevice/InApp) | 属性 |
| `selection(start, end)` | 选择区域 | 属性 |
| `minFontSize / maxFontSize` | 自适应字号范围 | 属性 |
| `heightAdaptivePolicy(TextHeightAdaptivePolicy)` | 高度自适应策略 | 属性 |
| `onCopy((value: string) => void)` | 复制事件回调 | 事件 |

### API 12+ 可用

| API | 说明 |
|-----|------|
| `ellipsisMode(EllipsisMode)` | 省略号位置 (HEAD/CENTER/TAIL) |
| `lineSpacing(LengthMetrics)` | 行间距 |
| `fontFeature(string)` | 字体特性（如等宽数字 "tnum"） |
| `enableDataDetector(boolean)` | 文本实体识别 |
| `dataDetectorConfig(TextDataDetectorConfig)` | 识别配置 |
| `textSelectable(TextSelectableMode)` | 文本选择模式 |

### API 18+ 可用

| API | 说明 |
|-----|------|
| `marqueeOptions(TextMarqueeOptions)` | 跑马灯效果 |
| `onMarqueeStateChange` | 跑马灯状态回调 |

### 元服务不可用的 API

| API | 原因 | 降级方案 |
|-----|------|---------|
| `CopyOptions.CrossDevice` | 原子服务不支持跨设备复制 | 使用 LocalDevice 或 InApp |

## 核心调用方式

### 1. 基础文本

```typescript
Text('Hello HarmonyOS')
  .fontSize(16)
  .fontColor('#333333')
```

### 2. 装饰线

```typescript
Text('下划线文本')
  .decoration({
    type: TextDecorationType.Underline,
    color: '#007DFF',
    style: TextDecorationStyle.SOLID  // SOLID/DOUBLE/DOTTED/DASHED/WAVY
  })
```

### 3. 文本溢出

```typescript
Text(longText)
  .maxLines(2)
  .textOverflow({ overflow: TextOverflow.Ellipsis })
```

### 4. 文字阴影

```typescript
Text('阴影文本')
  .textShadow([
    { radius: 10, color: Color.Red, offsetX: 10, offsetY: 0 },
    { radius: 10, color: Color.Black, offsetX: 20, offsetY: 0 }
  ])
```

### 5. 自适应字号

```typescript
Text(longText)
  .maxLines(3)
  .minFontSize(10)
  .maxFontSize(20)
  .heightAdaptivePolicy(TextHeightAdaptivePolicy.MAX_LINES_FIRST)
```

### 6. 复制事件

```typescript
Text('可复制文本')
  .copyOption(CopyOptions.LocalDevice)
  .onCopy((value: string) => {
    console.info(`复制内容: ${value}`)
  })
```

## 枚举值命名规则（易错点）

HarmonyOS 枚举值命名风格不统一，需要特别注意：

| 枚举类型 | 值命名风格 | 示例 |
|---------|-----------|------|
| `TextOverflow` | PascalCase | `.Ellipsis`, `.Clip`, `.MARQUEE` |
| `TextCase` | PascalCase | `.Normal`, `.LowerCase`, `.UpperCase` |
| `TextDecorationType` | PascalCase | `.Underline`, `.Overline`, `.LineThrough` |
| `TextDecorationStyle` | 全大写 | `.SOLID`, `.DOUBLE`, `.DOTTED`, `.DASHED`, `.WAVY` |
| `TextHeightAdaptivePolicy` | 全大写+下划线 | `.MAX_LINES_FIRST`, `.MIN_FONT_SIZE_FIRST`, `.LAYOUT_CONSTRAINT_FIRST` |
| `CopyOptions` | PascalCase/混合 | `.None`, `.LocalDevice`, `.InApp`, ~~`.CROSS_DEVICE`(不支持原子服务)~~ |
| `FontStyle` | PascalCase | `.Normal`, `.Italic` |
| `FontWeight` | PascalCase | `.Lighter`, `.Normal`, `.Bold`, `.Bolder` |

## 编译问题与解决方案

### 问题1：struct 名称与枚举类型冲突

将 struct 命名为 `TextOverflow` 与同名枚举 `TextOverflow` 冲突，导致 `TextOverflow.Ellipsis` 报错 `Property 'Ellipsis' does not exist`。

解决方案：将 struct 重命名为 `TextOverflowDemo`，避免与系统枚举冲突。

### 问题2：CopyOptions.CrossDevice 不支持原子服务

编译错误：`'CROSS_DEVICE' can't support atomicservice application.`

解决方案：元服务中只能使用 `CopyOptions.None`、`CopyOptions.LocalDevice`、`CopyOptions.InApp`。

### 问题3：模板字符串语法错误

模板字符串 `` `...` `` 误写为 `` `...') `` ，多余的 `)` 导致解析错误。

解决方案：仔细检查模板字符串的开闭符号。

## 降级策略

- **ellipsisMode (API 12+)** → 使用默认尾部省略效果
- **lineSpacing (API 12+)** → 使用 lineHeight 控制行高
- **fontFeature (API 12+)** → 不使用字体特性
- **marqueeOptions (API 18+)** → 使用独立 Marquee 组件替代
- **enableDataDetector (API 12+)** → 手动实现可点击链接
