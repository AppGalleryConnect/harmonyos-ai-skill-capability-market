# PasteButton 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `PasteButton()` | 组件 | 默认样式粘贴控件（图标+文字+背景） |
| `PasteButton(options: PasteButtonOptions)` | 组件 | 自定义元素粘贴控件 |
| `.onClick(PasteButtonCallback)` | 事件 | 点击回调，获取授权结果 |

### PasteButtonOptions

| 参数 | 类型 | 说明 |
|------|------|------|
| `icon` | PasteIconStyle | 图标风格（仅 LINES=0） |
| `text` | PasteDescription | 文字描述（仅 PASTE=0） |
| `buttonType` | ButtonType | 背景样式（Capsule/Normal/Circle） |

### PasteButtonCallback (API 18+ 完整版)

```typescript
(event: ClickEvent, result: PasteButtonOnClickResult, error?: BusinessError<void>) => void
```

- `SUCCESS (0)`: 授权成功，可读取剪贴板
- `TEMPORARY_AUTHORIZATION_FAILED (1)`: 授权失败

### 不支持

- **通用属性**：仅继承安全控件通用属性（fontSize, fontColor, backgroundColor 等）
- **通用事件**：仅支持 onClick
- **子组件**：无

## 核心调用方式

### 默认样式

```typescript
PasteButton().onClick((event, result, error) => {
  if (result === PasteButtonOnClickResult.SUCCESS) {
    // 授权成功，读取剪贴板
  }
})
```

### 自定义元素

```typescript
// 仅图标
PasteButton({ icon: PasteIconStyle.LINES })

// 图标+文字+胶囊按钮
PasteButton({
  icon: PasteIconStyle.LINES,
  text: PasteDescription.PASTE,
  buttonType: ButtonType.Capsule
})
```

## 注意事项

- icon 和 text 至少传入一个，否则使用默认样式
- 背景色 alpha 低于 0x1a 会被系统强制调整为 0xff
- 按钮尺寸过小时文本会自动换行以保证完整性
- 安全控件有样式约束限制，违规样式会导致授权失败
