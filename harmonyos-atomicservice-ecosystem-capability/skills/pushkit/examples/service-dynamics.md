# 服务动态 code 处理示例

## 选择来源

先按[服务动态约束](../references/service-dynamics.md)确认场景、sceneId/subSceneId、权益及支持的 code 来源。服务通知模板 ID、登录 code 和 Push Token 都不能替代服务动态 code。

## 原生 ASCF 场景按钮

只有已确认场景允许按钮来源、设备与 ASCF 基础库支持时，才将以下片段合入真实业务页面；不要新增无关按钮诱导授权。

```html
<button
  open-type="liveActivity"
  activity-type="{{subSceneId}}"
  bindcreateliveactivity="onCreateLiveActivity"
  binderror="onLiveActivityError">
  开启本次服务动态
</button>
```

subSceneId 必须来自当前获批场景，不是 sceneId。将以下方法和 data 合入现有 Page，并保留已有状态及业务逻辑：

```javascript
Page({
  data: {
    // todo: 替换为当前元服务所选场景的真实 subSceneId。
    subSceneId: '<实际子场景ID>'
  },
  /** 本次业务服务动态 code，仅在当前业务上下文保存。 */
  liveActivityCode: '',

  /** 场景按钮返回授权码，不等于已激活服务动态卡片。 */
  onCreateLiveActivity(event) {
    const code = event && event.detail && event.detail.code;
    if (typeof code !== 'string' || !code.trim()) {
      this.liveActivityCode = '';
      console.warn('场景按钮未返回有效 code');
      return;
    }
    this.liveActivityCode = code;
    // todo: 按已有后台契约关联业务订单、目标 openID 和该 code。
    // 不打印完整 code，不在客户端携带服务账号私钥调用发送接口。
  },

  /** 场景按钮失败时不能沿用先前的 code 当作本次已授权。 */
  onLiveActivityError(event) {
    this.liveActivityCode = '';
    const detail = event && event.detail;
    console.warn('获取服务动态授权码失败', {
      errCode: detail && detail.errCode
    });
  }
});
```

## Taro 与 uni-app 源码适配

上面 code 的读取与校验逻辑适用于成功事件已明确包含 detail.code 的场景，但按钮标签及事件绑定不能机械照抄：

- Taro 在源码实际业务组件中实现，限定 ASCF 编译分支，按当前平台插件核对活动类型属性及成功/失败事件，检查生成 ASCF 的映射与运行时事件。
- uni-app 在源码页面使用 MP-HARMONY 条件编译，按 mp-harmony 当前组件支持绑定成功/失败事件，将事件交给同样的 code 校验逻辑。
- 现有三端资料中只有原生 ASCF 的 bindcreateliveactivity/binderror 绑定契约明确，不能据此编造 Taro/uni-app 事件属性名或直接修改生成文件。未确认当前适配支持时说明具体缺口，不宣称已完成可运行的框架按钮接入。

## 华为支付订单号来源

业务已完成当前元服务华为支付时，使用对应的 sysTransOrderNo 作为 code；mercOrderNo 只是商户订单号，不能替换。orderStr 也不是服务动态 code。沿用真实订单服务的字段与契约，不从客户端支付 success 的空回调中假造支付单号。

## 激活、更新与验证

取得 code 后仍需由服务端按[发送契约](../references/service-dynamics.md)执行首次激活，再按同一 code 更新。按钮路径须在取得 code 后 24 小时内首次激活，后续状态与有效期按场景模板核对；不把该期限套用到所有来源和所有更新状态。

检查成功与失败事件、空/未知 code、真实业务归属、首次激活及合法更新。示例不发送真实消息、不生成服务账号 JWT，不将 code 获取成功表述为卡片已显示。
