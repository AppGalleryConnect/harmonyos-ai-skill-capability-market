# LazyVGridLayout 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 19+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `LazyVGridLayout()` | 组件 | 懒加载网格布局容器，需要从 `@kit.ArkUI` 导入 |
| `.columnsTemplate(string)` | 属性 | 列模板（默认单列） |
| `.columnsGap(LengthMetrics)` | 属性 | 列间距（默认 0vp） |
| `.rowsGap(LengthMetrics)` | 属性 | 行间距（默认 0vp） |

### 父组件限制

仅限 WaterFlow 或 FlowItem 组件。也可用 NodeContainer 封装后使用。

## 核心调用方式

### 单列懒加载

```typescript
import { LengthMetrics } from '@kit.ArkUI'

WaterFlow() {
  LazyVGridLayout() {
    LazyForEach(dataSource, (item) => {
      Text(`项目 ${item}`).height(64)
    }, (item) => item.toString())
  }
  .columnsTemplate('1fr')
  .rowsGap(LengthMetrics.vp(10))
}
```

### 多列懒加载

```typescript
WaterFlow() {
  LazyVGridLayout() {
    LazyForEach(dataSource, (item) => {
      Text(`${item}`).height(80)
    }, (item) => item.toString())
  }
  .columnsTemplate('1fr 1fr')
  .rowsGap(LengthMetrics.vp(10))
  .columnsGap(LengthMetrics.vp(10))
}
```

### columnsTemplate 语法

| 值 | 说明 |
|----|------|
| `'1fr'` | 单列 |
| `'1fr 1fr'` | 双列等宽 |
| `'1fr 1fr 2fr'` | 三列不等分（1:1:2） |
| `'repeat(auto-fit, 100vp)'` | 最小列宽 100vp，自动计算列数 |
| `'repeat(auto-fill, 100)'` | 固定列宽 100vp |

## 编译问题

### WaterFlow 不支持 alignItems/justifyContent

- **错误**: `Property 'alignItems' does not exist on type 'WaterFlowAttribute'`
- **原因**: WaterFlow 组件不支持 alignItems 和 justifyContent 属性
- **解决**: 移除这些属性，WaterFlow 内容默认占满宽度

## 使用约束

- **API 19+ 高版本组件**：API 11-18 元服务环境不可用
- **替代方案**：使用 Grid + LazyForEach 实现类似效果
- **仅单列模式支持懒加载**：多列模式不支持懒加载
- **布局方向限制**：需为 FlexDirection.Column；ColumnReverse 会导致显示异常
- **高度自适应**：默认自适应内容，不建议设置高度
- **预加载**：懒加载生效时仅加载显示区域内子组件，帧间预加载上下各半屏内容
