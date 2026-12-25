# Indicator (IndicatorComponent) 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 15+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `IndicatorComponent(controller?)` | 组件 | 导航点组件，需要从 `@kit.ArkUI` 导入 |
| `IndicatorComponentController` | 类 | 导航点控制器 |
| `.style(DotIndicator \| DigitIndicator)` | 属性 | 导航点样式（默认 DotIndicator） |
| `.count(number)` | 属性 | 导航点总数量（默认 2） |
| `.initialIndex(number)` | 属性 | 首次显示索引（默认 0，与 Swiper 绑定时无效） |
| `.loop(boolean)` | 属性 | 是否循环（默认 true，与 Swiper 绑定时无效） |
| `.vertical(boolean)` | 属性 | 是否纵向（默认 false，与 Swiper 绑定时无效） |
| `.onChange(callback)` | 事件 | 选中导航点变化回调 |

### IndicatorComponentController 方法

| 方法 | 说明 |
|------|------|
| `showNext()` | 跳转下一导航点 |
| `showPrevious()` | 跳转上一导航点 |
| `changeIndex(index, useAnimation?)` | 跳转指定导航点 |

## 核心调用方式

### 圆点导航 + Swiper 绑定

```typescript
private indicatorController: IndicatorComponentController = new IndicatorComponentController()

// Swiper 端绑定
Swiper(swiperController) { /* ... */ }
  .indicator(this.indicatorController)

// 导航点端绑定
IndicatorComponent(this.indicatorController)
  .style(new DotIndicator()
    .itemWidth(8).itemHeight(8)
    .selectedItemWidth(16).selectedItemHeight(8)
    .color(Color.Gray).selectedColor(Color.Blue))
  .count(5)
  .onChange((index) => { /* ... */ })
```

### 数字导航

```typescript
IndicatorComponent(this.indicatorController)
  .style(Indicator.digit()
    .fontColor(Color.Gray)
    .selectedFontColor(Color.Blue)
    .digitFont({ size: 16, weight: FontWeight.Bold })
    .selectedDigitFont({ size: 20, weight: FontWeight.Bold }))
  .count(5)
```

### 独立使用（不绑定 Swiper）

```typescript
IndicatorComponent()
  .style(new DotIndicator())
  .count(4)
  .initialIndex(0)
  .loop(true)
```

## 注意事项

- **API 15+ 高版本组件**：API 11-14 元服务环境不可用，需使用 Swiper 内置 indicator
- **多对多绑定限制**：多个导航点绑定同一 Swiper 只有最后一个成功，反之亦然
- **与 Swiper 绑定时**：count/initialIndex/loop/vertical 以 Swiper 为准
- **子组件**：无
