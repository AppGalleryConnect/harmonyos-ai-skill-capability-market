# SymbolGlyph 系统图标组件 — 元服务开发经验

## API 可用性清单

### 元服务 API 12+ 可用

| API | 说明 | 默认值 |
|-----|------|--------|
| `SymbolGlyph(value?: Resource)` | 系统图标组件，仅支持 sys.symbol 预置资源 | — |
| `.fontColor(Array<ResourceColor>)` | 颜色数组，不同渲染策略下生效规则不同 | 黑色 |
| `.fontSize(number \| string \| Resource)` | 图标大小 (fp)，控制实际显示大小 | — |
| `.fontWeight(FontWeight \| number \| string)` | 粗细，number 取值 [100,900] 间隔100 | Normal(400) |
| `.renderingStrategy(SymbolRenderingStrategy)` | SINGLE / MULTIPLE_COLOR / MULTIPLE_OPACITY | SINGLE |
| `.effectStrategy(SymbolEffectStrategy)` | NONE / SCALE / HIERARCHICAL (自动动效) | NONE |
| `.symbolEffect(SymbolEffect, isActive?)` | 可控动效 + 播放状态 | — |
| `.symbolEffect(SymbolEffect, triggerValue?)` | 可控动效 + 数值触发器 | — |

### 动效类型 (元服务 API 12+)

| 类名 | 说明 | 参数 |
|------|------|------|
| `ScaleSymbolEffect` | 缩放动效 | scope?, direction? |
| `HierarchicalSymbolEffect` | 层级变色动效 | fillStyle? |
| `BounceSymbolEffect` | 弹跳动效 | scope?, direction? |
| `ReplaceSymbolEffect` | 替换动效 | scope? |
| `AppearSymbolEffect` | 出现动效 | scope? |
| `DisappearSymbolEffect` | 消失动效 | scope? |
| `PulseSymbolEffect` | 脉冲动效 | 无 |

### 枚举值 (元服务 API 12+)

| 枚举 | 值 | 说明 |
|------|-----|------|
| EffectScope | LAYER(0) / WHOLE(1) | 分层/整体 |
| EffectDirection | DOWN(0) / UP(1) | 缩小复原/放大复原 |
| EffectFillStyle | CUMULATIVE(0) / ITERATIVE(1) | 累加/迭代 |

### 元服务 API 18+ 可用 (受限)

| API | 说明 | 降级方案 |
|-----|------|----------|
| `.minFontScale(scale)` | 最小字体缩放 [0, 1] | 直接用 fontSize 控制 |
| `.maxFontScale(scale)` | 最大字体缩放 [1, +∞) | 直接用 fontSize 控制 |

### 元服务 API 20+ 可用 (受限)

| API | 说明 | 降级方案 |
|-----|------|----------|
| `.shaderStyle(ShaderStyle)` | 渐变色 (Linear/Radial/Color) | 用 fontColor 设纯色 |
| `.symbolShadow(ShadowOptions)` | 阴影效果 | 通用 .shadow() 替代 |
| `ReplaceEffectType` | CROSS_FADE / SLASH_OVERLAY | 默认 SEQUENTIAL |

## 核心调用方式

### 1. 基础图标

```typescript
SymbolGlyph($r('sys.symbol.ohos_wifi'))
  .fontSize(48)
  .fontColor([Color.Black])
  .fontWeight(FontWeight.Normal)
```

资源名格式：`$r('sys.symbol.ohos_xxx')`，仅支持系统预置。

### 2. 渲染策略

```typescript
// 单色 — 多颜色只生效第一个
.renderingStrategy(SymbolRenderingStrategy.SINGLE)
.fontColor([Color.Black])

// 多色 — 最多3色，对应图标3层
.renderingStrategy(SymbolRenderingStrategy.MULTIPLE_COLOR)
.fontColor([Color.Black, Color.Green, Color.White])

// 分层 — 透明度按层自动分配 (100%/50%/20%)
.renderingStrategy(SymbolRenderingStrategy.MULTIPLE_OPACITY)
.fontColor([Color.Black])
```

### 3. 自动动效 (effectStrategy)

```typescript
.effectStrategy(SymbolEffectStrategy.SCALE)        // 整体缩放
.effectStrategy(SymbolEffectStrategy.HIERARCHICAL)  // 层级变色
```
启动即生效，无需触发，不可控制播放/暂停。

### 4. 可控动效 (symbolEffect)

```typescript
// isActive 模式：手动控制播放
.symbolEffect(new HierarchicalSymbolEffect(EffectFillStyle.ITERATIVE), this.isActive)

// triggerValue 模式：数值变化触发
.symbolEffect(new ReplaceSymbolEffect(EffectScope.WHOLE), this.triggerValue)
```

**限制：** effectStrategy 和 symbolEffect 不能混合使用，只能选一种。
