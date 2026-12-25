# ComposeTitleBar 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `ComposeTitleBar({ item?, title, subtitle?, menuItems? })` | 组件 | 普通标题栏，需要从 `@kit.ArkUI` 导入 |
| `ComposeTitleBarMenuItem.value` | 属性 | 图标资源（ResourceStr） |
| `ComposeTitleBarMenuItem.isEnabled` | 属性 | 是否启用（默认禁用） |
| `ComposeTitleBarMenuItem.action` | 回调 | 点击菜单项回调（item 属性不支持 action） |
| `title` | 参数 | 标题文字（必填） |
| `subtitle` | 参数 | 副标题（可选） |
| `item` | 参数 | 左侧头像菜单项（可选） |
| `menuItems` | 参数 | 右侧菜单项列表（最多4项） |

### 元服务 API 13+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `ComposeTitleBarMenuItem.label` | 属性 | 图标标签描述 |

### 受限 API（高版本）

| API | 最低版本 | 说明 |
|-----|---------|------|
| `symbolStyle` | API 18+ | Symbol 类型图标（SymbolGlyphModifier），优先级大于 value |
| `accessibilityText` | API 18+ | 无障碍文本 |
| `accessibilityLevel` | API 18+ | 无障碍重要性（"auto"/"yes"/"no"/"no-hide-descendants"） |
| `accessibilityDescription` | API 18+ | 无障碍描述 |

### 不支持

- **通用属性**：不支持 `.width()`/`.height()`/`.backgroundColor()` 等
- **通用事件**：不支持 `.onClick()`/`.onTouch()` 等
- **子组件**：无

## 核心调用方式

### 基本标题栏

```typescript
import { ComposeTitleBar } from '@kit.ArkUI'

ComposeTitleBar({ title: '页面标题' })
ComposeTitleBar({ title: '设置', subtitle: '应用设置与管理' })
```

### 带菜单按钮

```typescript
ComposeTitleBar({
  title: '消息',
  subtitle: '3条未读',
  menuItems: [
    { value: $r('sys.media.ohos_save_button_filled'), isEnabled: true, action: () => {} },
    { value: $r('sys.media.ohos_ic_public_copy'), isEnabled: true, action: () => {} }
  ]
})
```

### 带左侧头像

```typescript
ComposeTitleBar({
  title: '个人中心',
  subtitle: '已登录',
  item: { isEnabled: true, value: $r('sys.media.ohos_app_icon') },
  menuItems: [{ isEnabled: true, value: $r('sys.media.ohos_ic_public_edit'), action: () => {} }]
})
```

## 注意事项

- 入参对象不可为 `undefined`，即 `ComposeTitleBar(undefined)` 会导致运行异常
- `item` 属性不支持触发 `isEnabled` 和 `action`，仅用于显示头像
- Wearable 设备上该组件运行异常，提示接口未定义
- 菜单项最多4个，超出不会显示
- 系统图标资源格式：`$r('sys.media.ohos_save_button_filled')` 等
