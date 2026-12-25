# EditableTitleBar 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `EditableTitleBar({ leftIconStyle, title, menuItems?, onSave?, onCancel? })` | 组件 | 可编辑标题栏，需要从 `@kit.ArkUI` 导入 |
| `EditableLeftIconType.Back` | 枚举值 | 返回按钮（默认值） |
| `EditableLeftIconType.Cancel` | 枚举值 | 取消按钮 |
| `EditableTitleBarMenuItem.value` | 属性 | 图标资源（ResourceStr） |
| `EditableTitleBarMenuItem.isEnabled` | 属性 | 是否启用（默认禁用） |
| `EditableTitleBarMenuItem.action` | 回调 | 点击菜单项回调 |
| `title` | 参数 | 标题文字（必填） |
| `menuItems` | 参数 | 右侧菜单项列表（最多4项） |
| `onSave` | 回调 | 右侧保存按钮点击回调 |
| `onCancel` | 回调 | 左侧返回/取消按钮点击回调 |

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `imageItem` | 参数 | 左侧头像菜单项（EditableTitleBarItem） |
| `subtitle` | 参数 | 副标题（ResourceStr） |
| `isSaveIconRequired` | 参数 | 保存图标是否必填（boolean） |
| `options` | 参数 | 容器样式选项（backgroundColor/backgroundBlurStyle/safeArea） |
| `contentMargin` | 参数 | 内容边距（LocalizedMargin） |

### 受限 API（高版本）

| API | 最低版本 | 说明 |
|-----|---------|------|
| `leftIconDefaultFocus` | API 18+ | 左侧图标默认焦点 |
| `saveIconDefaultFocus` | API 18+ | 保存图标默认焦点 |
| `symbolStyle` | API 18+ | Symbol 类型图标（SymbolGlyphModifier） |
| `accessibilityText` | API 18+ | 无障碍文本 |
| `accessibilityLevel` | API 18+ | 无障碍重要性 |
| `accessibilityDescription` | API 18+ | 无障碍描述 |
| `defaultFocus` | API 18+ | 菜单项默认焦点 |

### 不支持

- **通用属性**：不支持 `.width()`/`.height()`/`.backgroundColor()` 等
- **通用事件**：不支持 `.onClick()`/`.onTouch()` 等
- **子组件**：无

## 核心调用方式

### 基本可编辑标题栏

```typescript
import { EditableTitleBar, EditableLeftIconType } from '@kit.ArkUI'

// 返回按钮模式
EditableTitleBar({
  title: '编辑页面',
  leftIconStyle: EditableLeftIconType.Back,
  onSave: () => { /* 保存逻辑 */ },
  onCancel: () => { /* 返回逻辑 */ }
})

// 取消按钮模式
EditableTitleBar({
  title: '新建笔记',
  leftIconStyle: EditableLeftIconType.Cancel,
  onSave: () => { /* 保存逻辑 */ },
  onCancel: () => { /* 取消逻辑 */ }
})
```

### 带右侧菜单按钮

```typescript
EditableTitleBar({
  title: '文档编辑',
  leftIconStyle: EditableLeftIconType.Back,
  menuItems: [
    { value: $r('sys.media.ohos_ic_public_copy'), isEnabled: true, action: () => {} },
    { value: $r('sys.media.ohos_ic_public_edit'), isEnabled: true, action: () => {} }
  ],
  onSave: () => {},
  onCancel: () => {}
})
```

## 编译问题

### EditableLeftIconType 需要显式导入

- **错误**: `Cannot find name 'EditableLeftIconType'`
- **原因**: 该枚举不会随 EditableTitleBar 自动导入
- **解决**: 显式导入 `import { EditableTitleBar, EditableLeftIconType } from '@kit.ArkUI'`

### 注意事项

- 入参对象不可为 `undefined`，即 `EditableTitleBar(undefined)` 会导致运行异常
- `leftIconStyle` 是必填参数，无默认值
- 菜单项最多4个，超出不会显示
- `onCancel` 在 Back 模式下 API 12+ 触发返回事件
- 系统图标资源格式：`$r('sys.media.ohos_save_button_filled')` 等
