# Basic Services Kit 元服务开发经验

## 一、API 兼容性清单

### 1.1 支持的 API（元服务）

| API | 说明 | 支持版本 | 注意事项 |
|-----|------|----------|----------|
| `@kit.BasicServicesKit.pasteboard` | 剪贴板服务 | API 11+ | 支持文本、HTML、URI、PixelMap 等内容类型 |
| `@kit.BasicServicesKit.zlib` | 压缩与解压 | API 11+ | 支持文件和缓冲区压缩解压 |

### 1.2 不支持的 API（元服务）

| API | 说明 | 原因 |
|-----|------|------|
| `@ohos.ipc` | IPC 基础模块 | 系统级能力 |
| `@ohos.worker` | Worker 线程模块 | 系统级能力 |
| `@ohos.taskpool` | 任务池模块 | 系统级能力 |
| `@ohos.account.osAccount` | 操作系统账户管理 | Account Kit 独立 Kit |
| `@ohos.usbManager` | USB 设备管理 | 企业级应用能力 |
| `@ohos.update` | 系统升级 | 系统级能力 |
| `@ohos.print` | 打印服务 | 系统级能力 |
| `@ohos.request` | 上传下载 | `createDownloadTask` 不存在 |
| `@kit.BasicServicesKit.runningLock` | 运行锁/电源管理 | 元服务不支持 |

### 1.3 部分功能限制

| 功能 | 支持情况 | 限制 |
|------|----------|------|
| `pasteboard.clear()` | 不支持 | 元服务不支持清空剪贴板 |
| `zlib.compressFile` 路径 | API 13+ 不允许 `../` | 防止路径穿越攻击 |
| `zlib.CompressLevel` | 仅默认值可用 | 部分枚举值在元服务中不可用 |

## 二、为什么只创建 3 个 Demo

Basic Services Kit 文档中列出了 10 个功能模块，但实际上：

1. **分类问题**：部分模块不属于 Basic Services Kit：
   - IPC Kit、Account Kit、Update Service 等是独立 Kit

2. **系统级能力**：不支持元服务：
   - IPC、USB、打印、系统升级等

3. **验证结果**：经过实际编译验证：
   - ✅ `pasteboard` - 剪贴板服务（支持，但 `clear()` 不支持）
   - ✅ `zlib` - 压缩解压（支持，但部分枚举值不可用）
   - ❌ `runningLock` - 编译失败，元服务不支持
   - ❌ `request` - `createDownloadTask` 不存在，元服务不支持
   - `unsupported.ets` - 汇总说明不支持的模块

## 三、核心调用方式和参数说明

### 3.1 剪贴板服务

#### 复制文本

```typescript
import { pasteboard } from '@kit.BasicServicesKit'

let pasteData = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text)
let systemPasteboard = pasteboard.getSystemPasteboard()
await systemPasteboard.setData(pasteData)
```

#### 粘贴文本

```typescript
let systemPasteboard = pasteboard.getSystemPasteboard()
let pasteData = await systemPasteboard.getData()
if (pasteData) {
  let text = pasteData.getPrimaryText()
}
```

**注意事项**：
- 不支持 `clear()` 方法
- 需检查剪贴板是否有内容
- 建议使用 `getPrimaryText()` 获取文本内容

### 3.2 压缩与解压

#### 文件压缩

```typescript
import { zlib, BusinessError } from '@kit.BasicServicesKit'

let options: zlib.Options = {
  level: zlib.CompressLevel.COMPRESS_LEVEL_DEFAULT_COMPRESSION,
  memLevel: zlib.MemLevel.MEM_LEVEL_DEFAULT,
  strategy: zlib.CompressStrategy.COMPRESS_STRATEGY_DEFAULT_STRATEGY
}
await zlib.compressFile(inFile, outFile, options)
```

#### 文件解压

```typescript
await zlib.decompressFile(inFile, outFile, options)
```

#### 缓冲区压缩

```typescript
let zip = zlib.createZipSync()
let maxDestLen = await zip.compressBound(srcLen)
let destBuf = new ArrayBuffer(maxDestLen)
let result = await zip.compress(destBuf, srcBuf, srcLen)
// result.destLen 为压缩后的长度
```

**注意事项**：
- 压缩路径需在应用沙箱内
- 使用默认压缩级别以避免枚举值错误
- API 13+ 路径不允许包含 `../`

## 四、编译过程中的问题和解决方案

### 4.1 `CompressLevel` 枚举值错误

**问题**：`Property 'COMPRESS_LEVEL_LOW_COMPRESSION' does not exist`

**原因**：部分 `CompressLevel` 枚举值在元服务中不可用或名称不同

**解决方案**：使用 `COMPRESS_LEVEL_DEFAULT_COMPRESSION` 替代其他级别

```typescript
// 错误写法
level: zlib.CompressLevel.COMPRESS_LEVEL_LOW_COMPRESSION

// 正确写法
level: zlib.CompressLevel.COMPRESS_LEVEL_DEFAULT_COMPRESSION
```

### 4.2 `clear()` 方法不支持

**问题**：`'clear' can't support atomicservice application`

**原因**：`pasteboard.clear()` 不支持元服务

**解决方案**：移除清空剪贴板功能

### 4.3 `runningLock` 不支持

**问题**：`'runningLock' can't support atomicservice application`

**原因**：`runningLock` 不支持元服务，即使文档标明 API 11+ 支持

**解决方案**：在 unsupported demo 中说明不支持，不创建相关 demo

### 4.4 `request.createDownloadTask` 不存在

**问题**：`Property 'createDownloadTask' does not exist on type 'typeof request'`

**原因**：`@ohos.request` 模块的上传下载功能不支持元服务

**解决方案**：在 unsupported demo 中说明不支持

### 4.5 路径穿越限制

**问题**：API 13+ 路径不允许包含 `../`

**原因**：安全限制，防止路径穿越攻击

**解决方案**：使用应用沙箱内的相对路径或通过 `context.filesDir` 获取路径

```typescript
let filesDir = context.filesDir
let testFilePath = `${filesDir}/test_data.txt`
```

### 4.6 解压文件路径错误（90002）

**问题**：解压时报错 `[900002] The input destination file is invalid`

**原因**：
1. `zlib.decompressFile()` 的 `outFile` 参数应该是一个**目录路径**，而不是文件路径
2. 解压目录必须存在，否则会报错

**错误写法**：
```typescript
let decompressedPath = `${filesDir}/test_data_decompressed.txt`  // ❌ 文件路径
await zlib.decompressFile(inFile, decompressedPath, options)
```

**正确写法**：
```typescript
import { fileIo as fs } from '@kit.CoreFileKit'

let decompressedDir = `${filesDir}/decompressed`

// 创建解压目录
if (!fs.accessSync(decompressedDir)) {
  fs.mkdirSync(decompressedDir)
}

await zlib.decompressFile(inFile, decompressedDir, options)
```

**说明**：解压后的文件会自动放在指定目录下，保持原始文件名

## 五、降级处理策略

### 5.1 运行锁降级

由于 `runningLock` 不支持元服务，不需要降级策略。该功能完全不可用。

### 5.2 上传下载降级

由于 `request.createDownloadTask` 不存在，上传下载功能完全不可用。如需下载功能，可使用 `@ohos.net.http` 模块自行实现。

### 5.3 剪贴板清空功能降级

由于 `clear()` 不支持，移除该功能按钮。

### 5.4 压缩级别选择降级

由于部分 `CompressLevel` 枚举值不可用，移除压缩级别滑块，固定使用默认压缩级别。

## 六、开发建议

1. **优先通过编译验证**：文档中的支持情况可能不准确，必须通过实际编译验证
2. **使用默认配置**：对于枚举值和选项，优先使用默认值以避免兼容性问题
3. **沙箱路径管理**：文件操作使用 `context.filesDir` 等沙箱路径，避免硬编码
4. **错误处理**：所有 API 调用都应包含 try-catch 和 BusinessError 处理
5. **真机测试**：剪贴板等功能需要真机测试，模拟器可能存在限制

## 七、权限配置

### 7.1 剪贴板权限

剪贴板权限需要在 `module.json5` 中声明，否则会产生 `<ArkTSCheck>` 警告。

#### 权限类型

| 权限 | 级别 | 说明 |
|------|------|------|
| `ohos.permission.READ_PASTEBOARD` | normal | 读取剪贴板（需用户授权） |
| 写入剪贴板 | - | 不需要单独权限声明 |

**注意**：写入剪贴板不需要声明 `WRITE_PASTEBOARD` 权限，该权限不存在。

#### module.json5 配置

```json5
"requestPermissions": [
  {
    "name": "ohos.permission.READ_PASTEBOARD",
    "reason": "$string:pasteboard_reason",
    "usedScene": {
      "abilities": ["EntryAbility"],
      "when": "inuse"
    }
  }
]
```

#### string.json 配置

在 `entry/src/main/resources/base/element/string.json` 中添加权限说明：

```json5
{
  "string": [
    {
      "name": "pasteboard_reason",
      "value": "Used for copy and paste functionality"
    }
  ]
}
```

**注意**：
- 只有 `READ_PASTEBOARD` 需要在 `module.json5` 中声明
- `reason` 引用字符串资源，不能直接写文本
- `usedScene.abilities` 必须包含实际存在的 Ability 名称
- 缺少 `reason` 或 `usedScene` 会导致 module.json5 解析错误