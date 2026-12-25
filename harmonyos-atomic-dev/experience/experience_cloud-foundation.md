# Cloud Foundation Kit - 元服务开发经验

## 一、API 支持情况

### 1.1 云函数模块 (cloudFunction)

**完全支持元服务**

| API | 版本支持 | 说明 |
|------|-----------|------|
| `call()` | v5.0.0(12)+ | 调用云函数，支持 Promise 和 Callback 两种方式 |
| `FunctionParams` | v5.0.0(12)+ | 云函数调用参数 |
| `FunctionResult` | v5.0.0(12)+ | 云函数返回结果 |
| `LoadMode` | v5.0.0(12)+ | 函数请求加载模式 (NORMAL/PRELOAD) |

### 1.2 云数据库模块 (cloudDatabase)

**完全支持元服务**

| API | 版本支持 | 说明 |
|------|-----------|------|
| `zone()` | v5.0.0(12)+ | 初始化云数据库实例 |
| `DatabaseZone.query()` | v5.0.0(12)+ | 查询数据，支持 Promise 和 Callback |
| `DatabaseZone.upsert()` | v5.0.0(12)+ | 插入或更新数据 |
| `DatabaseZone.delete()` | v5.0.0(12)+ | 删除数据 |
| `DatabaseZone.calculateQuery()` | v5.0.0(12)+ | 聚合计算 (COUNT/SUM/AVERAGE/MAXIMUM/MINIMUM) |
| `DatabaseQuery` | v5.0.0(12)+ | 查询条件构造类 |
| `QueryCalculate` | v5.0.0(12)+ | 查询算术计算类型枚举 |
| `DatabaseObject` | v5.0.0(12)+ | 数据库数据类型基类 |
| `FieldType` | v5.0.0(12)+ | 支持的数据类型 (string/number/boolean/Uint8Array/Date) |

**版本限制：**
- `orderByRandom()` - 仅 v6.0.1(21)+ 支持在元服务中使用

### 1.3 云存储模块 (cloudStorage)

**完全支持元服务**

| API | 版本支持 | 说明 |
|------|-----------|------|
| `bucket()` | v5.0.0(12)+ | 初始化云存储实例 |
| `StorageBucket.uploadFile()` | v5.0.0(12)+ | 上传文件，返回 request.agent.Task |
| `StorageBucket.downloadFile()` | v5.0.0(12)+ | 下载文件，返回 request.agent.Task |
| `StorageBucket.getDownloadURL()` | v5.0.0(12)+ | 获取云侧文件下载地址 |
| `StorageBucket.deleteFile()` | v5.0.0(12)+ | 删除云侧文件 |
| `StorageBucket.list()` | v5.0.0(12)+ | 获取云侧文件列表 |
| `StorageBucket.getMetadata()` | v5.0.0(12)+ | 获取云侧文件元数据 |
| `StorageBucket.setMetadata()` | v5.0.0(12)+ | 设置云侧文件元数据 |

**注意事项：**
- 本地文件路径根路径为 cache 目录
- 上传/下载返回 request.agent.Task，需要手动调用 start()
- Bucket 名称格式有严格限制（小写字母、数字、'-'，长度 9-63 字符）

### 1.4 预加载模块 (cloudResPrefetch)

**完全支持元服务**

| API | 说明 |
|------|------|
| `startPrefetch()` | 启动预加载 |
| `stopPrefetch()` | 停止预加载 |
| `queryStatus()` | 查询预加载状态 |

**预加载状态值：**
- 0 - 未启动
- 1 - 运行中
- 2 - 已完成
- 3 - 已失败
- 4 - 已停止

### 1.5 公共模块 (cloudCommon)

**完全支持元服务**

| API | 说明 |
|------|------|
| `initializeGlobal()` | 初始化全局应用上下文 |

## 二、不可用 API

在元服务 (atomicService) 中，Cloud Foundation Kit 的核心 API 均从 v5.0.0(12) 开始支持，几乎所有功能都可用。

**限制说明：**
1. `orderByRandom()` 方法需要 v6.0.1(21)+ 版本
2. `FunctionParams.localUrl` 参数（本地调试）需要 v6.0.1(21)+ 版本
3. 所有 API 需要 Stage 模型
4. 所有 API 需要 `ohos.permission.INTERNET` 权限

## 三、Demo 文件清单

| 文件名 | 场景描述 |
|--------|----------|
| `cloud-foundation-kit-function.ets` | 云函数调用 |
| `cloud-foundation-kit-storage.ets` | 云存储操作 |
| `cloud-foundation-kit-database.ets` | 云数据库操作 |
| `cloud-foundation-kit-init.ets` | 初始化配置 |
| `cloud-foundation-kit-prefetch.ets` | 预加载功能 |

## 四、编译问题与解决方案

### 4.1 遇到的编译错误

**错误类型：**
1. 模块解析错误 (00305015 Rollup Error)
   - 原因：Index.ets 中 import 路径不正确
   - 错误路径：`../account-kit/account-kit-login`
   - 实际路径：`../account/account-kit-login`

2. ArkTS 编译器类型错误 (10605008/10605087)
   - 原因：`catch` 子句中不允许类型注解
   - 错误示例：`catch (err: BusinessError)`

3. ArkTS 编译器对象字面量类型错误 (10605038)
   - 原因：对象字面量必须对应到显式声明的类或接口
   - 错误示例：`JSON.stringify({ success: true, ... }, null, 2)`

### 4.2 解决方案

**问题 1：模块路径错误**
- 解决方案：已修正 import 路径（已在编译过程中处理）

**问题 2：catch 类型注解**
- 解决方案：移除 `: BusinessError` 类型注解
- 修改后：`catch (err)`

**问题 3：对象字面量类型**
- 解决方案：
  1. 定义结果类型接口 `OperationResult`
  2. 将结果对象赋值给类型化变量
  3. 使用类型化变量调用 `JSON.stringify`

示例：
```typescript
interface OperationResult {
  success: boolean;
  code?: number;
  message: string;
  timestamp?: string;
  data?: Object;
}

// 修改前
this.result = JSON.stringify({
  success: true,
  code: result.code
}, null, 2);

// 修改后
const result: OperationResult = {
  success: true,
  code: result.code
};
this.result = JSON.stringify(result, null, 2);
```

## 五、核心调用方式和参数说明

### 5.1 云函数调用

```typescript
import { cloudFunction } from '@kit.CloudFoundationKit';

// 基本调用
const result = await cloudFunction.call({
  name: 'function-name',        // 必填：云函数名称
  version: '$latest',            // 可选：版本号，默认 '$latest'
  timeout: 10000,               // 可选：超时时间（毫秒），默认 70000
  data: { ... },                // 可选：请求体数据
  loadMode: cloudFunction.LoadMode.NORMAL  // 可选：NORMAL 或 PRELOAD
});
```

### 5.2 云数据库操作

```typescript
import { cloudDatabase } from '@kit.CloudFoundationKit';

// 初始化数据库实例
const databaseZone = cloudDatabase.zone('zone-name');

// 查询数据
const condition = new cloudDatabase.DatabaseQuery(DataClass);
condition.equalTo('field', 'value');
const results = await databaseZone.query(condition);

// 插入/更新数据
const data = new DataClass();
data.field = 'value';
await databaseZone.upsert(data);

// 删除数据
await databaseZone.delete([data]);

// 聚合计算
const count = await databaseZone.calculateQuery(
  condition,
  'field',
  cloudDatabase.QueryCalculate.COUNT
);
```

### 5.3 云存储操作

```typescript
import { cloudStorage } from '@kit.CloudFoundationKit';
import { common } from '@kit.AbilityKit';

// 初始化存储实例
const bucket = cloudStorage.bucket();  // 使用默认 bucket
const customBucket = cloudStorage.bucket('bucket-name');

// 上传文件
const context = getContext(this) as common.UIAbilityContext;
const task = await bucket.uploadFile(context, {
  localPath: context.cacheDir + '/file.txt',  // 本地路径，根目录为 cache
  cloudPath: 'path/file.txt',                // 云侧路径
  metadata: { ... }                             // 可选：元数据
  mode: request.agent.Mode.BACKGROUND,        // 可选：后台/前台任务
  network: request.agent.Network.ANY           // 可选：网络类型
});

// 任务事件监听
task.on('progress', (progress) => { /* 进度 */ });
task.on('completed', () => { /* 完成 */ });
task.on('failed', (err) => { /* 失败 */ });
task.start((err) => { /* 启动任务 */ });
```

## 六、最佳实践建议

### 6.1 初始化配置
- 在应用启动时调用 `cloudCommon.initializeGlobal()`
- 在 HarmonyOS 开发者中心提前创建和配置相关服务
- 确保项目配置文件中包含必要的权限声明

### 6.2 错误处理
- 所有 API 调用都应使用 try-catch 包裹
- 捕获 `BusinessError` 类型的错误
- 根据错误码向用户展示友好的错误信息

### 6.3 性能优化
- 使用预加载模式 (`LoadMode.PRELOAD`) 提升云函数响应速度
- 合理设置超时时间，避免长时间等待
- 使用 `limit()` 方法限制查询结果数量

### 6.4 类型安全
- 使用 `@ComponentV2` 和 `@Local` 装饰器管理状态
- 避免使用 `any` 类型，使用显式类型注解
- 为复杂数据结构定义接口

## 七、总结

Cloud Foundation Kit 在元服务中的支持情况非常完善，主要 API 都从 v5.0.0(12) 版本开始支持。开发者可以：
- 使用云函数进行服务端计算
- 使用云数据库进行数据存储和查询
- 使用云存储进行文件管理
- 使用预加载功能优化性能

仅有少量高级功能（如 `orderByRandom()`）需要更高版本 (v6.0.1(21)+)。
