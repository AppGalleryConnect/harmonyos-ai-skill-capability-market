# uni-app 隐私组件源码入口示例

将以下逻辑合入现有 App.vue 或 src/App.vue 的 script，合并已有 data、methods、onLaunch 和 onShow，不新增第二个 export default。鸿蒙隐私 API 仅在 MP-HARMONY 目标编译，其他平台保留原有实现。

```javascript
export default {
  data() {
    return {
      // 当前隐私同意状态。
      privacyAgreed: false,
      // 当前应用是否已注册监听。
      privacyListenerRegistered: false,
      // 隐私事件与查询的顺序标记。
      privacyRevision: 0,
      // 当前应用实例是否已开始业务初始化。
      privacyBusinessStarted: false
    };
  },
  onLaunch() {
    // #ifdef MP-HARMONY
    this.registerPrivacyStateChanged();
    // #endif
  },
  onShow() {
    // #ifdef MP-HARMONY
    this.queryPrivacySetting();
    // #endif
  },
  methods: {
    // #ifdef MP-HARMONY
    // 应用实例内只注册一次监听
    registerPrivacyStateChanged() {
      if (this.privacyListenerRegistered) {
        return;
      }
      uni.onPrivacyStateChanged((res) => {
        this.privacyRevision += 1
        let resObj
        try {
          // API 文档约定返回 JSON 字符串
          resObj = JSON.parse(res)
          if (!resObj || typeof resObj.resultType !== 'number') {
            throw new Error('隐私事件缺少有效的 resultType')
          }
        } catch (err) {
          this.applyPrivacyState(false)
          console.warn('隐私事件解析失败', err)
          return
        }
        this.applyPrivacyState(resObj.resultType === 1)
      })
      this.privacyListenerRegistered = true
    },
    // 首次显示及回到前台时刷新状态
    queryPrivacySetting() {
      const revision = ++this.privacyRevision
      this.applyPrivacyState(false)
      uni.getPrivacySetting({
        success: (res) => {
          if (revision !== this.privacyRevision) {
            return;
          }
          if (!res || typeof res.needAuthorization !== 'boolean') {
            this.applyPrivacyState(false)
            console.warn('隐私查询缺少有效的 needAuthorization')
            return
          }
          this.applyPrivacyState(res.needAuthorization === false)
        },
        fail: (err) => {
          console.warn('getPrivacySetting fail', err)
          if (revision === this.privacyRevision) {
            this.applyPrivacyState(false)
          }
        }
      })
    },
    // 统一更新状态，同一应用实例只启动一次业务初始化
    applyPrivacyState(agreed) {
      this.privacyAgreed = agreed
      if (!agreed || this.privacyBusinessStarted) {
        return;
      }
      this.privacyBusinessStarted = true
      this.startPrivacyBusiness()
    },
    // 接入工程实际初始化逻辑；异步失败和重试沿用业务自身处理
    startPrivacyBusiness() {
      // 在此衔接用户需要的登录或业务初始化
    }
    // #endif
  }
};
```

## 接入与验证要求

- 示例沿用隐私查询与变化监听的状态处理；将业务初始化位置替换为现有真实逻辑，保留原生命周期，不新增第二个应用注册入口。
- 不自行创建协议弹窗，未同意或解析/查询失败时不放行业务；一次初始化标记不代表后续一直有授权，持续业务的暂停、清理和重试需按实际业务补齐。
- 事件按 JSON 字符串解析，字段不符合当前 API 约定时按未知/未同意处理。若实际平台返回形态不同，先取得运行时证据再增加兼容分支，不猜测字段。
- 版本标记用于忽略过时查询；查询失败后的 complete 不能用于放行。没有文档依据时不新增 offPrivacyStateChanged。
- 日志合入工程已有脱敏能力，不输出完整隐私回调、账号标识或其他个人信息。
- 从当前框架源码重新构建并按需验证设备，示例的模拟验证不能替代真实授权链路和业务验证。

通过 build_package 的 mp-harmony 目标构建。module.json5 配置使用 harmony-mp-configs 的维护目录，Debug 占位链接例外按[调试与发布](../references/debug-release.md)处理，不代表正式云侧接入已完成。
