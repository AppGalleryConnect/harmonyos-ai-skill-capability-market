# EmbeddedComponent 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `EmbeddedComponent(loader: Want, type: EmbeddedType)` | 组件 | 跨进程嵌入式组件 |
| `EmbeddedType.EMBEDDED_UI_EXTENSION` | 枚举值 | 嵌入类型（当前唯一值） |
| `onTerminated(callback)` | 事件 | 被嵌入 Ability 正常退出回调 |
| `onError(callback)` | 事件 | 运行异常回调 |
| 通用属性 | 属性 | 支持（除 constraintSize/aspectRatio/layoutWeight 等） |

### TerminationInfo 接口

| 属性 | 类型 | 说明 |
|------|------|------|
| `code` | number | 退出结果码 |
| `want` | Want | 退出返回数据（可选） |

### 不支持

- **通用事件**：不支持 onClick/onTouch 等点击事件
- **布局属性**：不支持 constraintSize/aspectRatio/layoutWeight/flexBasis/flexGrow/flexShrink
- **子组件**：无

## 核心调用方式

### 基本 EmbeddedComponent

```typescript
import { Want } from '@kit.AbilityKit'

const embedWant: Want = {
  bundleName: 'com.example.myapp',
  abilityName: 'ExampleEmbeddedAbility'
}

EmbeddedComponent(embedWant, EmbeddedType.EMBEDDED_UI_EXTENSION)
  .width('100%')
  .height('90%')
  .onTerminated((info) => {
    console.log(`Terminated: code=${info.code}`)
  })
  .onError((error) => {
    console.error(`Error: code=${error.code}`)
  })
```

### 配套 EmbeddedUIExtensionAbility

需要在同应用中创建 EmbeddedUIExtensionAbility：

1. 创建 `ets/extensionAbility/ExampleEmbeddedAbility.ets`：
```typescript
import { EmbeddedUIExtensionAbility, UIExtensionContentSession } from '@kit.AbilityKit'

export default class ExampleEmbeddedAbility extends EmbeddedUIExtensionAbility {
  onSessionCreate(want, session) {
    session.loadContent('pages/extension')
  }
}
```

2. 在 `module.json5` 配置：
```json
{
  "name": "ExampleEmbeddedAbility",
  "srcEntry": "./ets/extensionAbility/ExampleEmbeddedAbility.ets",
  "type": "embeddedUI"
}
```

## 使用约束

- **设备限制**：仅支持拥有多进程权限的设备（如 2in1 设备）
- **场景限制**：只能在 UIAbility 中使用
- **同应用限制**：被拉起的 EmbeddedUIExtensionAbility 需与 UIAbility 属于同一应用
- **默认尺寸**：宽高默认值和最小值均为 10vp
- **坐标转换**：与屏幕坐标相关的事件信息会基于组件位置宽高进行坐标转换后传递给被嵌入的 Ability
