# Taro 隐私组件源码入口示例

以下为现有 Taro React 应用入口的 JavaScript 示例；TypeScript 工程按当前 ASCF 平台插件核对方法类型，未暴露时先确认实际能力，不用断言伪造支持。合入 src/app.ts、src/app.tsx 等真实入口，保留已有配置与样式导入。

仅在 TARO_ENV 为 ascf 时执行；Vue 工程按现有应用生命周期实现相同 API 状态语义，不直接复制 React.Component。

```javascript
import React from 'react';
import Taro from '@tarojs/taro';

/** Taro ASCF 目标的隐私状态查询与监听入口。 */
class App extends React.Component {
  // 当前是否已确认隐私同意
  privacyAgreed = false;
  // 监听注册标记，避免重复注册
  privacyListenerRegistered = false;
  // 查询和事件的顺序标记，忽略过时查询
  privacyRevision = 0;
  // 本次应用实例是否已启动业务初始化
  privacyBusinessStarted = false;

  componentDidMount() {
    if (process.env.TARO_ENV !== 'ascf') {
      return;
    }
    this.registerPrivacyStateChanged()
  }
  componentDidShow() {
    if (process.env.TARO_ENV !== 'ascf') {
      return;
    }
    this.queryPrivacySetting()
  }
  // 应用实例内只注册一次监听
  registerPrivacyStateChanged() {
    if (this.privacyListenerRegistered) {
      return;
    }
    Taro.onPrivacyStateChanged((res) => {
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
  }
  // 首次显示及回到前台时刷新状态
  queryPrivacySetting() {
    const revision = ++this.privacyRevision
    this.applyPrivacyState(false)
    Taro.getPrivacySetting({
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
  }
  // 统一更新状态，同一应用实例只启动一次业务初始化
  applyPrivacyState(agreed) {
    this.privacyAgreed = agreed
    if (!agreed || this.privacyBusinessStarted) {
      return;
    }
    this.privacyBusinessStarted = true
    this.startPrivacyBusiness()
  }
  // 接入工程实际初始化逻辑；异步失败和重试沿用业务自身处理
  startPrivacyBusiness() {
    // 在此衔接用户需要的登录或业务初始化
  }

  render() {
    return this.props.children;
  }
}

export default App;
```

## 接入与验证要求

- 示例沿用隐私查询与变化监听的状态处理；将业务初始化位置替换为现有真实逻辑，保留原生命周期，不新增第二个应用注册入口。
- 不自行创建协议弹窗，未同意或解析/查询失败时不放行业务；一次初始化标记不代表后续一直有授权，持续业务的暂停、清理和重试需按实际业务补齐。
- 事件按 JSON 字符串解析，字段不符合当前 API 约定时按未知/未同意处理。若实际平台返回形态不同，先取得运行时证据再增加兼容分支，不猜测字段。
- 版本标记用于忽略过时查询；查询失败后的 complete 不能用于放行。没有文档依据时不新增 offPrivacyStateChanged。
- 日志合入工程已有脱敏能力，不输出完整隐私回调、账号标识或其他个人信息。
- 从当前框架源码重新构建并按需验证设备，示例的模拟验证不能替代真实授权链路和业务验证。

执行项目 build:ascf、dev:ascf，按需 run:ascf，pnpm 工程使用对应命令；不修改生成的 ascf_src 或 rawfile。
