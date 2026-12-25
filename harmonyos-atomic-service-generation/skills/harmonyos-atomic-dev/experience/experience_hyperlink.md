# Hyperlink 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `Hyperlink(address, content?)` | 组件 | 超链接组件，支持通用属性 |
| `.color(value)` | 属性 | 链接文字颜色（默认 `#ff007dff` 蓝色） |
| 通用属性 | 属性 | 支持全部通用属性 |
| Image 子组件 | 子组件 | 可包含 Image 子组件 |

### 不支持

- 无高版本受限 API（API 简单稳定）
- 子组件仅支持 Image

## 核心调用方式

### 文本超链接

```typescript
Hyperlink('https://developer.huawei.com', '访问开发者网站') {
}
.color(Color.Blue)
```

### 带图片超链接

```typescript
Hyperlink('https://example.com/') {
  Image($r('app.media.bg'))
    .width(200)
    .height(100)
}
```

### 自定义颜色

```typescript
Hyperlink('https://example.com', '红色链接') {
}
.color('#ffe84026')
```

## 注意事项

- **浏览器配合**：仅支持与系统浏览器配合使用，点击后在系统浏览器中打开
- **网络权限**：跳转目标使用网络时需申请 `ohos.permission.INTERNET`
- **子组件优先**：组件内有子组件时不显示 content 文本
- **默认颜色**：Phone 为 `#ff007dff`，Wearable 为 `#1F71FF`，TV 为 `#266EFB`
