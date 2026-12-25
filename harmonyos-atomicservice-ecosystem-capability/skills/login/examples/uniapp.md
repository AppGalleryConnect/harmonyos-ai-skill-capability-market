# uni-app 华为账号登录示例

## 使用位置与前置条件

将示例方法合入既有 App.vue 或业务页面的 methods，不新增第二个 export default；保留原有页面状态和布局。目标为 MP-HARMONY，使用 uni.login，不传 provider，不套用 APP-HARMONY 的 provider: huawei。

本示例默认只接入客户端静默登录。先按[登录工作流](../references/workflow.md)核对元服务身份、有效签名与隐私同意状态；不要求配置 Client ID，也不新增 client_id。元服务签名问题统一按[签名流程](../../../references/signing.md)处理。

## 登录调用

```javascript
export default {
  methods: {
    // #ifdef MP-HARMONY
    /** 隐私已同意后调用华为账号静默登录，只观察客户端真实返回。 */
    handleHuaweiLogin() {
      try {
        uni.login({
          success(res) {
            const result = res || {};
            // 只记录字段是否返回，不输出 code、Token 或账号标识原值。
            console.info('华为账号登录成功', {
              hasCode: typeof result.code === 'string' && result.code.length > 0,
              hasOpenID: typeof result.openID === 'string' && result.openID.length > 0,
              hasUnionID: typeof result.unionID === 'string' && result.unionID.length > 0,
              hasIdToken: typeof result.idToken === 'string' && result.idToken.length > 0
            });
            // todo: 将实际返回字段接入现有账号状态，不填充假用户信息。
            // 需要后端联调时另按真实契约处理 result.code，本示例不上传。
          },
          fail(error) {
            // 根据实际错误码排查，不输出完整错误对象或凭据。
            console.warn('华为账号登录失败', {
              errCode: error && error.errCode
            });
            // todo: 复用当前页面已有的失败提示和重试入口。
          },
          complete() {
            // 仅表示本次调用结束，不表示登录成功。
            console.info('华为账号登录调用结束');
          }
        });
      } catch (error) {
        // 捕获接口不可用等同步异常，实际工程接入已有脱敏日志能力。
        console.warn('华为账号登录调用异常', {
          errCode: error && error.errCode
        });
      }
    }
    // #endif
  }
};
```

## 接入已有入口

隐私已同意后，在实际页面现有的 onLoad/onShow 或账号关联事件中调用 this.handleHuaweiLogin()，调用位置同样用 MP-HARMONY 条件编译包裹。其他目标保留已有登录逻辑，不改成不存在的鸿蒙方法。

复用“我的”等现有账号页面，保留布局及关联状态，不额外创建假昵称、假用户信息或第二套登录 UI。

## 返回字段与日志

- success 中直接使用实际返回的 code、openID、unionID、idToken；字段是否可用以当前运行时和平台适配为准。示例日志中的 hasCode 等只是字段存在标记，不是账号值或后端登录态。
- code 保持原值，不与手机号授权 code 混用，不截断或编码后提交。没有明确后端需求时不新增 HTTP 请求、mock 后端或服务端工程。
- fail 与同步异常走当前项目的失败提示和脱敏日志，complete 只做结束处理，不表示已关联成功。
- 示例没有根据回调伪造用户信息；接入已有账号状态时先校验真实业务所需字段。不要将完整返回对象、账号标识或 Token 写进日志和界面。

## 验证

按[构建与验证](../../../references/environment.md)执行本场景入口，检查实际成功字段、失败恢复、其他平台分支及隐私同意前后的调用时机。编译通过与登录成功分别报告；取得 code 不等于服务端换票或用户态已经建立。

该场景不默认要求用户手动配置指纹；实际出现 11000101 / Fingerprint verification error 时再核对证书及云侧指纹。参考[uni-app 鸿蒙元服务登录](https://uniapp.dcloud.net.cn/tutorial/mp-harmony/login.html)。
