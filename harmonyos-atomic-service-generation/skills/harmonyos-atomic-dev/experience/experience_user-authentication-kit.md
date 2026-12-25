# User Authentication Kit 元服务开发经验

## 一、API 兼容性清单

### 1.1 元服务支持的 API

| API | 起始版本 | 说明 |
|-----|----------|------|
| `HuaweiIDProvider` | API 4.1.0(11) | 华为账号认证提供者 |
| `createLoginWithHuaweiIDRequest()` | API 4.1.0(11) | 创建登录请求 |
| `LoginWithHuaweiIDRequest` | API 4.1.0(11) | 登录请求对象 |
| `LoginWithHuaweiIDResponse` | API 4.1.0(11) | 登录响应对象 |
| `LoginWithHuaweiIDCredential` | API 4.1.0(11) | 登录凭据对象 |
| `AuthenticationController` | API 4.1.0(11) | 认证控制器 |
| `createAuthorizationWithHuaweiIDRequest()` | API 5.0.0(12) | 创建授权请求 |
| `AuthorizationWithHuaweiIDRequest` | API 5.0.0(12) | 授权请求对象 |
| `AuthorizationWithHuaweiIDResponse` | API 5.0.0(12) | 授权响应对象 |
| `AuthorizationWithHuaweiIDCredential` | API 5.0.0(12) | 授权凭据对象 |
| `createCancelAuthorizationRequest()` | API 5.0.0(12) | 创建取消授权请求 |
| `CancelAuthorizationRequest` | API 5.0.0(12) | 取消授权请求对象 |
| `CancelAuthorizationResponse` | API 5.0.0(12) | 取消授权响应对象 |
| `getHuaweiIDState()` | API 5.0.0(12) | 查询登录状态 |
| `IdType` | API 5.0.0(12) | ID 类型枚举 |
| `State` | API 5.0.0(12) | 登录状态枚举 |
| `StateRequest` | API 5.0.0(12) | 状态查询请求 |
| `StateResult` | API 5.0.0(12) | 状态查询结果 |
| `AuthenticationErrorCode` | API 4.1.0(11) | 错误码枚举 |

### 1.2 元服务不支持的 API

| API | 原因 | 降级方案 |
|-----|------|----------|
| `getMobileNumberConsistency()` | 仅支持 Phone/PC/2in1/Tablet 设备，需要 quickLoginMobilePhone scope 权限 | 通过后端服务进行账号关联验证 |

## 二、核心场景调用方式

### 2.1 华为账号登录

```typescript
import { authentication } from '@kit.AccountKit';
import { util } from '@kit.ArkTS';
import { BusinessError } from '@kit.BasicServicesKit';

// 创建登录请求
const provider = new authentication.HuaweiIDProvider();
const loginRequest = provider.createLoginWithHuaweiIDRequest();
loginRequest.forceLogin = true; // 强制登录
loginRequest.idTokenSignAlgorithm = authentication.IdTokenSignAlgorithm.PS256;
loginRequest.state = util.generateRandomUUID(); // 建议使用 generateRandomUUID

// 执行登录
const controller = new authentication.AuthenticationController(this.getUIContext().getHostContext());
controller.executeRequest(loginRequest, (error: BusinessError<Object>, data) => {
  if (error) {
    // 处理错误
    return;
  }
  const response = data as authentication.LoginWithHuaweiIDResponse;
  // 校验 state
  if (response.state && response.state !== loginRequest.state) {
    return; // state 不匹配，可能是伪造响应
  }
  const credential = response.data;
  // credential.openID, credential.unionID, credential.idToken, credential.authorizationCode
});
```

### 2.2 账号授权

```typescript
// 元服务需设置 supportAtomicService = true
const authRequest = provider.createAuthorizationWithHuaweiIDRequest();
authRequest.scopes = ['profile', 'openid'];
authRequest.permissions = ['idtoken'];
authRequest.supportAtomicService = true; // 元服务必需
authRequest.forceAuthorization = true;
```

### 2.3 取消授权

```typescript
const cancelRequest = provider.createCancelAuthorizationRequest();
cancelRequest.state = util.generateRandomUUID();
controller.executeRequest(cancelRequest, (error, data) => {
  // 处理取消授权结果
});
```

### 2.4 查询登录状态

```typescript
const stateRequest: authentication.StateRequest = {
  idType: authentication.IdType.UNION_ID,
  idValue: '用户UnionID'
};
provider.getHuaweiIDState(stateRequest).then((result: authentication.StateResult) => {
  // result.state: AUTHORIZED / UNAUTHORIZED / UNLOGGED_IN
});
```

## 三、编译过程中的问题和解决方案

### 3.1 类型错误：string | undefined 赋值给 string

**问题描述**：`credential.openID` 等属性类型为 `string | undefined`，无法直接赋值给 `string` 类型变量。

**解决方案**：使用空字符串合并运算符处理 undefined：
```typescript
this.openID = credential.openID || '';
this.unionID = credential.unionID || '';
```

### 3.2 ArkTS 不支持对象字面量类型声明

**问题描述**：`Array<{ value: IdType, label: string }>` 这样的内联类型声明在 ArkTS 中不被允许。

**解决方案**：定义接口类型：
```typescript
interface IdTypeOption {
  value: authentication.IdType;
  label: string;
}
private idTypeOptions: IdTypeOption[] = [...];
```

### 3.3 ForEach 中的类型参数

**问题描述**：`ForEach(this.items, (item: { name: string }) => {})` 内联类型不被允许。

**解决方案**：使用预先定义的接口类型：
```typescript
interface Item { name: string; }
ForEach(this.items, (item: Item) => {})
```

### 3.4 Context 获取

**问题描述**：`AuthenticationController` 需要传入 Context，在 `@ComponentV2` 组件中获取方式不同。

**解决方案**：使用 `this.getUIContext().getHostContext()` 获取。

## 四、开发注意事项

1. **元服务标识**：调用授权接口时必须设置 `supportAtomicService = true`

2. **State 校验**：登录/授权响应中的 state 必须与请求中的 state 进行校验，防止跨站攻击

3. **本地查询**：`getHuaweiIDState()` 不依赖网络连接，可本地执行

4. **UUID 生成**：state 参数建议使用 `util.generateRandomUUID()` 生成，保证唯一性

5. **错误处理**：需处理常见错误码，如用户取消（1001502012）、网络异常（1001502005）等

6. **权限申请**：部分 scope 和 permission 需在开发者平台提前申请，否则会报错 1001502014

## 五、元服务 API 版本差异

| 功能 | API 4.1.0(11) | API 5.0.0(12) | 说明 |
|------|---------------|---------------|------|
| 基础登录 | 支持 | 支持 | 获取 OpenID、UnionID、ID Token |
| 账号授权 | 不支持 | 支持 | 需设置 supportAtomicService |
| 取消授权 | 不支持 | 支持 | 清除应用授权关系 |
| 登录状态查询 | 不支持 | 支持 | 本地查询，不依赖网络 |

## 六、降级处理策略

当 `getMobileNumberConsistency()` 在元服务中不可用时，可采用以下替代方案：

1. **后端验证**：通过后端服务验证用户账号与手机号的绑定关系

2. **设备信息辅助**：结合设备指纹等信息进行用户身份验证

3. **二次确认**：对敏感操作增加二次确认步骤，提高安全性