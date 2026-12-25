# 原生 ASCF 广告示例

## 接入位置与前置条件

将示例方法合入 ascf/ascf_src 实际页面的现有 Page，保留原有生命周期与业务逻辑，不新增第二次 Page 注册。先按[广告工作流](../references/workflow.md)确认隐私、广告形式、页面及触发时机；以下按钮只表示可选业务入口，不要求在每个页面同时展示两种广告。

## 创建、加载、展示与清理

下面代码以原生 ASCF 广告资料中的 has.createInterstitialAd、has.createRewardedVideoAd、load/show 和监听接口为基础，补齐页面触发、重复回调保护与清理。所有方法属于同一个 Page；一个页面同一时间只持有一轮广告实例。

```javascript
Page({
  /** 初始化当前页面的广告状态，不在进入页面时加载或展示。 */
  onLoad() {
    // 当前页面独立持有广告实例。
    this.ad = null;
    // 页面退出后忽略迟到的广告事件。
    this.adDisposed = true;
  },

  /** 用户点击插屏广告入口后创建实例。 */
  onShowInterstitial() {
    if (this.ad) {
      return;
    }
    try {
      // todo: 正式业务替换为已申请的插屏广告位 ID。
      this.ad = has.createInterstitialAd({ adUnitId: 'testb4znbuh3n2' });
      this.loadCurrentAd();
    } catch (error) {
      this.onAdFailure(error);
    }
  },

  /** 用户主动选择观看激励视频后创建实例。 */
  onShowRewardedVideo() {
    if (this.ad) {
      return;
    }
    try {
      // todo: 正式业务替换为已申请的激励视频广告位 ID。
      this.ad = has.createRewardedVideoAd({ adUnitId: 'testx9dtjwj8hp' });
      this.loadCurrentAd();
    } catch (error) {
      this.onAdFailure(error);
    }
  },

  /** 先注册监听再加载，仅从加载回调展示一次。 */
  loadCurrentAd() {
    const instance = this.ad;
    this.adDisposed = false;
    // 当前实例是否已经开始展示，避免重复加载回调导致重复 show。
    this.adShowStarted = false;
    this.adLoadListener = () => {
      if (this.adDisposed || this.adShowStarted || this.ad !== instance) {
        return;
      }
      this.adShowStarted = true;
      try {
        instance.show().catch(error => {
          if (!this.adDisposed && this.ad === instance) {
            this.onAdFailure(error);
          }
        });
      } catch (error) {
        this.onAdFailure(error);
      }
    };
    this.adErrorListener = error => {
      if (!this.adDisposed && this.ad === instance) {
        this.onAdFailure(error);
      }
    };
    this.adCloseListener = () => {
      // 关闭只表示本轮结束，不依据 close 回调直接发放奖励。
      if (!this.adDisposed && this.ad === instance) {
        this.removeAdListener();
      }
    };
    instance.onLoad(this.adLoadListener);
    instance.onError(this.adErrorListener);
    instance.onClose(this.adCloseListener);
    instance.load().catch(error => {
      if (!this.adDisposed && this.ad === instance) {
        this.onAdFailure(error);
      }
    });
  },

  /** 记录错误并释放本轮广告。 */
  onAdFailure(error) {
    // 实际接入时使用工程已有的脱敏日志能力。
    console.warn('广告加载或展示失败', error);
    this.removeAdListener();
  },

  /** 页面退出或广告结束时移除同一引用的监听，并按能力销毁实例。 */
  removeAdListener() {
    const instance = this.ad;
    if (!instance) {
      return;
    }
    this.adDisposed = true;
    this.ad = null;
    const actions = [
      () => instance.offLoad(this.adLoadListener),
      () => instance.offError(this.adErrorListener),
      () => instance.offClose(this.adCloseListener),
      () => {
        if (typeof instance.destroy === 'function') {
          instance.destroy();
        }
      }
    ];
    for (const action of actions) {
      try {
        action();
      } catch (error) {
        // 单项清理失败仍继续后续清理，不静默忽略。
        console.warn('广告监听清理失败', error);
      }
    }
  },

  /** 页面退出后不再展示广告。 */
  onUnload() {
    this.removeAdListener();
  }
});
```

## hxml 触发入口

复用现有布局，按已确认的业务需要选择入口。使用 bindtap，不使用浏览器 onclick；不要从 onLoad/onShow 自动调用展示方法。

```html
<button bindtap="onShowInterstitial">查看插屏广告</button>
<button bindtap="onShowRewardedVideo">主动观看激励视频</button>
```

## 验证

- 插屏测试位为 testb4znbuh3n2，激励视频测试位为 testx9dtjwj8hp，正式接入替换为类型匹配的正式位。
- 加载前已注册监听，onLoad 为唯一 show 入口；处理 load/show 的拒绝、同步异常和 onError，重复点击不并发创建实例。
- 关闭、错误及页面退出均释放本轮实例；某个 off 方法报错后仍继续其他清理。迟到事件不能操作新实例或退出的页面。
- 激励视频示例只处理广告生命周期，不据 show 成功或 onClose 自动结算奖励；完整观看条件与服务端校验按真实业务另行实现。
- 接入现有日志能力时脱敏错误，勿直接记录可能含用户信息的完整响应。示例仅经模拟验证，不代表广告位已获批或已通过真机验收。

API 依据：[插屏广告](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/apis-interstitial-ad)、[激励视频广告](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/apis-rewarded-ad)。构建按[环境与验证](../../../references/environment.md)执行。
