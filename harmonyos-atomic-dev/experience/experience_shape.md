# Shape 绘制组件 — 元服务开发经验

## API 可用性清单

### 元服务 API 11+ 可用

| API | 说明 | 默认值 |
|-----|------|--------|
| `Shape(value?: PixelMap)` | 绘制容器，支持 PixelMap 绘制目标 | — |
| `.viewPort({ x?, y?, width?, height? })` | 形状视口，控制缩放/平移 | `{}` |
| `.fill(ResourceColor)` | 填充颜色 | — |
| `.fillOpacity(number\|string\|Resource)` | 填充透明度 [0.0, 1.0] | 1.0 |
| `.stroke(ResourceColor)` | 边框颜色 | 透明(无边框) |
| `.strokeWidth(Length)` | 边框宽度 | 1 |
| `.strokeOpacity(number\|string\|Resource)` | 边框透明度 [0.0, 1.0] | 1.0 |
| `.strokeDashArray(Array)` | 虚线模式 [段长, 间隙, ...] | [] |
| `.strokeDashOffset(Length)` | 虚线偏移量 | 0 |
| `.strokeLineCap(LineCapStyle)` | 端点样式 Butt/Round/Square | Butt |
| `.strokeLineJoin(LineJoinStyle)` | 拐角样式 Miter/Round/Bevel | Miter |
| `.strokeMiterLimit(Length)` | 斜接比极限 (lineJoin=Miter 时生效) | 4 |
| `.antiAlias(boolean)` | 抗锯齿开关 | true |
| `.mesh(value, column, row)` | 网格扭曲 (需传入 PixelMap) | — |

### 子组件 (元服务 API 11+)

Rect, Circle, Ellipse, Path, Polyline, Polygon, Image, Text, Column, Row, Shape

### 元服务 API 12+ 可用 (受限)

| API | 说明 | 降级方案 |
|-----|------|----------|
| `CircleShape` | clipShape/maskShape 圆形 | 用 Shape + Circle 子组件绘制 |
| `EllipseShape` | clipShape/maskShape 椭圆 | 用 Shape + Ellipse 子组件绘制 |
| `PathShape` | clipShape/maskShape 路径 | 用 Shape + Path 子组件绘制 |
| `RectShape` | clipShape/maskShape 矩形 | 用 Shape + Rect 子组件绘制 |
| `clipShape()` | 形状裁剪 | 用 Shape 容器包裹 |
| `maskShape()` | 形状遮罩 | 用 Stack + Shape 叠加实现 |

### 元服务 API 18+ 可用

| API | 说明 |
|-----|------|
| `ViewportRect` 规范化对象 | 仅类型定义变更，使用方式不变 |

### 元服务 API 20+ 可用

| API | 说明 |
|-----|------|
| `AttributeUpdater.updateConstructorParams` | 动态更新构造参数 |

## 核心调用方式

### 1. 基础绘制 (多子组件)

```typescript
Shape() {
  Rect().width(300).height(50)
  Ellipse().width(300).height(50).offset({ x: 0, y: 60 })
  Path().width(300).height(10).commands('M0 0 L900 0').offset({ x: 0, y: 120 })
}
.viewPort({ x: -2, y: -2, width: 304, height: 130 })
.fill('#317AF7')
.stroke(Color.Black)
.strokeWidth(4)
```

### 2. viewPort 缩放原理

- viewPort < 组件尺寸 → 图形放大
- viewPort > 组件尺寸 → 图形缩小
- viewPort x/y 为负值 → 视口偏移（边框完整显示的关键：偏移半个线宽）

```typescript
// 让 10px 线宽的边框完全显示
.viewPort({ x: -5, y: -5, width: 320, height: 70 })
```

### 3. 描边虚线

```typescript
.strokeDashArray([20])                    // 实线20vp + 间隙20vp
.strokeDashArray([20, 10])               // 实线20vp + 间隙10vp
.strokeDashArray([20, 10, 5])            // 奇数数组自动重复一次
.strokeDashOffset(10)                     // 向左偏移10vp
```

### 4. mesh 网格扭曲

mesh 只对 `Shape(PixelMap)` 生效，需要传入 PixelMap 对象。

```typescript
Shape(pixelMap) {
  Path().width(150).height(60).commands('M0 0 L400 0 L400 150 Z')
}
.mesh(meshArray, 2, 2)   // meshArray 长度 = (2+1)*(2+1)*2 = 18
```

建议使用 `drawing.drawPixelMapMesh` 替代。

## 编译过程

### 编译结果

- 首次编译 **BUILD SUCCESSFUL**，无报错
- 仅有其他模块 (toast) 的 deprecation 警告，与 Shape 无关

## 降级处理策略

1. **clipShape/maskShape (API 12+)**：使用 Shape 组件 + 对应子组件手动绘制形状，或使用 Stack 叠加实现遮罩效果
2. **ViewportRect API 18 规范化**：继续使用 `{ x?, y?, width?, height? }` 对象字面量，无需改动
3. **mesh 需要 PixelMap**：不传 PixelMap 时 mesh 不生效，可改用 drawing 模块的 `drawPixelMapMesh`
