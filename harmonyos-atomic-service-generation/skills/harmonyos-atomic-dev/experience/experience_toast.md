# Toast 即时反馈开发经验

## 可用/不可用 API 清单（元服务兼容性）

### 完全可用

| API | 元服务起始版本 | 说明 |
|-----|--------------|------|
| `promptAction.showToast()` | API 11+ | 显示即时反馈，已废弃(API 18)但仍可正常使用 |
| `ShowToastOptions.message` | API 11+ | 显示的文本信息，默认字体 Harmony Sans |
| `ShowToastOptions.duration` | API 11+ | 持续时间，默认 1500ms，范围 [1500, 10000] |
| `ShowToastOptions.bottom` | API 11+ | 距导航条高度，默认 80vp |
| `ShowToastOptions.showMode` | API 12+ | ToastShowMode.DEFAULT / TOP_MOST |
| `ShowToastOptions.alignment` | API 12+ | 对齐方式 (Alignment 枚举) |
| `ShowToastOptions.offset` | API 12+ | 在 alignment 基础上的偏移 { dx, dy }，仅支持 px |
| `ShowToastOptions.backgroundColor` | API 12+ | 背板颜色 |
| `ShowToastOptions.textColor` | API 12+ | 文本颜色 |
| `ShowToastOptions.backgroundBlurStyle` | API 12+ | 模糊材质，默认 COMPONENT_ULTRA_THICK |
| `ShowToastOptions.shadow` | API 12+ | 背板阴影，默认 OUTER_DEFAULT_MD |
| `ToastShowMode.DEFAULT` | API 12+ | 显示在应用内，不创建子窗 |
| `ToastShowMode.TOP_MOST` | API 12+ | 显示在子窗中，层级高于主窗 |

### 不可用

| API | 所需版本 | 说明 | 替代方案 |
|-----|---------|------|---------|
| `promptAction.openToast()` | API 18+ | Promise 方式，返回 toastId | 使用 `showToast()` |
| `promptAction.closeToast()` | API 18+ | 通过 toastId 手动关闭 | 等待 duration 自动结束 |
| `ShowToastOptions.enableHoverMode` | API 14+ | 折叠屏悬停态 | 非核心功能，可忽略 |
| `ShowToastOptions.hoverModeArea` | API 14+ | 悬停态显示区域 | 非核心功能，可忽略 |

## 各场景核心调用方式和参数说明

### 1. 基础 Toast

```typescript
import { promptAction } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

// 最简用法
promptAction.showToast({ message: '操作成功' })

// 完整参数
promptAction.showToast({
  message: '保存成功',
  duration: 2000,   // [1500, 10000]
  bottom: 100       // 距底部 vp
})
```

**duration 行为**: 小于 1500 取默认值 1500ms，大于 10000 取上限 10000ms。

### 2. 位置控制 (API 12+)

```typescript
// alignment + offset 控制位置
promptAction.showToast({
  message: '顶部提示',
  duration: 2000,
  alignment: Alignment.Top,
  offset: { dx: 0, dy: 50 }  // 仅支持 px
})
```

**关键**: 设置 alignment 后 bottom 参数不生效。offset 仅支持 px 类型数值。

### 3. 样式自定义 (API 12+)

```typescript
// 自定义颜色
promptAction.showToast({
  message: '自定义样式',
  duration: 2000,
  backgroundColor: '#CC000000',     // 背景色
  textColor: Color.White,           // 文字色
  backgroundBlurStyle: BlurStyle.NONE,  // 关闭模糊
  shadow: { radius: 20, color: '#66000000', offsetX: 0, offsetY: 4 }
})
```

**关键**: backgroundColor 与 backgroundBlurStyle 叠加生效。设 BlurStyle.NONE 关闭模糊后 backgroundColor 才能精确生效。

### 4. 显示模式 (API 12+)

```typescript
import { promptAction } from '@kit.ArkUI'

// DEFAULT — 应用内显示
promptAction.showToast({
  message: 'DEFAULT Toast',
  showMode: promptAction.ToastShowMode.DEFAULT,
  bottom: 80
})

// TOP_MOST — 应用之上显示
promptAction.showToast({
  message: 'TOP_MOST Toast',
  showMode: promptAction.ToastShowMode.TOP_MOST,
  bottom: 85
})
```

**DEFAULT vs TOP_MOST 差异**:
| 差异点 | DEFAULT | TOP_MOST |
|--------|---------|----------|
| 子窗 | 不创建 | 创建全屏子窗 |
| 层级 | 与主窗一致 | 高于主窗和其他弹窗，低于软键盘 |
| 软键盘避让 | 必定上移 | 仅被遮挡时避让(+80vp) |
| UIExtension 布局 | 对齐 UIExtension | 对齐宿主窗口 |

## 编译过程中遇到的问题和解决方案

### 问题 1: showToast 已废弃警告

**现象**: 编译时 `WARN: 'showToast' has been deprecated`

**说明**: `promptAction.showToast()` 从 API 18 标记为 deprecated，推荐使用 `UIContext.getPromptAction().showToast()`。在元服务中两种方式均可正常工作，当前使用直接调用的方式仍兼容。

## 降级处理策略

| 不可用 API | 降级方案 |
|-----------|---------|
| `openToast()` | 使用 `showToast()`，无法获取 toastId |
| `closeToast()` | 无手动关闭能力，等 duration 自动结束 |
| `enableHoverMode` | 非核心功能，折叠屏设备上默认不响应悬停态 |
| `hoverModeArea` | 同上 |

## 安全约束

- Toast 只能显示在当前 UI 实例中，应用退出后不会显示在桌面上
- Toast 字体最大放大倍数为 2
- Toast 不应包含任何可交互元素（按钮、链接等）
- 单次显示时长建议不超过 3 秒
- 避免频繁连续弹出 Toast 替代上一个
