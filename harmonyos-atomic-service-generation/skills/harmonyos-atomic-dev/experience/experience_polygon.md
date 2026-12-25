# Polygon 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `Polygon(options?: { width?, height? })` | 组件 | 多边形绘制组件 |
| `.points(Array<[x, y]>)` | 属性 | 顶点坐标数组（相对坐标，vp） |
| `.fill(ResourceColor)` | 属性 | 填充颜色 |
| `.fillOpacity(0-1)` | 属性 | 填充透明度 |
| `.stroke(ResourceColor)` | 属性 | 边框颜色 |
| `.strokeWidth(Length)` | 属性 | 边框宽度（默认 1vp） |
| `.strokeOpacity(0-1)` | 属性 | 边框透明度 |
| `.strokeLineCap(LineCapStyle)` | 属性 | 端点样式（Butt/Round/Square） |
| `.strokeLineJoin(LineJoinStyle)` | 属性 | 拐角样式（Miter/Round/Bevel） |
| `.strokeMiterLimit(number)` | 属性 | 锐角极限值（默认 4） |
| `.strokeDashArray([...])` | 属性 | 虚线模式 |
| `.strokeDashOffset(number)` | 属性 | 虚线偏移 |
| `.antiAlias(boolean)` | 属性 | 抗锯齿（默认 true） |

## 核心调用方式

### 三角形

```typescript
Polygon()
  .width(100).height(100)
  .points([[50, 0], [0, 100], [100, 100]])
  .fill('#4CAF50')
  .stroke('#2E7D32').strokeWidth(2)
```

### 六边形

```typescript
Polygon()
  .width(120).height(120)
  .points([[60, 5], [110, 30], [110, 80], [60, 110], [10, 80], [10, 30]])
  .fill('#00BCD4')
  .stroke('#006064').strokeWidth(2)
```

### 仅边框（不填充）

```typescript
Polygon()
  .points([[50, 0], [100, 50], [50, 100], [0, 50]])
  .fill(Color.Transparent)
  .stroke('#E84026').strokeWidth(3)
  .strokeDashArray([10, 5])
```

## 注意事项

- **points 坐标是相对坐标**：相对于 Polygon 组件自身绘制区域
- **顶点数量不限**：3个点=三角形，4个=四边形，5+=多边形
- **fill(Color.Transparent)**：不填充时使用透明色
- **子组件**：无
- **通用属性**：支持
