# Gauge 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `Gauge({ value, min?, max? })` | 组件 | 数据量规图表，可含单个子组件 |
| `.value(number)` | 属性 | 量规数据值（默认 0） |
| `.startAngle(number)` | 属性 | 起始角度（默认 0，0点方向为0度） |
| `.endAngle(number)` | 属性 | 终止角度（默认 360） |
| `.colors(...)` | 属性 | 颜色：单色/渐变/分段（最多9段） |
| `.strokeWidth(Length)` | 属性 | 环形厚度（默认 4vp） |

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `.description(CustomBuilder)` | 属性 | 说明内容区 |
| `.trackShadow(GaugeShadowOptions)` | 属性 | 阴影效果（radius/offsetX/offsetY） |
| `.indicator(GaugeIndicatorOptions)` | 属性 | 指针样式（icon?: SVG, space?: 间距） |
| `.privacySensitive(boolean)` | 属性 | 隐私敏感模式 |
| `.contentModifier(ContentModifier)` | 属性 | 自定义内容区 |

### 颜色参数类型

| 类型 | 说明 |
|------|------|
| `ResourceColor` | 单色环 |
| `LinearGradient` | 渐变环 |
| `Array<[ResourceColor \| LinearGradient, number]>` | 分段渐变环（最多9段） |

### 子组件

- 支持单个子组件
- 支持 if/else 条件渲染
- 不支持 ForEach / LazyForEach

## 核心调用方式

### 多色量规图

```typescript
Gauge({ value: 50, min: 0, max: 100 }) {
  Column() {
    Text('50').fontSize(30)
  }
}
.startAngle(210)
.endAngle(150)
.colors([
  [new LinearGradient([{ color: '#deb6fb', offset: 0 }, { color: '#ac49f5', offset: 1 }]), 9],
  [new LinearGradient([{ color: '#bbb7fc', offset: 0 }, { color: '#564af7', offset: 1 }]), 8]
])
.strokeWidth(18)
.trackShadow({ radius: 7, offsetX: 7, offsetY: 7 })
```

### 单色量规图

```typescript
Gauge({ value: 75, min: 0, max: 100 })
  .startAngle(210)
  .endAngle(150)
  .colors('#cca5d61d')
  .strokeWidth(18)
```

### 渐变色量规图

```typescript
Gauge({ value: 60, min: 0, max: 100 })
  .startAngle(225)
  .endAngle(135)
  .colors(new LinearGradient([
    { color: '#e84026', offset: 0 },
    { color: '#f7ce00', offset: 0.6 },
    { color: '#64bb5c', offset: 1 }
  ]))
  .strokeWidth(18)
```

## 注意事项

- value 不在 min/max 范围内时使用 min 作为默认值
- max < min 时使用默认值 0 和 100
- startAngle 到 endAngle 只支持顺时针方向绘制
- strokeWidth 设置 <=0 时按默认值 4vp 显示
- 环形厚度最大值为圆环半径，超过按最大值处理
- strokeWidth 不支持百分比
