# uni-app 元服务广告示例

## 接入位置

在实际 Vue 业务页面中合入以下生命周期与 methods，保留原有页面逻辑。示例沿用原生 ASCF 的广告事件流程，按 uni-app MP-HARMONY 规则改用 uni API；不修改 dist、unpackage 或 .mp-harmony 产物。

先完成[广告工作流](../references/workflow.md)的隐私、类型、运行环境、页面与触发时机确认。当前平台应实际支持下列广告 API，不凭方法名称相似就认定可用。

## 页面逻辑

```javascript
export default {
  onLoad() {
    // 广告实例归属当前页面，不进入全局共享状态。
    this.ad = null;
    this.adDisposed = true;
  },
  onUnload() {
    // #ifdef MP-HARMONY
    this.removeAdListener();
    // #endif
  },
  methods: {
    // #ifdef MP-HARMONY
    /** 用户点击插屏广告入口后创建实例。 */
    onShowInterstitial() {
      if (this.ad) {
        return;
      }
      try {
        // todo: 正式业务替换为已申请的插屏广告位 ID。
        this.ad = uni.createInterstitialAd({ adUnitId: 'testb4znbuh3n2' });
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
        this.ad = uni.createRewardedVideoAd({ adUnitId: 'testx9dtjwj8hp' });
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
    }
    // #endif
  }
};
```

## 模板入口

选择实际需要的按钮，MP-HARMONY 条件编译之外保持原有其他平台的广告分支。进入页面只初始化状态，不自动展示。

```html
<!-- #ifdef MP-HARMONY -->
<button @tap="onShowInterstitial">查看插屏广告</button>
<button @tap="onShowRewardedVideo">主动观看激励视频</button>
<!-- #endif -->
```

## 验证

- 测试广告位按类型使用，正式广告位由用户申请后替换，不将测试位展示成功当作正式接入完成。
- 同一页面仅持有一轮实例，先监听、再 load、加载回调只 show 一次；处理所有失败并在关闭/退出时清理。
- 激励视频关闭不自动发奖，未核实的回调字段不能当作完整观看证据。
- 实例支持 destroy 时才调用，不编造 uni-app 当前运行时未提供的方法。错误记录合入工程已有脱敏日志能力。
- 按[构建与验证](../../../references/environment.md)使用 build_package 的 mp-harmony 目标，再在支持的设备上验收；本示例不代表真实广告位已经通过设备验证。
