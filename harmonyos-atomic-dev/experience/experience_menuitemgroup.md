# MenuItemGroup 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `MenuItemGroup(value?: MenuItemGroupOptions)` | 组件 | 菜单分组组件 |
| `header` | 参数 | 分组标题文字（ResourceStr） |
| `footer` | 参数 | 分组尾部说明文字（ResourceStr） |

### 使用约束

- **子组件**：仅支持 MenuItem
- **使用场景**：只能在 Menu / bindMenu / bindContextMenu 内部使用
- **无独立属性/事件**：不支持通用属性和通用事件

## 核心调用方式

### 基本分组

```typescript
Menu() {
  MenuItemGroup({ header: '编辑操作' }) {
    MenuItem({ content: '复制' })
    MenuItem({ content: '粘贴' })
  }
  MenuItemGroup({ header: '文件操作', footer: '更多即将推出' }) {
    MenuItem({ content: '保存' })
  }
}
```

### 与 bindMenu 配合

```typescript
Button('菜单').bindMenu([
  // 注意: bindMenu 数组形式不支持 MenuItemGroup，需使用 @Builder Menu
])

Button('菜单').bindMenu(this.MenuBuilder)
```

### 与 bindContextMenu 配合

```typescript
Text('长按').bindContextMenu(this.MenuBuilder, ResponseType.LongPress)
```
