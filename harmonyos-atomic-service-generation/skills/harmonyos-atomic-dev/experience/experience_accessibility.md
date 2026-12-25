# Accessibility Kit (无障碍服务) 元服务开发经验

## 一、元服务支持的 API 清单

### 1.1 无障碍属性（全部支持）

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| `accessibilityGroup` | API 11+ | 设置是否启用无障碍分组 |
| `accessibilityText` | API 11+ | 设置无障碍文本，优先播报此内容 |
| `accessibilityDescription` | API 11+ | 设置组件的操作说明 |
| `accessibilityLevel` | API 11+ | 设置无障碍重要性（auto/yes/no/no-hide-descendants） |
| `accessibilityChecked` | API 13+ | 多选状态（已选中/未选中） |
| `accessibilitySelected` | API 13+ | 单选状态（当前选中） |
| `accessibilityRole` | API 18+ | 设置组件类型（使用枚举值 5 代表 BUTTON 等） |
| `accessibilityVirtualNode` | API 11+ | 为自绘制组件添加虚拟无障碍节点 |
| `accessibilityNextFocusId` | API 18+ | 指定下一个焦点组件 |
| `accessibilityDefaultFocus` | API 18+ | 设置页面初始焦点 |
| `accessibilityScrollTriggerable` | API 18+ | 控制滚动触发 |
| `accessibilityTextHint` | API 12+ | 设置组件的文本提示信息 |

### 1.2 无障碍事件回调（部分支持）

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| `onAccessibilityFocus` | API 18+ | 监听组件获取/失去焦点 |
| `onAccessibilityHover` | API 12+ | 监听无障碍悬浮事件 |
| `onAccessibilityActionIntercept` | 不支持 | 拦截无障碍操作在元服务中不支持 |

### 1.3 辅助应用查询 API（部分支持）

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| `isOpenAccessibilitySync()` | API 11+ | 查询是否有辅助应用开启 |
| `isOpenTouchGuideSync()` | API 11+ | 查询触摸浏览是否开启 |
| `isScreenReaderOpenSync()` | 不支持 | 查询屏幕朗读是否开启 |
| `getTouchModeSync()` | 不支持 | 查询触摸浏览模式 |
| `sendAccessibilityEvent()` | 不支持 | 发送主动播报事件 |
| `accessibility.on/off(...)` | 不支持 | 状态监听在元服务中不支持 |

### 1.4 高级特性（部分支持）

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| `accessibilityFocusDrawLevel` | 不支持 | 设置焦点绿框绘制层级（API 19+ 不支持元服务） |

## 二、核心调用方式和参数说明

### 2.1 无障碍分组（accessibilityGroup）

```typescript
// 基础用法：启用分组
.accessibilityGroup(true)

// 高级用法：启用分组并优先使用子组件无障碍文本
.accessibilityGroup(true, { accessibilityPreferred: true })
```

**注意事项：**
- 启用分组后，子组件将被合并为一个无障碍节点
- 子组件不再被单独聚焦
- 文本内容会被拼接播报

### 2.2 无障碍文本（accessibilityText）

```typescript
// 设置无障碍文本
.accessibilityText('播放按钮')
```

**注意事项：**
- 优先播报 accessibilityText 内容，而非组件本身的 text 属性
- 如果组件既有文本属性又设置了 accessibilityText，仅播报 accessibilityText
- 不要在 accessibilityText 中包含状态、组件类型等信息

### 2.3 无障碍说明（accessibilityDescription）

```typescript
// 设置操作说明
.accessibilityDescription('单指双击即可播放')
```

**注意事项：**
- 用于帮助用户理解将要执行的操作
- 在文本内容之后播报
- 会替代系统默认的新手提醒

### 2.4 无障碍重要性（accessibilityLevel）

```typescript
// 可选值
.accessibilityLevel('auto')   // 系统自动判断
.accessibilityLevel('yes')    // 可被无障碍识别
.accessibilityLevel('no')     // 不可被无障碍识别
.accessibilityLevel('no-hide-descendants')  // 当前组件及其子组件均不可识别
```

### 2.5 多选状态（accessibilityChecked）

```typescript
// 多选场景
.accessibilityChecked(true)   // 已选中
.accessibilityChecked(false)  // 未选中
```

### 2.6 单选状态（accessibilitySelected）

```typescript
// 单选场景
.accessibilitySelected(true)   // 当前选中
.accessibilitySelected(false)  // 未选中
```

### 2.7 无障碍悬浮事件（onAccessibilityHover）

```typescript
.onAccessibilityHover((isHover: boolean) => {
  // isHover: true 表示悬浮中，false 表示悬浮结束
  console.info(`悬浮状态: ${isHover}`);
})
```

### 2.8 焦点事件（onAccessibilityFocus）

```typescript
.onAccessibilityFocus((isFocus: boolean) => {
  // isFocus: true 表示获得焦点，false 表示失去焦点
  console.info(`焦点状态: ${isFocus}`);
})
```

### 2.9 焦点导航控制

```typescript
// 指定下一个焦点
.id('btn-a')
.accessibilityNextFocusId('btn-c')

// 设置初始焦点
.accessibilityDefaultFocus(true)

// 控制滚动触发
.accessibilityScrollTriggerable(true)  // 启用自动滚动
.accessibilityScrollTriggerable(false) // 禁用自动滚动
```

### 2.10 辅助应用状态查询

```typescript
import { accessibility } from '@kit.AccessibilityKit';

// 查询辅助应用是否开启
const isOpen = accessibility.isOpenAccessibilitySync();

// 查询触摸浏览是否开启
const isTouchGuideOpen = accessibility.isOpenTouchGuideSync();
```

## 三、编译过程中遇到的问题和解决方案

### 3.1 类型导入错误

**问题：** AccessibilityRoleType 等枚举类型导入失败。

**解决方案：** 使用枚举值代替枚举名。
```typescript
// 错误方式
.accessibilityRole(AccessibilityRoleType.BUTTON)

// 正确方式
.accessibilityRole(5) // BUTTON 的枚举值为 5
```

### 3.2 Array.from 类型推断错误

**问题：** 使用 Array.from() 创建数组时出现类型推断错误。

**解决方案：** 使用显式类型和循环代替。
```typescript
// 错误方式
@Local items: string[] = Array.from({ length: 20 }, (_, i) => `项目 ${i + 1}`);

// 正确方式
@Local items: string[] = [];
aboutToAppear(): void {
  for (let i = 1; i <= 20; i++) {
    this.items.push(`项目 ${i}`);
  }
}
```

### 3.3 onAccessibilityHover 回调类型错误

**问题：** 定义独立方法作为回调导致类型不匹配。

**解决方案：** 直接在调用处使用 lambda 表达式。
```typescript
// 错误方式
onHover(isHover: boolean): void {
  this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
}
.onAccessibilityHover((isHover) => {
  this.onHover(isHover);
})

// 正确方式
.onAccessibilityHover((isHover: boolean) => {
  this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
})
```

### 3.4 不支持的 API 导致编译失败

**问题：** 使用了元服务不支持的 API（如 isScreenReaderOpenSync、sendAccessibilityEvent）。

**解决方案：** 移除或添加黄色提示卡片说明限制。

## 四、降级处理策略

### 4.1 主动播报功能降级

由于 `sendAccessibilityEvent()` 在元服务中不支持，无法实现主动播报功能。

**替代方案：**
- 依赖组件自身的 accessibilityText 属性
- 通过状态变化引导用户手动聚焦查看

### 4.2 屏幕朗读状态查询降级

由于 `isScreenReaderOpenSync()` 在元服务中不支持。

**替代方案：**
- 使用 `isOpenAccessibilitySync()` 查询是否有辅助应用开启
- 添加用户引导提示："请先开启屏幕朗读功能"

### 4.3 状态监听功能降级

由于 `accessibility.on/off()` 在元服务中不支持。

**替代方案：**
- 提供手动刷新状态按钮
- 定期轮询查询状态（如需要）

### 4.4 操作拦截功能降级

由于 `onAccessibilityActionIntercept()` 在元服务中不支持。

**替代方案：**
- 在 onClick 中添加确认弹窗
- 禁用需要拦截操作的功能

### 4.5 焦点层级功能降级

由于 `accessibilityFocusDrawLevel` 在元服务中不支持。

**替代方案：**
- 避免使用重叠布局导致焦点被遮挡
- 调整 Z 确保焦点组件不被遮挡

## 五、最佳实践

### 5.1 无障碍文本设置原则

1. **简洁明了**：accessibilityText 应该简短、精准且表意完整
2. **避免冗余**：不要包含组件状态、组件类型、操作提醒等信息
3. **完整信息**：为无文本的组件补充关键信息

### 5.2 分组使用场景

- 适合：需要作为一个整体识别的复合组件（如日期、时间显示）
- 不适合：需要分别交互的子组件

### 5.3 焦点顺序设计

- 遵循从上到下、从左到右的视觉顺序
- 避免焦点陷入死循环
- 确保所有可交互元素都能被聚焦

### 5.4 重要性级别选择

- `auto`：适用于大多数场景
- `yes`：明确需要被识别的元素
- `no`：装饰性元素、纯视觉元素
- `no-hide-descendants`：隐藏整个容器及其子元素

## 六、API 兼容性总结

| 类别 | 支持数量 | 不支持数量 | 支持率 |
|-----|---------|-----------|--------|
| 无障碍属性 | 13 | 1 | 93% |
| 事件回调 | 2 | 1 | 67% |
| 查询 API | 2 | 3 | 40% |
| 高级特性 | 2 | 1 | 67% |

**总体评价：** Accessibility Kit 的核心无障碍属性在元服务中得到较好支持，但部分高级功能（如主动播报、状态监听、操作拦截）在元服务中不支持，需要采用降级策略替代。

## 七、参考资料

- [Accessibility Kit（无障碍服务）](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/accessibility-api)
- [无障碍属性](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-attributes-accessibility)
- [无障碍开发指导](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/arkts-universal-attributes-accessibility)
- [无障碍控制操作](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-accessibility-event)
- [无障碍悬浮事件](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-universal-accessibility-hover-event)