# UIPickerComponent 开发经验

> API version 22+ | 元服务兼容 | 立体滚轮选择器

## 一、元服务 API 兼容性清单

### 可用 API（元服务 API 22+ 全部支持）

| API | 类型 | 说明 | 最低版本 |
|-----|------|------|----------|
| `UIPickerComponent({ selectedIndex? })` | 构造 | 创建立体滚轮选择器容器 | API 22 |
| `.canLoop(isLoop)` | 属性 | 设置是否循环滚动，默认 true | API 22 |
| `.enableHapticFeedback(enable)` | 属性 | 触控振动反馈开关，默认 true | API 22 |
| `.selectionIndicator(style)` | 属性 | 选中项指示器样式 (BACKGROUND/DIVIDER) | API 22 |
| `.onChange(callback)` | 事件 | 选中项变化回调 | API 22 |
| `.onScrollStop(callback)` | 事件 | 滑动停止回调 | API 22 |

### 不可用 / 受限能力

| 能力 | 限制说明 | 降级策略 |
|------|---------|---------|
| API 21 及以下版本 | 组件不存在 | 降级使用 TextPicker |
| 智能手表设备 | 不支持 | 使用 TextPicker 或自定义 Picker |
| 子组件非 Text/Image/Row/SymbolGlyph | 不允许 | 使用 Row 容器包裹受限组件类型 |
| 子组件高度自定义 | 固定 40vp | Row 内部子组件高度可设 |
| 子组件对齐方式 | 固定居中 | 通过 textAlign 等内部属性微调 |
| 不足 8 项时循环滚动 | canLoop 不生效 | 补充重复数据达到 8 项 |
| 宽度自适应 | 取子组件最大宽度，可能动态变化 | 显式设置每列 width |

## 二、构造参数与选项

### UIPickerComponentOptions

```
UIPickerComponent({ selectedIndex?: number })
```

- `selectedIndex`: 选中项索引，默认 0
- 取值范围 [0, 子组件数-1]，小数向下取整，越界使用默认值
- 统计子组件时，Row 容器及其内容计为 1 个

### 子组件类型

支持四种直接子组件：
- **Text** — 文本选项，默认 fontSize 20fp，高度固定 40vp
- **Image** — 图片选项，高度固定 40vp，建议图高 ≤ 40vp
- **Row** — 图文组合容器，高度固定 40vp，内部组件高度可调
- **SymbolGlyph** — 系统符号图标，高度固定 40vp

支持渲染控制：
- `if/else` 条件渲染
- `ForEach` 循环渲染

## 三、核心属性详解

### canLoop — 循环滚动

```typescript
.canLoop(isLoop: Optional<boolean>)
```

- 默认值 `true`
- 传入 `undefined` 时使用默认值
- **子组件不足 8 个时，即使设为 true 也不会循环滚动**

### enableHapticFeedback — 触控反馈

```typescript
.enableHapticFeedback(enable: Optional<boolean>)
```

- 默认值 `true`
- 需在 `module.json5` 中声明振动权限：
  ```json
  "requestPermissions": [{ "name": "ohos.permission.VIBRATE" }]
  ```
- 实际效果取决于系统硬件支持

### selectionIndicator — 选中项指示器

```typescript
.selectionIndicator(style: Optional<PickerIndicatorStyle>)
```

**PickerIndicatorStyle 对象结构：**

| 字段 | 类型 | 说明 | 生效条件 |
|------|------|------|----------|
| `type` | `PickerIndicatorType` | BACKGROUND(0) / DIVIDER(1) | 必选 |
| `strokeWidth` | `LengthMetrics` | 分割线宽，默认 2.0px | 仅 DIVIDER |
| `dividerColor` | `ResourceColor` | 分割线颜色 | 仅 DIVIDER |
| `startMargin` | `LengthMetrics` | 起始侧边距，默认 0 | 仅 DIVIDER |
| `endMargin` | `LengthMetrics` | 结束侧边距，默认 0 | 仅 DIVIDER |
| `backgroundColor` | `ResourceColor` | 背景色 | 仅 BACKGROUND |
| `borderRadius` | `LengthMetrics` | 圆角，默认 12vp | 仅 BACKGROUND |

关键约束：
- `strokeWidth` 范围 [0, 20vp]，越界使用默认值
- `startMargin + endMargin` 不得超过容器宽度
- 不支持百分比类型长度

**默认值：**
```
{
  type: PickerIndicatorType.BACKGROUND,
  borderRadius: LengthMetrics.vp(12),
  backgroundColor: 'sys.color.comp_background_tertiary'
}
```

## 四、事件回调

### OnUIPickerComponentCallback

```typescript
type OnUIPickerComponentCallback = (selectedIndex: number) => void
```

### onChange — 选中项变化

```typescript
.onChange(callback: Optional<OnUIPickerComponentCallback>)
```

- 选项过半进入选中区域时触发
- 选中区域：BACKGROUND 类型为背景区域，DIVIDER 类型为上下分割线中心线内区域

### onScrollStop — 滑动停止

```typescript
.onScrollStop(callback: Optional<OnUIPickerComponentCallback>)
```

- 某次滑动动画**完全结束**时触发
- 如果滑动动画未结束又触发新滑动，则旧滑动不会触发此回调
- 适合做最终确认操作（如保存选择结果）

### onChange vs onScrollStop 对比

| 行为 | onChange | onScrollStop |
|------|----------|-------------|
| 快速滑动经过多项 | 每项都触发 | 仅最终停止触发 |
| 新滑动打断旧滑动 | 正常触发 | 旧滑动不触发 |
| 适用场景 | 实时联动更新 | 最终确认/持久化 |

## 五、布局与样式约束

| 约束项 | 值 | 说明 |
|--------|-----|------|
| 子组件行高 | 固定 40vp | Text/Image/SymbolGlyph/Row 均不可改 |
| 最多可见项 | 7 个 | 立体滚轮效果会使非选中项旋转缩小 |
| 建议容器高度 | 200vp | 低于此值会从上下边缘裁剪 |
| 默认 fontSize | 20fp | 仅 Text 子组件，可自定义覆盖 |
| 子组件对齐 | 固定居中 | align 属性不生效 |
| Row 内部限制 | 仅 Text/Image/SymbolGlyph | 含其他容器可能导致异常 |

## 六、常见场景模式

### 场景 1：基础文本选择器

```typescript
UIPickerComponent({ selectedIndex: this.selectedIndex }) {
  ForEach(this.items, (item: string) => {
    Text(item)
  })
}
.onChange((idx: number) => { this.selectedIndex = idx })
.width('80%')
.height(200)
```

### 场景 2：多列级联

核心思路：多个 UIPickerComponent 并行排列，在 onChange 中更新关联列数据源并重置索引。

```typescript
Row() {
  UIPickerComponent({ selectedIndex: this.provinceIndex }) { /* 省 */ }
    .onChange((idx) => { this.provinceIndex = idx; this.flushCities() })
    .width('33%')
  UIPickerComponent({ selectedIndex: this.cityIndex }) { /* 市 */ }
    .onChange((idx) => { this.cityIndex = idx; this.flushCounties() })
    .width('33%')
  UIPickerComponent({ selectedIndex: this.countyIndex }) { /* 区 */ }
    .onChange((idx) => { this.countyIndex = idx })
    .width('33%')
}
.height(200)
```

注意：每列必须显式设置相同 width，否则滑动时容器宽度会动态变化。

### 场景 3：图文组合选项

```typescript
UIPickerComponent() {
  ForEach(this.symbolList, (item: Resource, index: number) => {
    Row({ space: 8 }) {
      SymbolGlyph(item).height(20)
      Text(this.textList[index])
    }
  })
}
```

注意：Row 固定 40vp，内部 SymbolGlyph 高度建议设为 20vp 以保证显示效果。

### 场景 4：指示器样式配置

BACKGROUND 模式（默认）：
```typescript
.selectionIndicator({
  type: PickerIndicatorType.BACKGROUND,
  backgroundColor: '#FFCDD2',
  borderRadius: LengthMetrics.vp(12)
})
```

DIVIDER 模式：
```typescript
.selectionIndicator({
  type: PickerIndicatorType.DIVIDER,
  strokeWidth: LengthMetrics.vp(4),
  dividerColor: '#FF6B00'
})
```

## 七、编译经验

### 编译结果

本次编写的 9 个 UIPickerComponent demo 文件全部通过编译，零错误。仅有预先存在的 deprecation 警告（与本次新增代码无关）。

### 注意事项

1. `LengthMetrics` 需从 `@kit.ArkUI` 导入：`import { LengthMetrics } from '@kit.ArkUI'`
2. `PickerIndicatorType` 和 `PickerIndicatorStyle` 为系统类型，无需额外导入
3. `BusinessError` 为标准错误类型，可用于 try-catch 错误捕获
4. UIPickerComponent 要求 API 22+，在低版本 SDK 工程中需要版本判断或使用条件编译

## 八、与 TextPicker 的对比

| 特性 | UIPickerComponent | TextPicker |
|------|-------------------|------------|
| 最低 API | 22 | 11 |
| 子组件类型 | Text/Image/Row/SymbolGlyph | 仅文本 (range 数据源) |
| 选项样式 | 立体滚轮 3D 旋转 | 平面滚动 |
| 图文混排 | 原生支持 | 不支持 |
| 多列级联 | 手动组合多个组件 | 支持 multi-range |
| 循环滚动 | canLoop (需 ≥ 8 项) | canLoop |
| 触摸反馈 | enableHapticFeedback | 不支持 |
| 选中指示器 | BACKGROUND/DIVIDER 双模式 | divider/gradientHeight |
| 手表支持 | 不支持 | 支持 |

迁移建议：如果仅需纯文本选择且目标版本低于 API 22，使用 TextPicker；如果需要图文混排或 3D 滚轮效果，在 API 22+ 使用 UIPickerComponent。
