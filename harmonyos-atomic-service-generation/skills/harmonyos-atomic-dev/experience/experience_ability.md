---
title: Ability Kit 元服务开发经验
type: project
date: 2026-05-20
---

# Ability Kit 元服务开发经验

## 元服务可用 API 清单

| API | 支持版本 | 说明 |
|-----|---------|------|
| Want | API 11+ | 组件间信息传递载体，支持最大 100KB 数据 |
| abilityInfo | API 11+ | UIAbility 的相关信息 |
| currentHapModuleInfo | API 11+ | 当前 HAP 模块信息 |
| config | API 11+ | 应用运行时环境变量 |
| windowStage | API 12+ | 当前 WindowStage 对象 |
| startAbility | API 11+ | 启动 UIAbility |
| startAbilityForResult | API 11+ | 启动并获取结果 |
| terminateSelfWithResult | API 11+ | 销毁自身并返回结果 |
| openAtomicService | API 12+ | 启动独立窗口的元服务 |
| openLink | API 12+ | 通过链接拉起应用/元服务 |
| AtomicServiceOptions | API 12+ | openAtomicService 的参数选项 |
| OpenLinkOptions | API 12+ | openLink 的参数选项 |

## 元服务不支持的能力

| 能力 | 说明 |
|-----|------|
| UIAbility | 元服务不支持 UIAbility 组件 |
| ExtensionAbility | 仅支持 FormExtensionAbility，不支持其他类型 |
| 启动 UIAbility 指定窗口模式 | 不支持 |
| 通过 Call 实现 UIAbility 交互 | 不支持 |
| ApplicationContext 低内存回调订阅 | 不支持 |
| createBundleContext | 不支持创建其他应用的 Context |
| createModuleContext | 不支持获取指定应用指定模块的上下文 |

## 场景调用方式

### 1. openAtomicService 拉起元服务

```typescript
const context = this.getUIContext().getHostContext() as common.UIAbilityContext
const options: AtomicServiceOptions = {
  displayId: 0,
  flags: wantConstant.Flags.FLAG_INSTALL_ON_DEMAND,
  parameters: {
    'demo.key': 'value'
  }
}
const result = await context.openAtomicService(appId, options)
```

**注意：**
- appId 由云端统一分配
- 返回 AbilityResult 包含 resultCode 和 want
- 多次调用同一元服务时，最后一个调用方返回正常结果

### 2. Want 数据传递

```typescript
const want: Want = {
  deviceId: '',
  bundleName: 'com.example.myapplication',
  abilityName: 'EntryAbility',
  moduleName: 'entry',
  parameters: {
    'keyString': 'value',
    'keyInt': 100,
    [wantConstant.Params.CONTENT_TITLE_KEY]: 'title'
  }
}
```

**注意：**
- 最大数据限制为 100KB
- 支持的数据类型：字符串、数字、布尔、对象、数组
- 使用 wantConstant.Params 常量键传递系统定义参数

### 3. openLink 链接跳转

```typescript
const context = this.getUIContext().getHostContext() as common.UIAbilityContext
const options: OpenLinkOptions = {
  appLinkingOnly: true,
  hideFailureTipDialog: false,
  parameters: { 'key': 'value' },
  completionHandler: {
    onRequestSuccess: (elementName, message) => { },
    onRequestFailure: (elementName, message) => { }
  }
}
await context.openLink(link, options, callback)
```

**注意：**
- link 必须是标准格式的 URL
- App Linking 需要目标方配置对应过滤器：
  - actions 包含 "ohos.want.action.viewData"
  - entities 包含 "entity.system.browsable"
  - uris 包含 scheme="https" 且 domainVerify=true

### 4. UIAbilityContext 属性访问

```typescript
const context = this.getUIContext().getHostContext() as common.UIAbilityContext

// 获取 AbilityInfo
const bundleName = context.abilityInfo.bundleName
const abilityName = context.abilityInfo.name

// 获取 Configuration
const language = context.config.language
const colorMode = context.config.colorMode

// 获取 WindowStage (API 12+)
const windowStage = context.windowStage
```

## 编译注意事项

1. **API 版本检查**
   - 确保 targetAPI >= 12 以使用 openAtomicService 和 openLink
   - 使用条件编译处理不同 API 版本

2. **权限配置**
   - openAtomicService 无需特殊权限
   - openLink 需要 ohos.permission.INTERNET

3. **Context 获取**
   - 在页面组件中使用 `this.getUIContext().getHostContext()`
   - 返回类型为 `common.UIAbilityContext`

## 降级处理策略

### App Linking 降级到 Deep Linking

当目标方未配置 App Linking 时，可通过设置 `appLinkingOnly: false` 降级使用 Deep Linking。

### 错误处理示例

```typescript
try {
  const result = await context.openAtomicService(appId, options)
  // 处理成功结果
} catch (err) {
  const error = err as BusinessError
  switch (error.code) {
    case 16000003:
      // 目标 ID 不存在
      break
    case 16000055:
      // 免安装超时
      break
    default:
      // 其他错误
      break
  }
}
```

## 常见错误码

| 错误码 | 说明 |
|-------|------|
| 16000001 | 指定的 Ability 不存在 |
| 16000002 | Ability 类型不正确 |
| 16000003 | 指定的 ID 不存在 |
| 16000004 | 不能启动不可见组件 |
| 16000011 | Context 不存在 |
| 16000050 | 内部错误 |
| 16000055 | 免安装超时 |
| 16200001 | 调用方已释放 |

## 元服务跳转规则

| 拉起方 | 被拉起方 | 跳转体验 |
|-------|--------|---------|
| 系统应用/元服务 | 元服务/应用 | 直接跳转 |
| 三方元服务 | 系统应用/元服务 | 直接跳转 |
| 三方元服务（非关联主体） | 每次弹窗确认 |
| 关联主体账号组 | 首次弹窗确认，30天内免弹窗 |
| 三方应用 | 系统应用/元服务 | 禁止 |

## Why

元服务的 Ability Kit 设计理念是"轻量、免安装、即点即用"。相比传统应用，元服务：

1. **简化组件模型** - 只支持 FormExtensionAbility，不支持其他类型
2. **限制跨能力调用** - 通过 startAbility 启动第三方应用受限
3. **提供专用跳转** - openAtomicService 专门用于元服务间跳转
4. **轻量化 Context** - 只提供必要的上下文信息

这些限制确保了元服务的小体积和快速启动特性。

## How to apply

1. **开发前确认**
   - 检查目标 API 是否在元服务支持列表中
   - 确认 targetAPI 版本满足要求

2. **使用专用 API**
   - 拉起元服务使用 `openAtomicService`
   - 链接跳转使用 `openLink`
   - 避免使用 `startAbility` 启动第三方应用

3. **错误处理**
   - 捕获并处理 BusinessError
   - 根据错误码提供友好的用户提示

4. **降级策略**
   - App Linking 失败可降级到 Deep Linking
   - 元服务不可用时提供替代方案