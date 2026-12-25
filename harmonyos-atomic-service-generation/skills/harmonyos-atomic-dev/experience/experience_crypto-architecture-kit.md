# Crypto Architecture Kit 元服务开发经验

## 概述

Crypto Architecture Kit 是 HarmonyOS 提供的加解密算法框架服务，在元服务（Atomic Service）中有特定的 API 支持情况。

## API 支持情况总结

### API 12+ 元服务支持的核心能力

| 功能模块 | API 12+ 同步接口 | 元服务支持 | 备注 |
|---------|----------------|-----------|------|
| 消息摘要 | Md.updateSync / digestSync | ✓ 支持 | |
| 随机数生成 | Random.generateRandomSync (API 11+) | ✓ 支持 | |
| 密钥派生 | Kdf.generateSecretSync | ✓ 支持 | |
| 对称加解密 | Cipher.initSync / updateSync / doFinalSync | ✓ 支持 | |
| 签名验签 | Sign.initSync / signSync / Verify.initSync / verifySync | ✓ 支持 | |
| 密钥协商 | KeyAgreement.generateSecretSync | ✓ 支持 | |
| 密钥生成 | SymKeyGenerator / AsyKeyGenerator | ✓ 支持 | |
| **消息认证码 (HMAC)** | **Mac.createMac / initSync / doFinalSync** | **✗ 不支持** | **报 401 create C obj failed，需改用 HUKS** |

### 不支持的 API

1. **cryptoFramework.createMac**: 元服务中调用报错 401 "create C obj failed"，不可使用
2. **异步接口**: 大部分异步接口在元服务中受限，推荐使用同步接口（后缀 Sync）
3. **密钥持久化**: Crypto Architecture Kit 不提供密钥安全存储功能，密钥仅在内存中存在
4. **多线程操作**: 不支持多线程并发操作

## 核心调用方式

### 1. 消息摘要计算

```typescript
import { cryptoFramework } from '@kit.CryptoArchitectureKit'

// 创建摘要对象
let md = cryptoFramework.createMd('SHA256')

// 同步更新数据
md.updateSync({ data: messageBlob })

// 同步计算摘要
let result = md.digestSync()
```

**注意事项**:
- 支持算法: SHA1, SHA224, SHA256, SHA384, SHA512, MD5, SM3
- SHA1 和 MD5 仅用于兼容场景，不推荐用于安全场景
- 大数据量建议分块 update

### 2. 消息认证码 (HMAC) — 必须使用 HUKS

> **重要**: `cryptoFramework.createMac()` 在元服务中不可用（报 401），必须使用 Universal Keystore Kit (HUKS) 替代。

```typescript
import { huks } from '@kit.UniversalKeystoreKit'

// 步骤1: 构造密钥属性
let keyProperties: huks.HuksParam[] = [
  { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_HMAC },
  { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
  { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_MAC },
  { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
]

// 步骤2: 删除旧密钥（忽略错误），然后导入用户密钥
await huks.deleteKeyItem(keyAlias, { properties: [] })
await huks.importKeyItem(keyAlias, { properties: keyProperties, inData: keyBytes })

// 步骤3: 初始化 HMAC 会话
let sessionInfo = await huks.initSession(keyAlias, {
  properties: keyProperties,
  inData: new Uint8Array([])
})

// 步骤4: 计算 HMAC
let result = await huks.finishSession(sessionInfo.handle, {
  properties: keyProperties,
  inData: messageBytes
})
// result.outData 即为 HMAC 值

// 步骤5: 清理密钥
await huks.deleteKeyItem(keyAlias, { properties: [] })
```

**注意事项**:
- 支持算法: HMAC-SHA1/SHA256/SHA384/SHA512/SM3
- **HUKS 不支持 MD5 摘要**，会报错 12000003 "invalid digest algorithm"
- `importKeyItem` 导入的密钥数据长度必须与 `HUKS_TAG_KEY_SIZE` 声明的位数匹配（如 256 位 = 32 字节），不足需补零
- 密钥应足够长且随机
- 计算完成后务必调用 `deleteKeyItem` 清理导入的密钥

### 3. 随机数生成

```typescript
import { cryptoFramework } from '@kit.CryptoArchitectureKit'

// 创建随机数生成器
let rand = cryptoFramework.createRandom()

// 同步生成随机字节
let randomBlob = rand.generateRandomSync(16)

// 设置种子（可选，仅用于调试）
// 注意: setSeed 参数类型为 DataBlob，需包装为 { data: Uint8Array }
rand.setSeed({ data: seedBytes })
```

**注意事项**:
- API 11+ 即支持
- 使用硬件安全随机源，适用于密钥生成、IV 生成
- 生产环境不建议使用固定种子

### 4. 密钥派生

```typescript
// PBKDF2 派生
let spec: cryptoFramework.PBKDF2Spec = {
  algName: 'PBKDF2',
  password: '...',
  salt: new Uint8Array(16),
  iterations: 10000,
  keySize: 32
}
let kdf = cryptoFramework.createKdf('PBKDF2|SHA256')
let result = kdf.generateSecretSync(spec)

// HKDF 派生
let spec: cryptoFramework.HKDFSpec = {
  algName: 'HKDF',
  key: '...',
  salt: new Uint8Array(16),
  info: new Uint8Array(16),
  keySize: 32
}
let kdf = cryptoFramework.createKdf('HKDF|SHA256')
let result = kdf.generateSecretSync(spec)
```

**注意事项**:
- PBKDF2 用于从密码派生密钥
- HKDF 用于从主密钥派生多个子密钥
- 迭代次数建议至少 10000 次

### 5. 对称加解密

```typescript
// 生成密钥
let symKeyGenerator = cryptoFramework.createSymKeyGenerator('AES128')
let symKey = symKeyGenerator.generateSymKeySync()

// 创建 Cipher 对象
let cipher = cryptoFramework.createCipher('AES128|GCM|NoPadding')

// GCM 模式：使用 GcmParamsSpec 类型（不是 CipherSpecItem）
let encryptParams: cryptoFramework.GcmParamsSpec = {
  algName: 'GcmParamsSpec',
  iv: ivBlob,
  aad: aadBlob,
  authTag: { data: new Uint8Array(16) }
}
cipher.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, encryptParams)
let result = cipher.doFinalSync({ data: plaintextBlob })
```

**注意事项**:
- GCM 模式参数类型必须为 `cryptoFramework.GcmParamsSpec`，CBC 模式为 `cryptoFramework.IvParamsSpec`
- **不能使用 `CipherSpecItem` 类型**，它不是参数规格类型，`initSync` 要求 `ParamsSpec` 类型
- GCM/CBC 分支应独立编写（if/else），不要用三元运算符混合不同参数类型
- GCM 模式需要保存 IV 和 authTag 用于解密
- CBC 模式需要保存 IV
- 推荐使用 AES-256-GCM
- SM4 算法字符串为 `SM4_128`（带下划线），如 `SM4_128|CBC|PKCS7`

### 6. 签名验签

```typescript
// 生成密钥对
let asyKeyGenerator = cryptoFramework.createAsyKeyGenerator('RSA2048')
let keyPair = asyKeyGenerator.generateKeyPairSync()

// 签名（增量模式：updateSync + signSync(null)）
let signer = cryptoFramework.createSign('RSA2048|PKCS1|SHA256')
signer.initSync(keyPair.priKey)
signer.updateSync({ data: messageBlob })
let signResult = signer.signSync(null)

// 验签（增量模式：updateSync + verifySync(null, signature)）
let verifyer = cryptoFramework.createVerify('RSA2048|PKCS1|SHA256')
verifyer.initSync(keyPair.pubKey)
verifyer.updateSync({ data: messageBlob })
let isVerified = verifyer.verifySync(null, signResult)
```

**注意事项**:
- 签名使用私钥，验签使用公钥
- `signSync(data: DataBlob | null)` 和 `verifySync(data: DataBlob | null, signature: DataBlob)` 必须传参数：
  - 增量模式：先 `updateSync(data)` 再 `signSync(null)` / `verifySync(null, signResult)`
  - 单步模式：直接 `signSync({ data: messageBlob })` / `verifySync({ data: messageBlob }, signResult)`
- Ed25519 不支持 `updateSync` 增量模式，必须使用单步模式
- RSA2048 签名长度为 256 字节
- PSS 填充模式在元服务 `createSign` 中不可用（报 401），详见下方问题 10

## 编译过程问题

### 问题 1: cryptoFramework.createMac 在元服务中不可用

元服务中调用 `cryptoFramework.createMac('HMAC|SHA256')` 会报错:

```
BusinessError 401: create C obj failed
```

**原因**: Crypto Architecture Kit 的 MAC 模块在元服务（`bundleType: "atomicService"`）中不支持。

**解决方案**: 使用 Universal Keystore Kit (HUKS) 的 `importKeyItem` + `initSession` + `finishSession` 替代，参见上方"消息认证码"章节。

### 问题 2: 密钥生成器算法不匹配

使用 `cryptoFramework.createSymKeyGenerator('AES128')` 生成 AES 密钥，然后用于 HMAC 操作，会导致密钥类型不兼容:

```typescript
// ✗ 错误: AES128 密钥不能用于 HMAC
let symKeyGenerator = cryptoFramework.createSymKeyGenerator('AES128')
let symKey = symKeyGenerator.convertKeySync(keyBlob)
mac.initSync(symKey) // 密钥类型不匹配
```

**解决方案**: 密钥生成器的算法必须与 MAC 算法匹配，例如 HMAC|SHA256 算法应使用 `createSymKeyGenerator('HMAC|SHA256')`。但在元服务中 `createMac` 本身不可用，应直接使用 HUKS。

### 问题 3: buffer.from().buffer 在 ArkTS 中不可靠

使用 `buffer` 模块将字符串转换为 `Uint8Array` 可能产生不正确的数据:

```typescript
// ✗ 不可靠: .buffer 可能包含多余数据
let keyBytes = new Uint8Array(buffer.from(keyText, 'utf-8').buffer)
```

**解决方案**: 使用手动逐字符转换:

```typescript
// ✓ 可靠
function stringToUint8Array(str: string): Uint8Array {
  let bytes = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i)
  }
  return bytes
}
```

### 问题 4: HUKS 不支持 MD5 摘要

HUKS 导入密钥时指定 `HUKS_DIGEST_MD5` 会报错:

```
BusinessError 12000003: invalid digest algorithm
```

**解决方案**: 不使用 MD5，改用 SHA256 等安全摘要算法。HUKS HMAC 支持的摘要: SHA1, SHA256, SHA384, SHA512, SM3。

### 问题 5: HUKS importKeyItem 密钥长度不匹配

`importKeyItem` 的密钥数据长度必须与 `HUKS_TAG_KEY_SIZE` 声明的位数一致:

```typescript
// ✗ 错误: 密钥数据 22 字节 ≠ 声明的 256 位 (32 字节)
{ tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
// ...
inData: stringToUint8Array('my-secret-key')  // 13 字节
```

**解决方案**: 将密钥补齐到声明的大小:

```typescript
let rawKey = stringToUint8Array(keyText)
let keyBytes = new Uint8Array(32) // 补齐到 32 字节 (256 位)
for (let i = 0; i < rawKey.length && i < 32; i++) {
  keyBytes[i] = rawKey[i]
}
```

### 问题 6: 模块导入路径

- Crypto Architecture Kit: `import { cryptoFramework } from '@kit.CryptoArchitectureKit'`
- Universal Keystore Kit: `import { huks } from '@kit.UniversalKeystoreKit'`

### 问题 7: 异步接口受限

元服务中部分异步接口不可用，需要使用同步接口（后缀 Sync）:
- ✗ `await md.update(data)`
- ✓ `md.updateSync(data)`

但 HUKS 接口（`importKeyItem`, `initSession`, `finishSession` 等）为异步接口，在元服务中可用，需配合 `async/await` 使用。

### 问题 8: Uint8Array 不能直接作为 DataBlob 参数传入

调用 `rand.setSeed()` 等需要 `DataBlob` 类型参数的 API 时，直接传入 `Uint8Array` 会报编译错误:

```typescript
// ✗ 错误: Argument of type 'Uint8Array' is not assignable to parameter of type 'DataBlob'.
// Property 'data' is missing in type 'Uint8Array' but required in type 'DataBlob'.
let seedBytes = this.hexStringToUint8Array(this.seedValue)
rand.setSeed(seedBytes)
```

**原因**: Crypto Architecture Kit 中许多接口（如 `setSeed`、`updateSync`、`doFinalSync` 等）的参数类型为 `DataBlob`，其定义为 `{ data: Uint8Array }`，不能直接传入裸的 `Uint8Array`。

**解决方案**: 将 `Uint8Array` 包装为 `{ data: Uint8Array }` 对象:

```typescript
// ✓ 正确: 包装为 DataBlob
let seedBytes = this.hexStringToUint8Array(this.seedValue)
rand.setSeed({ data: seedBytes })
```

**适用范围**: 所有接受 `DataBlob` 参数的 API 均需注意此问题，包括:
- `Random.setSeed({ data: bytes })`
- `Md.updateSync({ data: bytes })`
- `Cipher.doFinalSync({ data: bytes })`
- `Sign.updateSync({ data: bytes })`
- 等等

### 问题 9: Ed25519 算法字符串大小写与签名模式

#### 9a: 算法字符串大小写错误

`createAsyKeyGenerator("ED25519")` 和 `createSign("ED25519")` 报错:

```
BusinessError 401: create c generator fail
```

**原因**: Ed25519 的算法字符串大小写敏感，必须为 `"Ed25519"`（大写 E，小写 d），而非全大写 `"ED25519"`。

**解决方案**:

```typescript
// ✗ 错误
cryptoFramework.createAsyKeyGenerator('ED25519')
cryptoFramework.createSign('ED25519')

// ✓ 正确
cryptoFramework.createAsyKeyGenerator('Ed25519')
cryptoFramework.createSign('Ed25519')
```

#### 9b: Ed25519 不支持 updateSync 增量模式

Ed25519 调用 `updateSync` 报错:

```
BusinessError 401: sign update fail
```

**原因**: Ed25519 算法不支持 `updateSync` + `signSync(null)` 的增量签名模式，必须使用 `signSync(data)` 单步模式。

**解决方案**: 对 Ed25519 使用单步签名和验签:

```typescript
// ✗ 错误: Ed25519 不支持 updateSync
signer.initSync(keyPair.priKey)
signer.updateSync({ data: messageBlob })       // 报错 401
let signResult = signer.signSync(null)

// ✓ 正确: Ed25519 使用单步模式
signer.initSync(keyPair.priKey)
let signResult = signer.signSync({ data: messageBlob })

// 验签同理
verifyer.initSync(keyPair.pubKey)
let isVerified = verifyer.verifySync({ data: messageBlob }, signResult)
```

**注意**: 需根据算法类型区分调用模式，Ed25519 走单步，RSA/ECC 走增量。

### 问题 10: 对称加解密参数类型 CipherSpecItem 误用

使用 `cryptoFramework.CipherSpecItem` 作为 `initSync()` 的参数类型，会导致 6 个编译错误:

```
Error: Type '{ algName: string; iv: DataBlob; ... }' is not assignable to type 'CipherSpecItem'.
Error: Argument of type 'CipherSpecItem' is not assignable to parameter of type 'ParamsSpec'.
```

**原因**: `CipherSpecItem` 不是加解密参数规格的类型，它是完全不同的类型。`initSync()` 的第三个参数要求 `ParamsSpec` 类型，正确的参数类型应为:

- **GCM 模式**: `cryptoFramework.GcmParamsSpec`（包含 `algName`、`iv`、`aad`、`authTag`）
- **CBC/ECB 等模式**: `cryptoFramework.IvParamsSpec`（包含 `algName`、`iv`）

这两种类型都继承自 `ParamsSpec`，与 `initSync()` 兼容。

**解决方案**: 按 GCM/CBC 模式分别创建对应类型的参数对象:

```typescript
// ✓ GCM 模式
let encryptParams: cryptoFramework.GcmParamsSpec = {
  algName: 'GcmParamsSpec',
  iv: ivBlob,
  aad: { data: new Uint8Array([0x01, 0x02, 0x03]) },
  authTag: { data: new Uint8Array(16) }
}
cipherEncrypt.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, encryptParams)

// ✓ CBC 模式
let encryptParams: cryptoFramework.IvParamsSpec = {
  algName: 'IvParamsSpec',
  iv: ivBlob
}
cipherEncrypt.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, encryptParams)
```

**注意**: 不要用三元运算符混合两种类型（如 `mode === 'GCM' ? {...GcmParams} : {...IvParams}`），ArkTS 不支持联合类型推断，应拆分为独立的 if/else 分支，每个分支使用对应的明确类型。

### 问题 11: SM4 算法字符串格式错误

使用 `SM4128` 作为算法名称，`createSymKeyGenerator` 报错:

```
BusinessError 801: create c generator fail
```

**原因**: SM4 算法的密钥生成器字符串格式要求使用下划线分隔，正确的名称为 `SM4_128`，而非 `SM4128`。

**解决方案**:

```typescript
// ✗ 错误
cryptoFramework.createSymKeyGenerator('SM4128')
cryptoFramework.createCipher('SM4128|CBC|PKCS7')

// ✓ 正确
cryptoFramework.createSymKeyGenerator('SM4_128')
cryptoFramework.createCipher('SM4_128|CBC|PKCS7')
```

**对称加密算法字符串参考**:

| 算法 | 密钥生成器字符串 | Cipher 字符串 |
|------|----------------|--------------|
| AES-128 | `AES128` | `AES128\|GCM\|NoPadding` / `AES128\|CBC\|PKCS7` |
| AES-256 | `AES256` | `AES256\|GCM\|NoPadding` / `AES256\|CBC\|PKCS7` |
| 3DES | `3DES192` | `3DES192\|CBC\|PKCS7` |
| SM4 | `SM4_128` | `SM4_128\|CBC\|PKCS7` |

### 问题 12: PSS 填充模式在元服务中不可用

`createSign("RSA2048|PSS|SHA256")` 或 `createSign("RSA3072|PSS|SHA256")` 报错:

```
BusinessError 401: create c sign fail
```

**原因**: 在元服务（`bundleType: "atomicService"`）中，PSS 填充模式的 `createSign` 调用不被支持，与密钥长度无关（RSA2048、RSA3072 均不可用）。PKCS1 填充模式则正常。

**解决方案**: 元服务中避免使用 PSS 填充模式，改用 PKCS1:

```typescript
// ✗ 元服务不可用
cryptoFramework.createSign('RSA2048|PSS|SHA256')
cryptoFramework.createSign('RSA3072|PSS|SHA256')

// ✓ 使用 PKCS1 替代
cryptoFramework.createSign('RSA2048|PKCS1|SHA256')
cryptoFramework.createSign('RSA3072|PKCS1|SHA256')
```

**元服务签名算法可用性汇总**:

| 算法 | 可用性 | 备注 |
|------|--------|------|
| RSA2048\|PKCS1\|SHA256 | ✓ | |
| RSA2048\|PKCS1\|SHA512 | ✓ | |
| RSA3072\|PKCS1\|SHA256 | ✓ | |
| RSA2048\|PSS\|SHA256 | ✗ | createSign 报 401 |
| RSA3072\|PSS\|SHA256 | ✗ | createSign 报 401 |
| ECC256\|SHA256 | ✓ | |
| ECC384\|SHA384 | ✓ | |
| Ed25519 | ✓ | 需使用单步模式，算法字符串大小写敏感 |

## 降级处理策略

1. **createMac 不可用**: 改用 HUKS（Universal Keystore Kit）进行 HMAC 计算
2. **异步接口**: 使用同步接口（xxxSync），HUKS 接口除外
3. **密钥存储**: 自行管理或使用 Universal Keystore Kit
4. **大数据处理**: 分块 update，控制单次数据量
5. **弱算法**: 不使用 MD5（HUKS 不支持），SHA1 仅限兼容场景

## 推荐实践

1. HMAC 计算使用 HUKS 而非 cryptoFramework.createMac
2. 优先使用 AES-256-GCM 进行对称加密
3. 使用 PBKDF2（SHA256，10000+ 迭代）从密码派生密钥
4. 避免使用 MD5 和 SHA1，除非仅用于兼容场景
5. 字符串转 Uint8Array 使用手动逐字符转换，不依赖 buffer.from().buffer
6. HUKS 密钥使用后务必 deleteKeyItem 清理
7. GCM 模式加密后需要保存 authTag 用于解密
8. Ed25519 算法字符串必须为 `"Ed25519"`（大小写敏感），且使用 signSync(data) 单步模式而非 updateSync + signSync(null)
9. 元服务中 PSS 填充模式不可用，RSA 签名统一使用 PKCS1
10. signSync / verifySync 必须显式传参，增量模式传 null，单步模式传 DataBlob
11. 对称加解密参数必须使用 `GcmParamsSpec` 或 `IvParamsSpec`，不能使用 `CipherSpecItem`；GCM/CBC 分支分开写，不要用三元运算符混合
12. SM4 算法字符串为 `SM4_128`（带下划线），不是 `SM4128`
