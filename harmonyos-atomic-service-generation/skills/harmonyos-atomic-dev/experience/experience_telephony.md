# Telephony Kit 元服务开发经验

## 概述

Telephony Kit 提供电话服务相关能力，包括拨打电话等。在元服务中，部分 API 受到限制，需要特别注意权限要求。

## 可用/不可用 API 清单

### 元服务支持的 API

| 模块 | API | 说明 | 权限要求 |
|------|-----|------|----------|
| `call` | `makeCall(phoneNumber)` | 跳转到拨号界面 | 无需特殊权限（API 11+） |

### 元服务不支持的 API

| 模块 | API | 限制原因 |
|------|-----|----------|
| `call` | `dial()` | 需要系统权限 `PLACE_CALL` |
| `call` | `hasCall()` | 元服务不支持 |
| `call` | `getCallState()` | 元服务不支持 |
| `call` | `hasVoiceCapability()` | 元服务不支持 |
| `call` | `isEmergencyPhoneNumber()` |  元服务不支持 |
| `call` | `formatPhoneNumber()` |  元服务不支持 |
| `call` | `formatPhoneNumberToE164()` |  元服务不支持 |
| `sms` | `sendShortMessage()` |  元服务不支持 |
| `sms` | `sendMessage()` |  元服务不支持 |
| `data` | `getCellularDataFlowType()` | 元服务不支持 |
| `data` | `getCellularDataState()` |  元服务不支持 |
| `data` | `isCellularDataEnabled()` |  元服务不支持 |
| `data` | `isCellularDataRoamingEnabled()` |  元服务不支持 |
| `observer` | `on('networkStateChange')` | 元服务不支持 |
| `observer` | `on('cellularDataConnectionStateChange')` | 元服务不支持 |
| `observer` | `on('cellularDataFlowChange')` | 元服务不支持 |
| `observer` | `on('callStateChange')` | 元服务不支持|
| `observer` | `on('simStateChange')` | 元服务不支持 |
| `observer` | `on('signalInfoChange')` | 元服务不支持 |
| `observer` | `on('iccAccountInfoChange')` | 元服务不支持 |
| `sim` | `hasSimCard(slotId)` | 元服务不支持 |
| `sim` | `isSimActive(slotId)` | 元服务不支持 |
| `sim` | `getSimState(slotId)` | 元服务不支持 |
| `sim` | `getISOCountryCodeForSim(slotId)` | 元服务不支持 |
| `sim` | `getSimOperatorNumeric(slotId)` | 元服务不支持 |
| `sim` | `getSimSpn(slotId)` | 元服务不支持 |
| `sim` | `getCardType(slotId)` | 元服务不支持 |
| `sim` | `getMaxSimCount()` | 元服务不支持 |

## 各场景核心调用方式

### 1. 拨打电话 (call.makeCall)

```typescript
import { call } from '@kit.TelephonyKit';
import { BusinessError } from '@kit.BasicServicesKit';

try {
  // 跳转到拨号界面
  await call.makeCall('13800138000');
  // 支持从 API 15 开始使用 tel: 格式
  // await call.makeCall('tel:13800138000');
} catch (err) {
  const error = err as BusinessError;
  console.error(`makeCall failed: ${error.message}`);
}
```

**特点**：
- 不需要系统权限
- 跳转到系统拨号界面，由用户确认拨打
- 支持标准电话号码和 `tel:` 格式（API 15+）

### 2. 短信发送限制

```typescript
// ❌ 元服务不支持 - 需要系统权限
import { sms } from '@kit.TelephonyKit';

// 以下接口需要 ohos.permission.SEND_MESSAGES 权限
// 该权限仅系统应用可申请
await sms.sendShortMessage(options);
```

**替代方案**：
- 使用 Push Kit 发送推送通知
- 使用应用内消息系统
- 通过服务端集成云通信服务（如华为云消息服务）

## 编译问题和解决方案

### 问题 1: 类型定义找不到

**现象**：
```
Cannot find module '@kit.TelephonyKit' or its corresponding type declarations.
```

**解决方案**：
确保使用正确的导入方式：
```typescript
import { call } from '@kit.TelephonyKit';

### 问题 2: API 不存在于模块

**现象**：
```
Property 'makeCall' does not exist on type 'typeof import("@kit.TelephonyKit")'
```

**解决方案**：
检查 API 版本要求，某些接口需要特定的 API Level：
- `call.makeCall()` 需要 API 11+
- `call.makeCall(context, phoneNumber)` 需要 API 12+
- `tel:` 格式支持需要 API 15+

## 错误码说明

### 通用错误码

| 错误码 | 说明 | 处理建议 |
|--------|------|----------|
| 201 | 权限拒绝 | 检查是否需要特殊权限 |
| 401 | 参数错误 | 检查参数类型和必填项 |
| 8300001 | 参数值无效 | 检查参数值范围 |
| 8300002 | 无法连接服务 | 稍后重试 |
| 8300003 | 系统内部错误 | 记录日志，稍后重试 |
| 8300004 | 无 SIM 卡 | 提示用户插入 SIM 卡 |
| 8300999 | 未知错误 | 记录日志，联系技术支持 |

## 最佳实践

1. **权限检查**：在使用需要权限的 API 前，先检查权限状态
2. **异步处理**：所有 Telephony API 都是异步的，使用 async/await 或 Promise 处理
3. **错误处理**：使用 try-catch 捕获所有可能的异常
4. **用户体验**：对于受限功能，在 UI 上清晰提示用户限制原因

## Demo 文件清单

| 文件 | 场景 | 说明 |
|------|------|------|
| `telephony-kit-make-call.ets` | 拨打电话 | 使用 call.makeCall() |
