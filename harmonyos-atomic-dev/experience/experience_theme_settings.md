# 主题设置 — 开发经验总结

## 能力概述

主题设置是 HarmonyOS 应用级深浅色模式管理能力，包括：
- 应用跟随系统深浅色模式
- 应用主动设置深浅色模式 (`setColorMode`)
- 使用系统资源自动适配深浅色
- 局部深浅色适配 (WithTheme)
- 监听系统深浅色变化 (`onConfigurationUpdate`)

## 元服务兼容性

| API | 元服务起始版本 | 说明 |
|-----|---------------|------|
| `setColorMode` | API 18+ | 主动设置应用深浅色模式 |
| `config.colorMode` | API 11+ | 获取当前颜色模式 |
| 系统资源 `$r('sys.color.ohos_id_color_...')` | API 7+ | 自动适配深浅色的系统预置颜色 |
| 资源限定词目录 (dark/) | API 7+ | 放置深色资源文件 |
| `onConfigurationUpdate` | API 11+ | 监听系统配置变化 |
| WithTheme 局部深浅色 | API 12+ | 已在 with_theme 示例中覆盖 |
| `configColorModeChangePerformanceInArkUI` | API 20+ | metadata 性能优化，元服务不可用 |
| `OH_ArkUI_SetForceDarkConfig` | API 20+ | 反色能力 (C-API)，元服务不可用 |
| `allowForceDark` | API 21+ | 禁用反色逃生通道，元服务不可用 |

## 核心用法

### 1. 应用主动设置深浅色

```typescript
import { ConfigurationConstant, common } from '@kit.AbilityKit'

const context = getContext(this) as common.UIAbilityContext
context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT)
```

**ConfigurationConstant.ColorMode 枚举：**
| 枚举 | 值 | 说明 |
|------|-----|------|
| COLOR_MODE_NOT_SET | -1 | 跟随系统（默认） |
| COLOR_MODE_DARK | 0 | 深色模式 |
| COLOR_MODE_LIGHT | 1 | 浅色模式 |

**优先级：** `setColorMode` 接口 > dark 目录资源 > 默认浅色

### 2. 系统资源深浅色适配

```typescript
Text('主要文本')
  .fontColor($r('sys.color.ohos_id_color_text_primary'))

Text('次要文本')
  .fontColor($r('sys.color.ohos_id_color_text_secondary'))
```

常用系统资源：
- `ohos_id_color_text_primary` — 主要文本色
- `ohos_id_color_text_secondary` — 次要文本色
- `ohos_id_color_text_tertiary` — 辅助文本色
- `ohos_id_color_text_hint` — 提示文本色
- `ohos_id_color_background` — 背景色
- `ohos_id_color_foreground` — 前景色
- `ohos_id_color_emphasize` — 强调色
- `ohos_id_color_warning` — 警告色

**注意：** `ohos_id_color_text_secondary_one`、`ohos_id_color_emphasize_contrast`、`ohos_id_color_warning_contrast` 在当前 SDK 中不存在。

### 3. 监听深浅色变化（Ability 级）

```typescript
// AbilityStage 中
onConfigurationUpdate(newConfig: Configuration): void {
  AppStorage.setOrCreate('currentColorMode', newConfig.colorMode)
}

// Page 中 (V1)
@StorageProp('currentColorMode') @Watch('onColorModeChange') currentMode: number
```

## 关键限制

1. **手动设置后不会收到 onConfigurationUpdate 回调** — 使用 setColorMode 后系统不再通知配置变化
2. **不建议在属性中通过函数返回值适配深浅色** — 应使用资源绑定或状态变量
3. **OH_ArkUI_SetForceDarkConfig 仅 C-API** — ArkTS 无法直接调用
4. **反色能力进程级生效** — 不支持不同实例使用不同算法
5. **metadata 性能优化需确保属性设置中没有函数返回值适配**

## 适配方式对比

| 方式 | 复杂度 | 可控性 | 适用场景 |
|------|--------|--------|---------|
| 系统资源 $r('sys.color...') | 低 | 中 | 快速适配，统一风格 |
| 资源限定词 dark/ 目录 | 中 | 高 | 自定义颜色方案 |
| WithTheme 局部深浅色 | 中 | 高 | 页面局部独立主题 |
| setColorMode 主动设置 | 低 | 高 | 固定深/浅色模式 |
| 反色能力 (API 20+) | 低 | 低 | 存量代码快速适配 |

## 与 WithTheme 的关系

- WithTheme 是组件级局部主题容器，设置范围限定在子组件树内
- setColorMode 是应用级全局设置，影响整个应用
- 系统资源 $r('sys.color...') 在两种方式下都生效
- 两者可以配合使用：应用固定浅色 + WithTheme 局部深色

## 编译问题记录

- `ohos_id_color_text_secondary_one` 不存在 → 使用 `ohos_id_color_text_tertiary`
- `ohos_id_color_emphasize_contrast` / `ohos_id_color_warning_contrast` 不存在 → 使用 `Color.White`

