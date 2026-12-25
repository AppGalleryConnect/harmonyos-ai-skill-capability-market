# Universal Keystore Kit 元服务开发经验

## 概述

Universal Keystore Kit（密钥管理服务，HUKS）从 API 12 开始支持元服务，提供密钥的全生命周期管理能力，包括密钥生成、导入、使用和删除等操作。

---

## 可用/不可用 API 清单

### 元服务支持的 API（API 12+）

| API | 说明 | 支持情况 |
|-----|------|---------|
| `huks.generateKeyItem()` | 生成密钥 | ✅ 支持 |
| `huks.importKeyItem()` | 导入明文密钥 | ✅ 支持 |
| `huks.initSession()` | 初始化密钥会话 | ✅ 支持 |
| `huks.finishSession()` | 结束密钥会话 | ✅ 支持 |
| `huks.updateSession()` | 更新会话数据（分块） | ✅ 支持 |
| `huks.abortSession()` | 中止密钥会话 | ✅ 支持 |
| `huks.deleteKeyItem()` | 删除密钥 | ✅ 支持 |
| `huks.getKeyItemProperties()` | 获取密钥属性 | ✅ 支持 |
| `huks.exportKeyItem()` | 导出公钥 | ✅ 支持 |
| `huks.isKeyItemExist()` | 检查密钥是否存在 | ⚠️ 部分支持 |

### 元服务不支持的功能

| 功能 | 说明 | 原因 |
|-----|------|------|
| `huksExternalCrypto` | 外部密钥管理扩展 | 需要外部模块 |
| `CryptoExtensionAbility` | 密钥扩展能力 | 需要 ExtensionAbility |
| `importWrappedKeyItem()` | 数字信封密钥导入 | 需要 API 23+ |
| 密钥证明 (Key Attestation) | 密钥证明 | 设备级功能限制 |
| 群组密钥功能 | 群组密钥管理 | 元服务环境不支持 |
| 生物识别密钥访问控制 | 生物识别控制 | 支持有限 |

---

## 核心调用方式和参数说明

### 1. 密钥生成

**支持的算法：**
- AES（128/192/256 bits）
- RSA（2048/3072/4096 bits）
- SM2（256 bits）
- ECC（224/256/384/521 bits）

**必传标签：**
- `HUKS_TAG_ALGORITHM` - 算法类型
- `HUKS_TAG_PURPOSE` - 密钥用途
- `HUKS_TAG_KEY_SIZE` - 密钥长度

**代码示例：**
```typescript
import { huks } from '@kit.UniversalKeystoreKit';

const properties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
  { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
  {
    tag: huks.HuksTag.HUKS_TAG_PURPOSE,
    value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT
  }
];

const options: huks.HuksOptions = {
  properties: properties,
  inData: new Uint8Array([])
};

await huks.generateKeyItem('my_key_alias', options);
```

### 2. 加密解密

**会话式操作流程：**
1. 调用 `initSession()` 初始化会话，获取句柄 handle
2. 调用 `finishSession()` 完成操作

**AES/CBC/PKCS7 加密示例：**
```typescript
const properties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
  { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT },
  { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS7 },
  { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_CBC },
  { tag: huks.HuksTag.HUKS_TAG_IV, value: iv }  // IV 必选
];

const initOptions: huks.HuksOptions = {
  properties: properties,
  inData: new Uint8Array([])
};

const sessionInfo = await huks.initSession(keyAlias, initOptions);

const finishOptions: huks.HuksOptions = {
  properties: properties,
  inData: plainData
};

const result = await huks.finishSession(sessionInfo.handle, finishOptions);
```

### 3. 签名验签

**支持的算法：**
- RSA/PKCS1_V1_5
- RSA/PSS
- ECDSA（P-224/P-256/P-384/P-521）
- SM2（国密算法）

**签名示例：**
```typescript
const properties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN },
  { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 },
  { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS1_V1_5 }
];

const sessionInfo = await huks.initSession(keyAlias, { properties: properties, inData: new Uint8Array([]) });
const result = await huks.finishSession(sessionInfo.handle, { properties: properties, inData: data });
```

### 4. HMAC 计算

**支持的算法：**
- HMAC-SHA256
- HMAC-SHA384
- HMAC-SHA512

**HMAC 示例：**
```typescript
const properties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_MAC },
  { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
];

const sessionInfo = await huks.initSession(keyAlias, { properties: properties, inData: new Uint8Array([]) });
const result = await huks.finishSession(sessionInfo.handle, { properties: properties, inData: data });
```

### 5. 密钥派生

**支持的算法：**
- PBKDF2
- HKDF256

**PBKDF2 示例：**
```typescript
const properties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DERIVE },
  { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 },
  { tag: huks.HuksTag.HUKS_TAG_ITERATION, value: 1000 },
  { tag: huks.HuksTag.HUKS_TAG_DERIVE_KEY_SIZE, value: 256 }
];

const initOptions: huks.HuksOptions = {
  properties: properties,
  inData: salt  // 盐值
};

const sessionInfo = await huks.initSession(keyAlias, initOptions);
const result = await huks.finishSession(sessionInfo.handle, { properties: properties, inData: new Uint8Array([]) });
```

### 6. 密钥管理

**查询密钥属性：**
```typescript
const result = await huks.getKeyItemProperties(keyAlias, { properties: [] });
// result.properties 包含密钥的所有属性
```

**导出公钥（私钥不可导出）：**
```typescript
const result = await huks.exportKeyItem(keyAlias, { properties: [] });
// result.outData 为公钥数据
```

**删除密钥：**
```typescript
await huks.deleteKeyItem(keyAlias, { properties: [] });
```

---

## 编译过程问题和解决方案

### 问题 1: `HuksPadding` 类型不存在

**错误信息：**
```
Property 'HuksPadding' does not exist on type 'typeof huks'. Did you mean 'HuksKeyPadding'?
```

**解决方案：**
使用正确的枚举名称 `HuksKeyPadding` 代替 `HuksPadding`。

```typescript
// 错误
{ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksPadding.HUKS_PADDING_PKCS7 }

// 正确
{ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS7 }
```

### 问题 2: 对象字面量类型声明

**错误信息：**
```
Object literal must correspond to some explicitly declared class or interface
```

**解决方案：**
为复杂对象定义显式接口。

```typescript
interface KeySizesType {
  AES: number[];
  RSA: number[];
  SM2: number[];
  ECC: number[];
}

private keySizes: KeySizesType = {
  'AES': [128, 192, 256],
  'RSA': [2048, 3072, 4096],
  'SM2': [256],
  'ECC': [224, 256, 384, 521]
};
```

### 问题 3: `isKeyItemExist` 在元服务中不支持

**错误信息：**
```
'isKeyItemExist' can't support atomicservice application.
```

**解决方案：**
在元服务中，直接尝试生成密钥或使用 `getKeyItemProperties()` 判断密钥是否存在，而不是使用 `isKeyItemExist()`。

### 问题 4: Uint8Array 赋值方式

**错误信息：**
```
Type 'Uint8Array' is missing the following properties from type 'number[]': pop, push, concat...
```

**解决方案：**
避免直接向 Uint8Array 索引赋值，使用 `push()` 方法或构造函数。

```typescript
// 错误
const bytes: number[] = new Uint8Array(len)
bytes[i] = value

// 正确
const bytes: number[] = []
bytes.push(value)
return new Uint8Array(bytes)
```

### 问题 5: `HuksParamValue` 类型不存在

**错误信息：**
```
Namespace 'huks' has no exported member 'HuksParamValue'.
```

**解决方案：**
使用联合类型代替。

```typescript
private getParamValueString(tag: huks.HuksTag, value: number | Uint8Array | bigint): string
```

### 问题 6: `maxHeight` 属性不存在

**错误信息：**
```
Property 'maxHeight' does not exist on type 'ColumnAttribute'. Did you mean 'height'?
```

**解决方案：**
使用 `constraintSize({ maxHeight: value })` 代替。

```typescript
// 错误
Column().maxHeight(200)

// 正确
Column().constraintSize({ maxHeight: 200 })
```

### 问题 7: Base64 编解码函数不存在

**错误信息：**
```
Cannot find name 'btoa' / Cannot find name 'atob'
```

**解决方案：**
在 ArkTS 中，`btoa()` 和 `atob()` 不存在，需要手动实现 Base64 编解码。

---

## 降级处理策略

### 1. 密钥存在性检查降级

**问题：** `isKeyItemExist()` 在元服务中不支持

**降级策略：** 使用 try-catch 方式调用 `getKeyItemProperties()` 判断密钥是否存在

```typescript
try {
  await huks.getKeyItemProperties(keyAlias, { properties: [] });
  // 密钥存在
} catch (error) {
  if (error.code === 120001) {
    // 密钥不存在
  }
}
```

### 2. 分块操作降级

**问题：** `updateSession()` 大数据量分块操作在元服务中资源受限

**降级策略：** 对于小数据量，直接使用 `finishSession()` 单次完成

```typescript
// 小数据量（< 1MB）直接完成
if (data.length < 1024 * 1024) {
  const result = await huks.finishSession(handle, { properties: properties, inData: data });
} else {
  // 大数据量使用分块（谨慎使用）
  // ...
}
```

### 3. 生物识别密钥访问降级

**问题：** 生物识别访问控制支持有限

**降级策略：** 提供无生物识别的备选方案，或者提示用户需要完整应用体验

```typescript
@Local useBiometric: boolean = false

// 检查是否支持生物识别
try {
  this.useBiometric = true
  // 配置生物识别相关属性
} catch {
  this.useBiometric = false
  // 降级到普通密钥访问
}
```

---

## 开发注意事项

1. **API 版本要求：** 元服务必须使用 API 12 及以上版本
2. **密钥别名限制：** 最大长度 64 字节，不应包含敏感信息
3. **密钥用途：** 一个密钥只能有一类 PURPOSE，生成时指定用途必须与使用时一致
4. **密钥导出：** 仅支持导出公钥，私钥不能导出
5. **会话管理：** 使用 `initSession()` 后必须调用 `finishSession()` 或 `abortSession()` 释放资源
6. **密钥覆盖：** 相同别名再次生成密钥会直接覆盖，建议生成前检查是否存在
7. **性能考虑：** 密钥生成和导入是耗时操作，建议在后台线程执行
8. **权限要求：** 基本操作无需权限，生物识别需要申请 `ohos.permission.ACCESS_BIOMETRIC`

---

## cryptoFramework KDF 密钥派生 401 错误排查

### 问题现象

使用 `cryptoFramework.createKdf()` + `generateSecretSync()` 进行 PBKDF2 和 HKDF 密钥派生时，两种算法均在 `generateSecretSync` 调用处报错：

```
code: 401
message: build context fail.
```

### 根因

`PBKDF2Spec` / `HKDFSpec` 的 `algName` 字段使用了与 `createKdf()` 相同的完整格式，但 spec 的 `algName` 只需要算法基本名称。

**核心规则：`createKdf()` 的 algName 与 spec 的 algName 格式不同。**

| 场景 | 正确格式 |
|------|---------|
| `createKdf()` 参数 | `'PBKDF2\|SHA256'`、`'HKDF\|SHA256'`（完整算法描述） |
| spec 的 `algName` | `'PBKDF2'`、`'HKDF'`（仅算法基本名称） |

### 错误写法 vs 正确写法

```typescript
// ❌ 错误：spec 的 algName 使用了完整格式
const kdf = cryptoFramework.createKdf('PBKDF2|SHA256')
const spec: cryptoFramework.PBKDF2Spec = {
  algName: 'PBKDF2|SHA256',  // 错误
  password: passwordData,
  salt: saltData,
  iterations: 1000,
  keySize: 32
}

// ✅ 正确：spec 的 algName 只用算法基本名称
const kdf = cryptoFramework.createKdf('PBKDF2|SHA256')
const spec: cryptoFramework.PBKDF2Spec = {
  algName: 'PBKDF2',  // 正确
  password: passwordData,
  salt: saltData,
  iterations: 1000,
  keySize: 32
}
```

HKDF 同理：

```typescript
// ❌ 错误
const kdf = cryptoFramework.createKdf('HKDF|SHA256|EXTRACT_AND_EXPAND')  // 不需要 EXTRACT_AND_EXPAND
const spec: cryptoFramework.HKDFSpec = {
  algName: 'HKDF|SHA256|EXTRACT_AND_EXPAND',  // 错误
  key: keyData,
  salt: saltData,
  info: new Uint8Array(0),
  keySize: 32
}

// ✅ 正确
const kdf = cryptoFramework.createKdf('HKDF|SHA256')
const spec: cryptoFramework.HKDFSpec = {
  algName: 'HKDF',  // 正确
  key: keyData,
  salt: saltData,
  info: new Uint8Array(0),
  keySize: 32
}
```

### KDF 参数速查

| 参数 | 类型 | 说明 |
|------|------|------|
| `keySize` | `number` | 单位为**字节**，32 = 256 位密钥 |
| `password`（PBKDF2） | `string \| Uint8Array` | 直接传 string 即可 |
| `key`（HKDF） | `string \| Uint8Array` | 直接传 string 即可 |
| `salt` | `Uint8Array` | 必须为非空 Uint8Array |
| `info`（HKDF） | `Uint8Array` | 可以为空 Uint8Array |
| `iterations`（PBKDF2） | `number` | 迭代次数，建议 >= 10000 |

### 排查过程

1. **确认参数类型和单位**：查阅 SDK 类型定义 `@ohos.security.cryptoFramework.d.ts`，确认 `keySize` 单位是 bytes（文档原文："Indicates the byte length of output key"），排除 keySize 单位问题。

2. **尝试不同参数格式**：依次替换 `password` 类型（string / Uint8Array）、`salt` 创建方式（ArrayBuffer / number[]）、同步/异步方法，均报相同 401 错误。

3. **添加 hilog 日志定位**：在每步 API 调用前加 `hilog.info()` 输出参数值，通过 `hdc` 收集设备日志，确认 `createKdf()` 成功而 `generateSecretSync()` 失败，参数值均正确。

4. **参考项目中可工作的代码**：在项目 `crypto/key.ets` 中发现相同 API 的正确写法，其 spec 的 `algName` 使用短格式 `'PBKDF2'`。对比后修正格式，问题解决。

5. **尝试过的替代方案**：曾尝试用 HUKS（`huks.generateKeyItem` + `initSession` + `finishSession`）替代 cryptoFramework，但在 `finishSession` 遇到 401（"The parameter value cannot be null"），最终确认根因是 spec 的 `algName` 格式问题。

### 经验教训

1. **优先参考项目中已有的工作代码**：同项目内其他文件的写法是最可靠的参考，遇到类似 API 问题时先做 diff 对比。
2. **工厂方法的 algName 与 spec 的 algName 格式可能不同**：`createKdf()` 接受完整描述，spec 用短名称。此区别在 SDK 类型定义中没有明确说明，容易混淆。
3. **善用 hilog + hdc 日志收集**：运行时错误仅靠 UI 展示不够详细，通过 hilog 输出参数值和错误详情能快速定位到具体哪个调用失败。
4. **cryptoFramework 的 401 不一定是参数值为空**：`INVALID_PARAMS (401)` 可能是参数格式不符合内部约定，需要对照正确示例检查。
5. **逐步缩小排查范围**：在每个步骤加独立 try-catch 和日志，可精确定位到具体的失败调用。