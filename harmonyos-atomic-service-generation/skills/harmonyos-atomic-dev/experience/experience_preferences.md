# Preferences 首选项开发经验

## 概述

Preferences 是 HarmonyOS 元服务中用于持久化轻量级数据的 Key-Value 存储组件，从 API version 11 开始支持在元服务中使用。

## 可用 API 清单（元服务支持）

### Preferences 全局方法

| API | 支持状态 | API 版本 | 说明 |
|-----|---------|----------|------|
| `preferences.getPreferences(context, name)` | ✅ 支持 | API 11 | 获取 Preferences 实例 |
| `preferences.getPreferences(context, options)` | ✅ 支持 | API 11 | 使用 Options 配置获取 |
| `preferences.getPreferencesSync(context, options)` | ✅ 支持 | API 11 | 同步获取实例 |
| `preferences.deletePreferences(context, name)` | ✅ 支持 | API 11 | 删除实例和持久化文件 |
| `preferences.deletePreferences(context, options)` | ✅ 支持 | API 11 | 使用 Options 配置删除 |
| `preferences.removePreferencesFromCache(context, name)` | ✅ 支持 | API 11 | 从缓存移除实例 |
| `preferences.removePreferencesFromCache(context, options)` | ✅ 支持 | API 11 | 使用 Options 配置移除缓存 |
| `preferences.removePreferencesFromCacheSync(context, name)` | ✅ 支持 | API 11 | 同步移除缓存 |
| `preferences.removePreferencesFromCacheSync(context, options)` | ✅ 支持 | API 11 | 使用 Options 同步移除缓存 |
| `preferences.isStorageTypeSupported(type)` | ⚠️ 部分支持 | API 18 | 检测存储模式支持，GSKV 在元服务中支持取决于系统版本 |
| `preferences.StorageType` | ⚠️ 部分支持 | API 18 | XML 默认支持，GSKV 取决于系统版本 |

### Preferences 实例方法

| API | 支持状态 | API 版本 | 说明 |
|-----|---------|----------|------|
| `get(key, defValue)` | ✅ 支持 | API 11 | 异步读取 |
| `getSync(key, defValue)` | ✅ 支持 | API 11 | 同步读取 |
| `put(key, value)` | ✅ 支持 | API 11 | 异步写入 |
| `putSync(key, value)` | ✅ 支持 | API 11 | 同步写入 |
| `has(key)` | ✅ 支持 | API 11 | 异步检查键存在 |
| `hasSync(key)` | ✅ 支持 | API 11 | 同步检查键存在 |
| `delete(key)` | ✅ 支持 | API 11 | 异步删除键 |
| `deleteSync(key)` | ✅ 支持 | API 11 | 同步删除键 |
| `clear()` | ✅ 支持 | API 11 | 异步清空所有数据 |
| `clearSync()` | ✅ 支持 | API 11 | 同步清空所有数据 |
| `flush()` | ✅ 支持 | API 11 | 异步落盘 |
| `flushSync()` | ✅ 支持 | API 14 | 同步落盘 |
| `getAll()` | ✅ 支持 | API 11 | 异步获取所有键值 |
| `getAllSync()` | ✅ 支持 | API 11 | 同步获取所有键值 |
| `on('change', callback)` | ✅ 支持 | API 11 | 订阅所有数据变更 |
| `off('change', callback)` | ✅ 支持 | API 11 | 取消变更订阅 |
| `on('dataChange', keys, callback)` | ✅ 支持 | API 12 | 精确订阅指定键 |
| `off('dataChange', keys, callback)` | ✅ 支持 | API 12 | 取消精确订阅 |
| `on('multiProcessChange', callback)` | ⚠️ 不推荐 | API 11 | 多进程变更，元服务不支持多进程 |
| `off('multiProcessChange', callback)` | ⚠️ 不推荐 | API 11 | 取消多进程订阅 |

### 支持的值类型 (ValueType)

| 类型 | 支持状态 | 说明 |
|------|---------|------|
| `number` | ✅ 支持 | 数字 |
| `string` | ✅ 支持 | 字符串 |
| `boolean` | ✅ 支持 | 布尔值 |
| `Array<number>` | ✅ 支持 | 数字数组 |
| `Array<string>` | ✅ 支持 | 字符串数组 |
| `Array<boolean>` | ✅ 支持 | 布尔数组 |
| `Uint8Array` | ✅ 支持 | 8位无符号整型数组 |
| `object` | ✅ 支持 | 对象 |
| `bigint` | ✅ 支持 | 任意精度整数 |

### Options 配置

| 参数 | 支持状态 | 说明 |
|------|---------|------|
| `name` | ✅ 支持 | Preferences 实例名称 |
| `dataGroupId` | ⚠️ 限制 | 仅 Stage 模式，元服务中不支持跨应用共享 |
| `storageType` | ⚠️ 部分支持 | XML 默认支持，GSKV 取决于系统版本 (API 18+) |

## 不支持的能力

### dataGroupId 跨应用数据共享

- **原因**: 元服务不支持跨应用数据共享场景
- **影响**: Options.dataGroupId 参数在元服务中无效
- **替代方案**: 使用其他持久化方案如分布式数据存储

### 多进程操作 (multiProcessChange)

- **原因**: 元服务是单进程架构
- **影响**: `on('multiProcessChange')` 无法使用
- **说明**: 即使订阅也不会触发

### GSKV 存储模式限制

- **限制**: GSKV 存储模式从 API 18 开始支持
- **检测**: 使用 `isStorageTypeSupported` 检查是否支持
- **默认**: 元服务中默认使用 XML 存储模式

## 各场景核心调用方式

### 1. 基础读写场景

```typescript
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'

// 获取 Preferences 实例
let context = this.getUIContext().getHostContext() as common.UIAbilityContext
let store = preferences.getPreferencesSync(context, { name: 'myStore' })

// 写入数据
store.putSync('key', 'value')
store.flushSync()  // XML 模式必须落盘

// 读取数据
let value = store.getSync('key', 'default')

// 删除数据
store.deleteSync('key')
store.flushSync()

// 检查键是否存在
let hasKey = store.hasSync('key')
```

### 2. 批量操作场景

```typescript
// 获取所有键值对
let allData = store.getAllSync()

// 批量写入
store.putSync('key1', 'value1')
store.putSync('key2', 'value2')
store.flushSync()

// 清空所有数据
store.clearSync()
store.flushSync()
```

### 3. 数组类型操作

```typescript
// 字符串数组
let stringArray: string[] = ['a', 'b', 'c']
store.putSync('strings', stringArray)

// 数字数组
let numArray: number[] = [1, 2, 3]
store.putSync('numbers', numArray)

// 布尔数组
let boolArray: boolean[] = [true, false]
store.putSync('flags', boolArray)
```

### 4. 数据变更监听

```typescript
// 订阅所有数据变更
let observer = (key: string) => {
  console.log(`Key ${key} changed`)
}
store.on('change', observer)

// 精确订阅指定键
let keys = ['name', 'age']
let dataObserver = (data: Record<string, preferences.ValueType>) => {
  console.log('Changed data:', data)
}
store.on('dataChange', keys, dataObserver)

// 取消订阅
store.off('change', observer)
store.off('dataChange', keys, dataObserver)
```

### 5. 缓存管理

```typescript
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'

// 将缓存数据落盘（XML 模式必需）
store.flushSync()

// 从缓存移除实例（保留持久化文件）
preferences.removePreferencesFromCacheSync(context, 'myStore')

// 删除实例和持久化文件
await preferences.deletePreferences(context, 'myStore')

// 推荐：进程退出时手动调用移除缓存
// 这样可以将数据缓存页写入磁盘，减少下次启动耗时
```

### 6. 存储模式使用

```typescript
// 检查存储模式支持
let xmlSupported = preferences.isStorageTypeSupported(preferences.StorageType.XML)
let gskvSupported = preferences.isStorageTypeSupported(preferences.StorageType.GSKV)

// 使用 XML 模式（默认）
let xmlStore = preferences.getPreferencesSync(context, {
  name: 'xml_store',
  storageType: preferences.StorageType.XML
})
// XML 模式必须 flush 落盘
xmlStore.flushSync()

// 使用 GSKV 模式（API 18+，取决于系统支持）
if (gskvSupported) {
  let gskvStore = preferences.getPreferencesSync(context, {
    name: 'gskv_store',
    storageType: preferences.StorageType.GSKV
  })
  // GSKV 模式实时落盘，无需 flush
}
```

## XML vs GSKV 存储模式对比

| 特性 | XML 模式 | GSKV 模式 |
|------|----------|------------|
| 存储格式 | XML 文件 | GSKV 数据库 |
| 落盘方式 | 需手动 flush | 实时落盘，无需 flush |
| 读取速度 | 较快 | 取决于数据量 |
| 写入速度 | 较快 | 取决于数据量 |
| 适用场景 | 少量数据、简单配置 | 频繁读写、大量数据 |
| API 支持 | API 11+ | API 18+（部分元服务可能不支持） |
| 进程退出优化 | 推荐 removePreferencesFromCache | 推荐 removePreferencesFromCache |

## 重要注意事项

### 1. 数据落盘

- **XML 模式**: 必须调用 `flush()` 或 `flushSync()` 才能将数据写入持久化文件
- **GSKV 模式**: 实时落盘，无需手动 flush
- **建议**: 即使在 GSKV 模式下，进程退出时也调用 `removePreferencesFromCache` 优化

### 2. 缓存与持久化

- `putSync` 写入到内存缓存
- 数据修改后，同一个 Preferences 实例读取的是缓存中的数据
- 需要持久化后才保证进程重启后数据可用
- `removePreferencesFromCache` 后需要重新 `getPreferences` 获取新实例

### 3. 并发安全

- Preferences 不保证进程并发安全
- 元服务是单进程，不存在进程间并发问题
- 但需要注意多个组件同时操作同一个 Preferences 实例时的数据一致性

### 4. 监听器触发时机

- 监听器在 `flush` 执行后触发
- `removePreferencesFromCache` 或 `deletePreferences` 会自动取消订阅
- 重新 `getPreferences` 后需要重新订阅

### 5. 存储限制

- Key 最大长度: 1024 字节
- Value 最大长度: 16MB
- Preferences 实例名称长度: 1-255 字节
- 名称不能包含 '/' 且不能以 '/' 结尾

### 6. 错误码处理

常见错误码：
- `401`: 参数错误（参数未指定、类型错误、验证失败）
- `15500000`: 内部错误
- `15500010`: 删除持久化文件失败
- `801`: 能力不支持（如 GSKV 模式未支持）
- `15501001`: 仅在 Stage 模式支持
- `15501002`: 无效的 dataGroupId

## Demo 文件清单

| 文件 | 场景 |
|------|------|
| `basic-operations.ets` | 基础读写、检查、删除操作 |
| `batch-operations.ets` | getAll、clear、数组类型操作 |
| `change-listener.ets` | 数据变更监听订阅 |
| `cache-manage.ets` | 缓存管理和落盘操作 |
| `storage-mode.ets` | XML/GSKV 存储模式差异演示 |

## 降级处理策略

### GSKV 模式不支持时的降级

```typescript
// 检测 GSKV 是否支持
let gskvSupported = preferences.isStorageTypeSupported(preferences.StorageType.GSKV)

if (gskvSupported) {
  // 使用 GSKV 模式（实时落盘）
  let store = preferences.getPreferencesSync(context, {
    name: 'myStore',
    storageType: preferences.StorageType.GSKV
  })
} else {
  // 降级到 XML 模式（需手动 flush）
  let store = preferences.getPreferencesSync(context, {
    name: 'myStore',
    storageType: preferences.StorageType.XML
  })
}
```

### 异步 API 降级为同步

```typescript
// 优先使用同步 API（更简单，无需处理 Promise）
try {
  let value = store.getSync('key', 'default')
} catch (error) {
  // 如果同步方法失败，降级为异步
  store.get('key', 'default').then((value) => {
    // 处理结果
  }).catch((err) => {
    // 处理错误
  })
}
```

## 编译说明

项目需要使用完整的 HarmonyOS 开发环境编译，由于当前测试环境缺少 hvigorw 脚本，建议在实际开发环境中使用以下命令验证：

```bash
cd /path/to/skillgo
hvigorw --no-daemon -p product=default -p module=entry@default assembleHap --analyze=normal --parallel --incremental
```

代码已经按照元服务 API 要求编写，使用 `@ComponentV2` 状态管理，包含完整的错误处理和 UI 提示。
