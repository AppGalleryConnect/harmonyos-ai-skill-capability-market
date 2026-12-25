# 卡片服务 (FormKit) — 元服务开发经验总结

## 能力概述

HarmonyOS FormKit 提供服务卡片（Widget）能力，元服务从 API 11+ 开始支持 FormKit。通过 FormExtensionAbility 管理卡片生命周期，使用 formBindingData 绑定卡片数据，通过 formProvider 更新卡片内容和控制刷新。卡片 UI (WidgetCard.ets) 中的 `@Local` 变量名必须与 formBindingData 的 key 完全一致才能自动绑定。

## 元服务 API 兼容性

| API | 元服务起始版本 | 说明 |
|-----|---------------|------|
| `FormExtensionAbility` | API 11+ | 卡片生命周期管理(onAddForm/onUpdateForm/onRemoveForm等) |
| `FormExtensionContext` | API 11+ | 卡片扩展上下文 |
| `formBindingData.createFormBindingData()` | API 11+ | 创建卡片绑定数据 |
| `formProvider.updateForm()` | API 11+ | 更新卡片数据 |
| `formProvider.getFormsInfo()` | API 11+ | 查询卡片信息 |
| `formProvider.setFormNextRefreshTime()` | API 11+ | 设置下次刷新时间(≥5分钟) |
| `formInfo.FormInfo` | API 11+ | 卡片配置信息类型 |
| `formInfo.FormDimension` | API 11+ | 卡片尺寸枚举(1x2/2x2/2x4/4x4/1x1/6x4) |
| `formInfo.FormState` | API 11+ | 卡片状态(UNKNOWN/DEFAULT/READY) |
| `postCardAction` | API 11+ | 卡片点击拉起元服务(router/message/call) |
| `formProvider.requestOverflow()` | API 20+ | 请求卡片溢出动效 |
| `formProvider.getFormRect()` | API 20+ | 获取卡片位置尺寸 |
| `LiveFormExtensionAbility` | API 20+ | 交互式卡片扩展 |
| `formProvider.reloadForms()` | API 22+ | 批量更新卡片 |

## 数据绑定机制

卡片数据通过 formBindingData 绑定，key 必须与 WidgetCard.ets 的 `@Local` 变量名完全一致：

```typescript
// FormAbility.ets — 返回绑定数据
onAddForm(want: Want) {
  let formData: Record<string, string> = {
    'title': '天气预报',      // 对应 WidgetCard 的 @Local title
    'temperature': '22°C',   // 对应 WidgetCard 的 @Local temperature
    'city': '深圳'           // 对应 WidgetCard 的 @Local city
  }
  return formBindingData.createFormBindingData(formData)
}

// WidgetCard.ets — 卡片UI
@Entry
@ComponentV2
struct WidgetCard {
  @Local title: string = '默认标题'        // 自动绑定 formBindingData.title
  @Local temperature: string = '--'        // 自动绑定 formBindingData.temperature
  @Local city: string = '城市'             // 自动绑定 formBindingData.city

  build() {
    Column() {
      Text(this.title)
      Text(this.temperature)
      Text(this.city)
    }
    .onClick(() => {
      postCardAction(this, {
        action: 'router',
        abilityName: 'EntryAbility',
        params: {}
      })
    })
  }
}
```

### 数据同步流程

1. 用户在桌面添加卡片 → FormAbility.onAddForm() 返回初始数据
2. 元服务内调用 `formProvider.updateForm(formId, bindingData)` → 卡片 @Local 变量自动更新
3. 用户点击卡片 → `postCardAction` 拉起元服务
4. 需要保存 formId (从 onAddForm 的 want.parameters 获取) 才能主动更新卡片

### formId 获取方式

FormInfo 不包含 formId 字段，需从 FormAbility.onAddForm(want) 中提取：

```typescript
onAddForm(want: Want) {
  const params = want.parameters
  if (params) {
    const formId = `${params['ohos.extra.param.key.form_identity']}`
    // 保存 formId 供元服务页面使用 updateForm
  }
}
```

## 核心 API 用法

### 1. FormExtensionAbility — 卡片生命周期

```typescript
import { FormExtensionAbility, formBindingData, formProvider } from '@kit.FormKit'
import { Want } from '@kit.AbilityKit'

export default class MyFormExtension extends FormExtensionAbility {
  onAddForm(want: Want) {
    let formData: Record<string, string> = {
      'title': '天气预报',
      'temperature': '22°C'
    }
    return formBindingData.createFormBindingData(formData)
  }

  onUpdateForm(formId: string) {
    let param: Record<string, string> = {
      'temperature': '23°C',
      'time': '10:05'
    }
    let obj = formBindingData.createFormBindingData(param)
    formProvider.updateForm(formId, obj)
  }

  onRemoveForm(formId: string) {
    console.info(`Card removed: ${formId}`)
  }

  onFormEvent(formId: string, message: string) {
    console.info(`Card event: ${formId}, msg: ${message}`)
  }
}
```

**生命周期方法：**
- `onAddForm(want)` — 添加卡片时调用，返回 FormBindingData
- `onUpdateForm(formId, wantParams?)` — 更新卡片时调用
- `onRemoveForm(formId)` — 删除卡片时调用
- `onCastToNormalForm(formId)` — 临时卡片转正式卡片
- `onFormEvent(formId, message)` — 卡片事件回调
- `onChangeFormVisibility(newStatus)` — 可见性变化回调
- `onConfigurationUpdate(newConfig)` — 系统配置变化
- `onAcquireFormState(want)` — 查询卡片状态

### 2. formProvider — 卡片提供方接口

```typescript
import { formProvider, formBindingData, formInfo } from '@kit.FormKit'

// 查询所有卡片
formProvider.getFormsInfo().then((forms: Array<formInfo.FormInfo>) => {
  console.info(`Forms count: ${forms.length}`)
})

// 带过滤条件查询
let filter: formInfo.FormInfoFilter = { moduleName: 'entry' }
formProvider.getFormsInfo(filter).then((forms) => { /* ... */ })

// 更新卡片数据 (需要 formId)
let data = formBindingData.createFormBindingData({ 'title': '更新标题' })
formProvider.updateForm(formId, data)

// 设置定时刷新 (最少5分钟)
formProvider.setFormNextRefreshTime(formId, 5)
```

### 3. postCardAction — 卡片点击拉起元服务

在卡片 UI (WidgetCard.ets) 中使用，点击卡片可拉起元服务：

```typescript
// 整个卡片可点击
Column() {
  // 卡片内容
}
.onClick(() => {
  postCardAction(this, {
    action: 'router',        // 拉起元服务
    abilityName: 'EntryAbility',
    params: {}
  })
})

// message 方式: 发送消息到 FormAbility (不拉起元服务)
Button('刷新')
  .onClick(() => {
    postCardAction(this, {
      action: 'message',
      params: { 'method': 'refresh' }
    })
  })
```

### 4. 卡片尺寸自适应

form_config.json 可配置 supportDimensions 支持多种尺寸。WidgetCard 使用 `Blank()` 实现自适应布局：

```typescript
Column() {
  Row() {
    Text(this.city)
    Blank()
    Text(this.updateTime)
  }.width('100%')

  Blank()              // 自动分配中间空间
  Text(this.temperature).fontSize(36)
  Text(this.weather)
  Blank()

  Text('点击打开元服务 >').fontSize(9)
}
.width('100%')
.height('100%')
```

### 5. 配置卡片 (module.json5)

```json5
{
  "extensionAbilities": [
    {
      "name": "FormAbility",
      "srcEntry": "./ets/formability/FormAbility.ets",
      "type": "form",
      "label": "$string:FormAbility_label",
      "description": "$string:FormAbility_desc",
      "exported": true,
      "metadata": [{
        "name": "ohos.extension.form",
        "resource": "$profile:form_config"
      }]
    }
  ]
}
```

form_config.json:
```json5
{
  "forms": [{
    "name": "weatherWidget",
    "displayName": "天气预报",
    "src": "./ets/widget/pages/WidgetCard.ets",
    "uiSyntax": "arkts",
    "isDefault": true,
    "updateEnabled": true,
    "scheduledUpdateTime": "10:30",
    "defaultDimension": "2*2",
    "supportDimensions": ["2*2", "4*4"],
    "isDynamic": true
  }]
}
```

## 卡片打包模式

元服务支持两种卡片打包方式。

### 模式对比

| 特性 | 共包方式 | 独立包方式 |
|------|----------|------------|
| 元服务支持 | ✅ 支持 (API 11+) | ✅ 支持 (API 20+) |
| API 版本要求 | API 9+ | API 20+ (DevEco Studio 6.0.0 Beta3+) |
| 模块结构 | 卡片嵌入 entry/feature 模块 | 卡片独立打包为 HAR 模块 |
| 编译产物 | 同一 HAP 包 | 分为卡片包和元服务包 |
| 卡片类型 | 静态卡片 + 动态卡片 | 独立静态卡片 + 独立动态卡片 |
| 内存占用 | 较小 | 较大 |
| 设备支持 | 所有设备 | 仅 Phone 设备 |
| 依赖限制 | 无特殊限制 | library 只能依赖 HAR，不能依赖 HSP |

### 共包方式

卡片 UI 和逻辑直接嵌入 entry/feature 模块中，编译到同一个 HAP 包内。元服务 API 11+ 即可使用。

**结构：**
```
entry 模块 (HAP)
  ├── EntryAbility
  └── FormExtension
      ├── FormAbility.ets
      ├── WidgetCard.ets (UI)
      └── form_config.json
```

**module.json5：** extensionAbilities 配置在 entry 模块内。

### 独立包方式

卡片 UI 单独打包为 HAR 模块，与元服务分离部署。需要 entry 和 library 双向关联 (API 20+)。entry 包含元服务和卡片后端能力，library 包含卡片 UI 侧能力。

**entry 模块 module.json5：**

```json5
{
  "module": {
    "name": "entry",
    "type": "entry",
    "formWidgetModule": "library"  // 指向卡片 UI 所在的 library 模块
  }
}
```

**library 模块 module.json5：**

```json5
{
  "module": {
    "name": "library",
    "type": "har",
    "formExtensionModule": "entry",  // 指向关联的 entry 模块
    "deliveryWithInstall": true,
    "extensionAbilities": [{
      "name": "FormAbility",
      "srcEntry": "./ets/form/FormAbility.ets",
      "type": "form",
      "metadata": [{
        "name": "ohos.extension.form",
        "resource": "$profile:form_config"
      }]
    }]
  }
}
```

**结构：**
```
entry 模块 (HAP) — 元服务和卡片后端能力
  └── formWidgetModule → library
          │ 双向关联
library 模块 (HAR) — 卡片 UI 侧能力
  ├── formExtensionModule → entry
  └── FormExtension
      ├── FormAbility.ets
      ├── WidgetCard.ets (UI)
      └── form_config.json
```

### 独立包模式约束

| 约束 | 说明 |
|------|------|
| 双向关联必须配对 | entry 的 `formWidgetModule` 和 library 的 `formExtensionModule` 必须互相指向 |
| deliveryWithInstall | library 模块必须设置 `deliveryWithInstall: true` |
| 不能混用两种模式 | 同一模块不能同时使用共包和独立包 (错误码 00303255) |
| library 依赖限制 | library 只能依赖 HAR，不能依赖 HSP (错误码 00303256) |
| API 版本要求 | 独立包模式需要 API 20+ (错误码 00303258) |
| 版本号一致 | 独立包的元服务包和卡片包版本号需保持一致 |

## 元服务卡片限制

1. **数量限制** — 每个模块最多 16 张卡片
2. **刷新间隔** — 最小 5 分钟
3. **动画时长** — 静态卡片最大 1000ms
4. **超时限制** — FormExtensionAbility 操作必须在 10 秒内完成
5. **不支持 router 跳转其他应用** — 元服务卡片只能拉起自身元服务，不能跳转到其他应用
6. **不支持跨应用跳转** — 卡片内无法直接启动其他元服务或应用
7. **仅支持 Stage 模型** — 不支持 FA 模型

## 编译注意事项

1. **GradientDirection** — ArkUI 中不存在 `GradientDirection.BottomRight`，使用 `GradientDirection.Bottom` 替代
2. **FormInfo 无 formId** — `formProvider.getFormsInfo()` 返回的 FormInfo 不含 formId 字段，需从 `onAddForm(want)` 的 want.parameters 提取
3. **Row 无 flexWrap** — Row 组件不支持 `.flexWrap()` 属性
4. **@Local 变量名冲突** — 避免使用与内置属性同名的 @Local 变量名（如 borderRadius）

## 错误码

| 错误码 | 说明 |
|--------|------|
| 16500050 | IPC 连接错误 |
| 16500060 | 服务连接错误 |
| 16500100 | 获取配置信息失败 |
| 16501000 | 内部功能错误 |
| 16501001 | formId 不存在 |
| 16501002 | 卡片数量超过上限 |
| 16501003 | 当前元服务无权操作该卡片 |
| 16501007 | 卡片不可信 |

## 性能优化建议

1. **选择合适的刷新间隔** — 避免过于频繁刷新以减少功耗
2. **避免复杂 UI 效果** — 不要使用 GIF、Swiper 等高频动效
3. **优化图片资源** — 图片尺寸不超过设备实际显示分辨率，无透明用 JPEG
4. **按卡片大小设计信息密度** — 小卡片保持简洁，避免信息过载
5. **使用 Blank() 自适应布局** — 让卡片在 2×2 和 4×4 尺寸下都能良好展示
