# Background Task Kit 开发经验

## 一、元服务 API 兼容性清单

### 可用 API

| API | 模块 | API 版本 | 说明 | 备注 |
|-----|------|---------|------|------|
| `startBackgroundRunning()` | `@kit.BackgroundTasksKit` | API 12+ | 申请长时任务 | 仅支持 audioPlayback 类型 |
| `stopBackgroundRunning()` | `@kit.BackgroundTasksKit` | API 12+ | 取消长时任务 | 支持取消指定长时任务 |

### 不可用/受限 API

| API | 模块 | 说明 | 原因 |
|-----|------|------|------|
| `backgroundTaskManager` | `@ohos.backgroundTaskManager` | 整个模块 | 元服务不支持，导入即报错 |
| `requestSuspendDelay()` | `@kit.BackgroundTasksKit` | 短时后台延迟任务 | 元服务不支持 |
| `cancelSuspendDelay()` | `@kit.BackgroundTasksKit` | 取消短时延迟 | 元服务不支持 |
| `getRemainingDelayTime()` | `@kit.BackgroundTasksKit` | 查询短时任务剩余配额 | 元服务不支持 |
| `delaySuspend()` | `@kit.BackgroundTasksKit` | 延时任务 | 元服务不支持 |
| `reminderAgentManager` | `@ohos.reminderAgentManager` | 后台代理提醒 | 元服务不可用 |

### 模块导入限制

```typescript
// ❌ 旧版导入方式在元服务中不可用
// 会报错：This API is not supported in atomic service
import backgroundTaskManager from '@ohos.backgroundTaskManager'

// ✅ 正确的 Kit 导入方式在元服务中可用
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
```

**关键区别**：
- `@ohos.backgroundTaskManager` 是旧版模块导入方式，元服务不支持
- `@kit.BackgroundTasksKit` 是新版 Kit 导入方式，元服务支持长时任务 API

### 长时任务模式可用性

| 模式 | 配置项 | 元服务可用性 |
|------|--------|-------------|
| 音频播放 | audioPlayback | 可用 ✅ (仅此类型) |
| 数据传输 | dataTransfer | 不可用 ❌ |
| 音频录制 | audioRecording | 不可用 ❌ |
| 定位导航 | location | 不可用 ❌ |
| 蓝牙相关 | bluetoothInteraction | 不可用 ❌ |
| 多设备互联 | multiDeviceConnection | 不可用 ❌ |
| WiFi 交互 | wifiInteraction | 不可用 ❌ |
| 屏幕常亮 | screenOn | 不可用 ❌ |

## 二、核心调用方式

### 长时任务（音频播放）调用方式

```typescript
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
import { wantAgent } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

// 1. 创建 WantAgent
const wantAgentInfo: wantAgent.WantAgentInfo = {
  wants: [
    {
      bundleName: context.applicationInfo.name,
      abilityName: context.abilityInfo.name
    }
  ],
  actionType: wantAgent.OperationType.START_ABILITY,
  requestCode: 0,
  wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
}

const wantAgentObj: object = await wantAgent.getWantAgent(wantAgentInfo)

// 2. 申请后台长时任务（仅 audioPlayback）
const bgModes: string[] = ["audioPlayback"]
const res = await backgroundTaskManager.startBackgroundRunning(
  context,
  bgModes,
  wantAgentObj as object
)
console.log(`通知ID: ${res.notificationId}`)

// 3. 停止后台长时任务
await backgroundTaskManager.stopBackgroundRunning(context)
```

### 关键参数说明

| 参数 | 类型 | 说明 |
|------|------|------|
| `context` | Context | UIAbility 上下文，必须通过 `getUIContext().getHostContext()` 获取 |
| `bgModes` | string[] | 长时任务类型数组，元服务中只能包含 `"audioPlayback"` |
| `wantAgentObj` | object | WantAgent 对象，用于指定点击通知后的跳转行为 |

## 三、编译问题与解决方案

### 问题 1：旧版模块导入报错

```
Error: This API is not supported in atomic service
```

**原因**：使用了旧版导入方式 `import backgroundTaskManager from '@ohos.backgroundTaskManager'`

**解决方案**：使用 Kit 导入方式
```typescript
// ❌ 错误方式
import backgroundTaskManager from '@ohos.backgroundTaskManager'

// ✅ 正确方式
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
```

### 问题 2：设备兼容性警告

```
WARN: The system capacity of this api 'backgroundTaskManager' is not supported on all devices
```

**原因**：backgroundTaskManager API 不是所有 HarmonyOS 设备都支持。

**解决方案**：这是正常的警告，不影响编译和运行。元服务从 API 12 开始支持此能力。

### 问题 3：WantAgent 类型问题

**现象**：TypeScript 类型检查报错，提示 `wantAgentObj` 类型不匹配。

**原因**：在元服务中，`getWantAgent()` 返回的类型需要作为 `object` 类型处理。

**解决方案**：
```typescript
// 在元服务中使用类型断言
const wantAgentObj: object = await wantAgent.getWantAgent(wantAgentInfo)

// 在调用 startBackgroundRunning 时使用 object 类型
await backgroundTaskManager.startBackgroundRunning(context, bgModes, wantAgentObj as object)
```

### 问题 4：权限配置问题

**现象**：启动长时任务时返回错误码 201 (Permission denied)。

**原因**：缺少 `ohos.permission.KEEP_BACKGROUND_RUNNING` 权限或 `backgroundModes` 配置。

**解决方案**：
1. 在 `module.json5` 中声明权限：
```json5
"requestPermissions": [
  {
    "name": "ohos.permission.KEEP_BACKGROUND_RUNNING",
    "reason": "$string:background_running_reason",
    "usedScene": {
      "abilities": ["EntryAbility"],
      "when": "inuse"
    }
  }
]
```

2. 在 `module.json5` 的 `abilities` 中声明 `backgroundModes`：
```json5
"backgroundModes": ["audioPlayback"]
```

## 四、降级处理策略

### 1. 短时任务场景降级

**场景**：需要在后台执行短暂操作（如文件保存、数据同步）。

**降级策略**：
- 无法使用短时任务 API（`requestSuspendDelay` 等）
- 建议将后台操作前移到前台完成
- 或使用长时任务的 audioPlayback 模式（需播放音频）

### 2. 长时任务场景限制

**场景**：需要在后台长时间运行，但非音频播放场景（如位置上报、数据上传）。

**降级策略**：
- 元服务仅支持 audioPlayback 类型长时任务
- 位置上报场景：考虑使用 foreground 服务或在前台完成
- 数据上传场景：使用系统托管的上传下载 API

### 3. 后台提醒场景降级

**场景**：需要在后台定时提醒用户。

**降级策略**：
- 元服务不支持 `reminderAgentManager`
- 使用 Push Kit 的服务端推送通知替代
- 或使用本地定时器（需保证应用在前台）

### 4. 嵌入式 UIAbility 限制

**约束**：元服务开发不支持嵌入式 UIAbility。

**影响**：长时任务相关 UI 不能在嵌入式 UIAbility 中实现。

**解决方案**：确保长时任务申请逻辑在主 UIAbility 中执行。

## 五、最佳实践

### 1. 使用正确的导入方式

```typescript
// ✅ 使用 Kit 导入方式
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'

// ❌ 不要使用旧版模块导入
// import backgroundTaskManager from '@ohos.backgroundTaskManager'
```

### 2. 及时停止长时任务

```typescript
// 用户切换到其他页面或暂停播放时，及时停止长时任务
onWillDisappear() {
  this.stopBackgroundRunning()
}
```

### 3. 监听任务取消事件

```typescript
// 从 API 15 开始支持监听长时任务取消
backgroundTaskManager.on("continuousTaskCancel", (info) => {
  console.info(`长时任务取消: ${info.id}, 原因: ${info.reason}`)
})
```

### 4. 正确处理通知

- 申请长时任务后会自动显示通知栏消息
- 通知会包含 `notificationId`，可用于更新通知内容
- 用户删除通知栏消息时，系统会自动停止长时任务

### 5. 配额管理

- 长时任务没有明确的配额限制，但受系统资源管控
- 系统会检测业务真实性，不满足条件时可能终止任务
- 仅在实际执行音频播放时申请长时任务

## 六、注意事项

1. **导入方式**：必须使用 Kit 导入方式 `import { backgroundTaskManager } from '@kit.BackgroundTasksKit'`，不可使用旧版模块导入 `import backgroundTaskManager from '@ohos.backgroundTaskManager'`。
2. **API 版本要求**：元服务从 API 12 开始支持长时任务 API。
3. **类型限制**：仅支持 `audioPlayback` 类型，不支持其他长时任务模式。
4. **权限必需**：必须申请 `ohos.permission.KEEP_BACKGROUND_RUNNING` 权限。
5. **配置必需**：必须在 `module.json5` 的 `backgroundModes` 中声明 `audioPlayback`。
6. **上下文获取**：必须使用 `getUIContext().getHostContext()` 获取 UIAbility 上下文。
7. **嵌入式 UIAbility**：元服务不支持嵌入式 UIAbility，长时任务申请需在主 UIAbility 中执行。
8. **WantAgent 类型**：元服务中 WantAgent 对象需作为 `object` 类型处理。

---

*更新日期: 2026-05-21*