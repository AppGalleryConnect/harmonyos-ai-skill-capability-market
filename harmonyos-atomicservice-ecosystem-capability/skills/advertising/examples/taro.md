# Taro 元服务广告示例

## 接入位置与使用方式

将示例合入 Taro 源工程的现有 React 页面。以下代码沿用广告实例、showStarted/disposed 状态和清理逻辑，展示入口为按钮点击；不在 useLoad、挂载或页面进入时自动展示。Vue 工程按现有生命周期与事件组织实现相同 API 顺序，不将 React Hook 直接用于 Vue。

先按[广告工作流](../references/workflow.md)确认隐私、广告形式、目标页面和触发时机。局部类型定义只是表达 ASCF 接口形态，还需核对当前平台插件、运行时与真实方法存在性。

## 插屏页面示例

将以下组件合并到既有页面，保留业务布局与路由。按钮仅作触发示意，正式入口按用户确认的位置接入。

```tsx
// ASCF 插屏广告独立页面示例。
// testb4znbuh3n2 仅用于本地测试；正式发布时替换为正式广告位 ID。
// 每个页面独立创建实例；关闭、失败和页面卸载时释放实例。
import { Button, View } from '@tarojs/components'
import Taro, { useUnload } from '@tarojs/taro'
import { useRef } from 'react'

type InterstitialAd = {
  load: () => Promise<unknown>
  show: () => Promise<unknown>
  onLoad: (callback: () => void) => void
  offLoad: (callback?: () => void) => void
  onError: (callback: (err: unknown) => void) => void
  offError: (callback?: (err: unknown) => void) => void
  onClose: (callback: () => void) => void
  offClose: (callback?: () => void) => void
  destroy: () => void
}
type AscfTaro = typeof Taro & {
  createInterstitialAd?: (options: { adUnitId: string }) => InterstitialAd
}

export default function InterstitialAdExample() {
  const adCleanupRef = useRef<(() => void) | null>(null)
  const startInterstitialAd = () => {
    if (process.env.TARO_ENV !== 'ascf' || adCleanupRef.current) return
    const ascfTaro = Taro as AscfTaro
    if (typeof ascfTaro.createInterstitialAd !== 'function') {
      console.warn('[interstitial-ad] 当前运行时未提供 createInterstitialAd')
      return
    }

    let interstitialAd: InterstitialAd
    try {
      interstitialAd = ascfTaro.createInterstitialAd({
        adUnitId: 'testb4znbuh3n2' // 当前本地调试广告位
      })
      console.info('InterstitialAd create success, adUnitId=testb4znbuh3n2')
    } catch (err) {
      console.error('InterstitialAd create fail', err)
      return
    }

    let disposed = false
    let showStarted = false
    const cleanup = () => {
      if (disposed) return
      disposed = true
      adCleanupRef.current = null
      console.info('InterstitialAd cleanup begin')
      // 单项清理失败时，仍继续执行后续清理。
      const actions = [
        () => interstitialAd.offLoad(onLoad),
        () => interstitialAd.offError(onError),
        () => interstitialAd.offClose(onClose),
        () => {
          interstitialAd.destroy()
          console.info('InterstitialAd destroy success')
        }
      ]
      actions.forEach(action => {
        try {
          action()
        } catch (err) {
          console.error('InterstitialAd cleanup fail', err)
        }
      })
    }

    const onLoad = () => {
      if (disposed || showStarted) return
      showStarted = true
      console.info('InterstitialAd onLoad callback triggered testb4znbuh3n2')
      try {
        // 先调用 show，再移除加载监听：先 show，再移除加载监听。
        interstitialAd.show().then(() => {
          if (!disposed) console.info('InterstitialAd show success')
        }).catch(err => {
          console.error('InterstitialAd show fail', err)
          cleanup()
        })
        interstitialAd.offLoad(onLoad)
      } catch (err) {
        console.error('InterstitialAd show fail', err)
        cleanup()
      }
    }

    const onError = (err: unknown) => {
      console.error('InterstitialAd onError', JSON.stringify(err))
      cleanup()
    }
    const onClose = () => {
      console.info('InterstitialAd onClose callback triggered')
      cleanup()
    }

    adCleanupRef.current = cleanup
    try {
      interstitialAd.onLoad(onLoad)
      interstitialAd.onError(onError)
      interstitialAd.onClose(onClose)
      console.info('InterstitialAd listeners registered, load begin')
      interstitialAd.load().then(() => {
        console.info('InterstitialAd load success', { disposed })
      }).catch(err => {
        console.error('InterstitialAd load fail', err)
        cleanup()
      })
    } catch (err) {
      console.error('InterstitialAd register or load fail', err)
      cleanup()
    }
  }

  useUnload(() => {
    adCleanupRef.current?.()
  })

  return <View><Button onClick={startInterstitialAd}>展示插屏广告</Button></View>
}
```

## 激励视频 Hook

将以下 Hook 放到项目实际 hooks 目录；它返回展示函数，只有用户主动调用该函数才创建、加载并展示广告。每个页面独立创建实例，不跨页面共享。

```typescript
import Taro, { useUnload } from '@tarojs/taro'
import { useRef } from 'react'

type AdCallback = (res?: unknown) => void

type RewardedVideoAd = {
  load: () => Promise<unknown>
  show: () => Promise<unknown>
  destroy: () => void
  onLoad: (callback: AdCallback) => void
  offLoad: (callback?: AdCallback) => void
  onError: (callback: AdCallback) => void
  offError: (callback?: AdCallback) => void
  onClose: (callback: AdCallback) => void
  offClose: (callback?: AdCallback) => void
}

type AscfTaro = typeof Taro & {
  createRewardedVideoAd?: (options: {
    adUnitId: string
  }) => RewardedVideoAd
}

export function useRewardedVideoAd(adUnitId = 'testx9dtjwj8hp') {
  const cleanupRef = useRef<(() => void) | null>(null)

  const showRewardedVideo = () => {
    if (process.env.TARO_ENV !== 'ascf' || cleanupRef.current) return

    const ascfTaro = Taro as AscfTaro
    if (typeof ascfTaro.createRewardedVideoAd !== 'function') {
      console.warn('当前运行时未提供 createRewardedVideoAd')
      return
    }

    let ad: RewardedVideoAd | undefined
    let disposed = false
    let showStarted = false

    const cleanup = () => {
      if (disposed) return
      disposed = true
      cleanupRef.current = null

      if (!ad) return
      const instance = ad

      // 某项清理失败时，仍继续执行其他清理操作。
      const actions = [
        () => instance.offLoad(onLoad),
        () => instance.offError(onError),
        () => instance.offClose(onClose),
        () => instance.destroy()
      ]
      actions.forEach(action => {
        try {
          action()
        } catch (err) {
          console.error('RewardedVideoAd cleanup fail', err)
        }
      })
      ad = undefined
    }

    const onError: AdCallback = err => {
      if (disposed) return
      console.error('RewardedVideoAd onError', err)
      cleanup()
    }

    const onClose: AdCallback = res => {
      if (disposed) return
      console.info('RewardedVideoAd onClose', res)
      cleanup()
    }

    const onLoad: AdCallback = () => {
      if (disposed || showStarted || !ad) return
      showStarted = true
      const instance = ad

      void (async () => {
        try {
          instance.offLoad(onLoad)
          await instance.show()
          if (!disposed) console.info('RewardedVideoAd show success')
        } catch (err) {
          if (!disposed) {
            console.error('RewardedVideoAd show fail', err)
            cleanup()
          }
        }
      })()
    }

    cleanupRef.current = cleanup

    try {
      ad = ascfTaro.createRewardedVideoAd({ adUnitId })
      ad.onClose(onClose)
      ad.onError(onError)
      ad.onLoad(onLoad)

      const instance = ad
      void (async () => {
        try {
          await instance.load()
        } catch (err) {
          if (!disposed) {
            console.error('RewardedVideoAd load fail', err)
            cleanup()
          }
        }
      })()
    } catch (err) {
      console.error('RewardedVideoAd create or load fail', err)
      cleanup()
    }
  }

  useUnload(() => {
    cleanupRef.current?.()
  })

  return showRewardedVideo
}
```

## 激励视频页面入口

按实际目录调整导入路径，保留现有页面内容；在组件顶层调用 Hook，并把返回函数绑定到已确认的业务入口。

```tsx
import { Button, View } from '@tarojs/components'
import { useRewardedVideoAd } from '../../hooks/useRewardedVideoAd'

export default function Index() {
  const showRewardedVideo = useRewardedVideoAd('testx9dtjwj8hp')

  return <View><Button onClick={showRewardedVideo}>主动观看激励视频</Button></View>
}
```

## 验证与边界

- 插屏测试位统一为 testb4znbuh3n2，激励视频为 testx9dtjwj8hp，正式业务替换为相应正式位。
- 注册监听后 load，onLoad 为单一 show 入口；处理创建、load/show、事件与单项清理失败，重复回调不重复展示，页面退出后忽略迟到结果。
- destroy 后不复用该实例，关闭后再次展示需创建新实例。错误和状态日志接入现有脱敏能力，不输出用户凭据或完整敏感响应。
- show 成功和 onClose 都不证明完整观看，不在示例中结算奖励；需按实际 API 与业务规则另行验证。
- 依次执行项目 build:ascf、dev:ascf，按任务需要 run:ascf；pnpm 工程使用对应命令。不手改生成目录，本次示例整理不代表新的真机验证结论。
