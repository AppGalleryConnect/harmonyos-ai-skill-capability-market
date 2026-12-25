# Line 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 全部可用

| API | 类型 | 说明 |
|-----|------|------|
| `Line(options?: { width?, height? })` | 组件 | 直线绘制组件，支持通用属性 |
| `.startPoint([x, y])` | 属性 | 起点坐标（相对坐标，vp，默认 [0,0]） |
| `.endPoint([x, y])` | 属性 | 终点坐标（相对坐标，vp，默认 [0,0]） |
| `.stroke(ResourceColor)` | 属性 | 线条颜色（不设置则默认透明） |
| `.strokeWidth(Length)` | 属性 | 线条宽度（默认 1vp） |
| `.strokeOpacity(0-1)` | 属性 | 线条透明度（默认 1.0） |
| `.strokeLineCap(LineCapStyle)` | 属性 | 端点样式（Butt/Round/Square，默认 Butt） |
| `.strokeDashArray([...])` | 属性 | 虚线模式数组（默认 [] 实线） |
| `.strokeDashOffset(number)` | 属性 | 虚线偏移量（默认 0） |
| `.antiAlias(boolean)` | 属性 | 抗锯齿（默认 true） |
| `.fill(ResourceColor)` | 属性 | 填充颜色（**对 Line 无效**，非闭合区域） |
| `.fillOpacity(0-1)` | 属性 | 填充透明度（**对 Line 无效**） |
| `.strokeLineJoin(LineJoinStyle)` | 属性 | 拐角样式（**对 Line 无效**，无拐角） |
| `.strokeMiterLimit(number)` | 属性 | 锐角极限值（**对 Line 无效**） |

## 核心调用方式

### 基本直线

```typescript
Line()
  .width(200).height(150)
  .startPoint([0, 0])
  .endPoint([150, 150])
  .stroke(Color.Black)
  .strokeWidth(3)
```

### 虚线

```typescript
Line()
  .startPoint([0, 10]).endPoint([200, 10])
  .stroke(Color.Black).strokeWidth(3)
  .strokeDashArray([10, 5])         // 10vp线段 + 5vp间隔
  .strokeDashOffset(5)              // 偏移5vp
```

### 端点样式

```typescript
Line().strokeLineCap(LineCapStyle.Butt)    // 平头（默认）
Line().strokeLineCap(LineCapStyle.Round)   // 圆头
Line().strokeLineCap(LineCapStyle.Square)  // 方头
```

### 构造参数

```typescript
Line({ width: 200, height: 200 })   // number 类型
Line({ width: '200', height: '200' }) // string 类型
```

## 注意事项

- **坐标是相对坐标**：startPoint/endPoint 相对于 Line 组件自身绘制区域
- **线条可超出绘制区域**：坐标值超出组件宽高时，线条会画出组件区域
- **stroke 必须设置**：不设置 stroke 时默认透明度为 0，看不到线条
- **fill 无效**：Line 无法形成闭合区域，fill/fillOpacity 设置无效
- **strokeLineJoin 无效**：Line 无拐角，strokeLineJoin/strokeMiterLimit 设置无效
- **strokeDashArray 规则**：空数组=实线；奇数数组会重复一次变为偶数
- **子组件**：无
- **通用属性**：支持 width/height/backgroundColor/margin 等通用属性
