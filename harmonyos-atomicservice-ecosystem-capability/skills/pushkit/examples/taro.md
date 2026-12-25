# Taro 消息推送客户端示例

## 位置与前置条件

合入 Taro 源页面或页面独立使用的业务模块，使用 Taro API 并限定 TARO_ENV 为 ascf；不修改生成的 ascf_src/rawfile。JavaScript 示例的类型按当前 ASCF 平台插件核对，局部补充类型不能代替运行时能力检查。

先按[推送工作流](../references/workflow.md)完成能力开通、模板或权益准备及隐私核查；已有登录状态时复用 openID，不为订阅再次登录。缺少登录实现时读取[本场景登录示例](../../login/examples/taro.md)。这里不重新配置 Client ID，也不自动发消息。

## 获取目标账号 openID

先检查当前页面、应用级账号状态和已有登录成功回调，再选择：

- **已接入登录**：直接复用已有回调返回的 openID；不叠加下方登录函数、不为了订阅重复发起登录。若现有逻辑还在进行，沿用其完成回调或状态，不启动并行登录。
- **未接入登录**：按本场景登录资料完成前置核查，隐私已同意后再调用下方示例，从真实成功回调对象读取 openID。

以下函数只演示“缺少已有实现”的客户端路径，不申请模板订阅，也不发送消息：

```javascript
import Taro from '@tarojs/taro';

/** 仅在当前页面尚未接入账号获取时使用，复用已有登录则不再调用。 */
function obtainAccountOpenId(onReady) {
  if (process.env.TARO_ENV !== 'ascf') {
    return;
  }
  if (typeof onReady !== 'function' || typeof Taro.login !== 'function') {
    console.warn('缺少账号结果处理函数或当前平台未提供登录能力');
    return;
  }
  try {
    Taro.login({
      success(res) {
        const openID = res && res.openID;
        if (typeof openID !== 'string' || !openID.trim()) {
          console.warn('未返回有效 openID，请核对账号配置及实际返回');
          return;
        }
        // 直接交给本页面的业务回调，不打印、不改写，也不自动上传。
        onReady(openID);
      },
      fail(error) {
        console.warn('静默登录失败', { errCode: error && error.errCode });
      }
    });
  } catch (error) {
    console.warn('静默登录调用异常', { errCode: error && error.errCode });
  }
}
```

onReady 是调用方提供的本地业务函数，不是平台 API。定义 obtainAccountOpenId 不会发起登录，调用时应传入处理函数；只有成功回调实际返回有效 openID 才调用它。登录失败或仅返回 code/unionID 时，不调用 onReady，不猜测或转换 openID。

本地调试器可查看实际 openID 供已获授权的 HarmonyOS开发者中心 自助测试或后台联调使用；普通日志不输出完整凭据，不从日志字符串截取值。toOpenId 使用该 openID 原值，不混用登录 code、unionID、Push Token 或服务动态 code；默认不新增账号标识上传接口。

获取账号与模板授权是独立步骤，不能在登录成功后不经用户业务操作就自动请求订阅。

## 服务通知：请求订阅并逐模板处理结果

以下代码沿用 requestSubscribeMessage 的 tmplIds 和 success/fail/complete 形态，增加输入检查及逐模板状态处理。每个页面维护独立的进行中标记，示例定义本身不会请求订阅。

```javascript
/** 当前页面的订阅请求状态，不在全局单例中跨页面共享。 */
let subscriptionPending = false;

/** 在用户明确的业务入口请求订阅，逐模板返回实际授权状态。 */
function requestSubscription(templateIds, onResult) {
  if (process.env.TARO_ENV !== 'ascf') {
    return;
  }
  if (subscriptionPending) {
    return;
  }
  if (!Array.isArray(templateIds) || templateIds.length < 1 ||
      templateIds.length > 3 || templateIds.some(id =>
        typeof id !== 'string' || !id.trim() || id !== id.trim()) ||
      new Set(templateIds).size !== templateIds.length ||
      typeof onResult !== 'function') {
    console.warn('请提供 1～3 个不同的已获批模板 ID 和结果处理函数');
    return;
  }
  if (typeof Taro.requestSubscribeMessage !== 'function') {
    console.warn('当前平台未提供 requestSubscribeMessage，请核对 ASCF 适配');
    return;
  }
  const requestedIds = templateIds.slice();
  subscriptionPending = true;
  try {
    Taro.requestSubscribeMessage({
      tmplIds: requestedIds,
      success(res) {
        const results = {};
        requestedIds.forEach(id => {
          const state = res && res[id];
          const known = ['accept', 'reject', 'ban', 'filter'].includes(state);
          results[id] = known ? state : 'unknown';
          if (!known) {
            console.warn('订阅接口返回缺失或未知模板状态');
          }
        });
        onResult(results);
      },
      fail(error) {
        console.warn('消息订阅请求失败', { errCode: error && error.errCode });
      },
      complete() {
        subscriptionPending = false;
      }
    });
  } catch (error) {
    subscriptionPending = false;
    console.warn('消息订阅调用异常', { errCode: error && error.errCode });
  }
}
```

在用户明确的业务订阅入口调用，而不是在 App.onShow 或每次页面进入时自动调用。实际页面中复用已有 UI，示例调用如下：

```javascript
// 从 HarmonyOS开发者中心 当前元服务的“我的模板”取得真实已获批 ID 后调用。
// requestSubscription(['<实际获批模板ID>'], results => {
//   // 根据每个模板的 accept/reject/ban/filter/unknown 更新现有页面状态。
//   // 只有 accept 才进入该模板已获授权的后续发送联调。
// });
```

| 结果 | 处理 |
| --- | --- |
| accept | 该模板已同意，可继续已获用户授权的发送联调 |
| reject | 尊重拒绝，不循环请求 |
| ban | 核对后台封禁及模板状态 |
| filter | 核对模板标题同名过滤等原因 |
| unknown | 示例内部的缺失/未知状态，不是平台枚举，不作为同意 |

接口 success、complete 或 errMsg 为 requestSubscribeMessage:ok 均不等于所有模板同意。是否弹出卡片不作为成功判据；不额外加入自定义确认弹窗。失败提示、并发状态及重试入口接入现有页面逻辑，用户取消或拒绝后不自动重试。

## Push Token：仅按业务需要获取

```javascript
/** 仅在后端契约需要 Token 时调用，不作为账号消息订阅的前置条件。 */
function obtainPushToken(onToken) {
  if (process.env.TARO_ENV !== 'ascf') {
    return;
  }
  if (typeof onToken !== 'function' || typeof Taro.getPushToken !== 'function') {
    console.warn('缺少 Token 处理函数或当前平台未提供 getPushToken');
    return;
  }
  try {
    Taro.getPushToken({
      success(res) {
        const pushToken = res && res.pushToken;
        if (typeof pushToken !== 'string' || !pushToken.trim()) {
          console.warn('未返回有效 pushToken');
          return;
        }
        // 交给当前业务处理，不打印或自动上传完整 Token。
        onToken(pushToken);
      },
      fail(error) {
        console.warn('获取 Push Token 失败', { errCode: error && error.errCode });
      }
    });
  } catch (error) {
    console.warn('获取 Push Token 调用异常', { errCode: error && error.errCode });
  }
}
```

获取账号、订阅和 Token 片段共用本文件顶部的 Taro 导入。

onToken 是本页面的业务回调，不是新的平台 API。Token 从 res.pushToken 读取，不等于 openID、订阅授权或服务动态 code，也不凭空添加 Token 刷新监听或消息接收事件。服务通知的账号推送不以先获取 Token 为前置条件。

## 服务动态与发送侧

服务动态使用独立的场景按钮/支付订单号路径，读取[服务动态 code 示例](service-dynamics.md)，不能通过 requestSubscribeMessage 取得服务动态 code。Taro/uni-app 的具体组件事件绑定须核对当前平台适配，不直接复制原生 hxml 到框架源码。

消息由既有服务端或 HarmonyOS开发者中心 测试能力发送，按[发送侧要求](../references/delivery.md)核对凭据、目标账号和模板。私钥不进入客户端，实际测试发送需用户明确授权。

## 验证

按[本场景构建入口](../../../references/environment.md)编译安装，分别检查逐模板授权、获取 Token（如需要）、发送受理和设备收到。模拟回调仅验证本地处理逻辑，不证明真实模板、权限或设备接收已通过。
