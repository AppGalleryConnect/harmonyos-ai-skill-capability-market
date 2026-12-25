# 广告接入流程

## 接入前确认

1. 确认广告形式为插屏或激励视频，目标为本地测试还是正式广告；两者使用的广告位分别管理。
2. 读取真实页面与既有入口，主动询问广告归属页面和触发时机。允许合规按钮点击或业务事件，不默认进页、启动、延时自动弹出；激励视频需用户主动选择观看。
3. 隐私、必要设备权限和广告能力配置未就绪时，先按[隐私能力](../../privacy/SKILL.md)补齐。复用已有隐私状态，不额外弹出自制协议框。
4. 正式分支需取得与广告类型匹配的正式广告位 ID；未申请时提供申请指导，暂停依赖真实 ID 的接入，不静默退回测试 ID。
5. 检查当前运行时和平台插件是否支持所需广告 API。兼容模式或旧模拟器的支持范围以目标工具链及官方资料为准，不能只通过 TypeScript 类型断言认定可用。

## API 与生命周期

按工程场景读取[原生 ASCF](../examples/native.md)、[Taro](../examples/taro.md)或[uni-app](../examples/uniapp.md)示例；先确认页面、触发入口和广告位，再合入对应代码。

| 项目 | 要求 |
| --- | --- |
| 插屏广告 | createInterstitialAd({ adUnitId })；测试 ID 为 testb4znbuh3n2 |
| 激励视频广告 | createRewardedVideoAd({ adUnitId })；测试 ID 为 testx9dtjwj8hp |
| 加载展示 | 注册监听后 load，加载成功再 show；处理 Promise 拒绝和错误回调，不在 onLoad 与 await load 两处重复 show |
| 监听清理 | onLoad/onError/onClose 对应 offLoad/offError/offClose；传入回调时使用同一函数引用，不在 load 后立即同步移除 |
| 页面生命周期 | 广告实例归属当前页面；页面退出或不再需要时清理监听、标记失效，避免迟到回调更新已销毁页面 |
| 重试 | 明确当前状态，避免连续点击重复创建实例；不无限重试加载或展示 |

激励奖励只在文档规定的有效完成状态下发放，提前关闭或错误不能按完成处理。高价值奖励的防重与最终确认按业务服务端契约实现，不凭任意 close 回调发奖。

## 本地与正式环境

使用测试广告位仅证明开发链路；正式位需核对类型、应用归属、环境和展示策略。测试结果不能代表正式广告已获批或可发布。记录并检查 onError 的实际错误码，不编造含义。

官方依据：[插屏广告](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/apis-interstitial-ad)、[激励视频广告](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/apis-rewarded-ad)、[广告错误码](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/errorcode-ads)。

## 验收

构建并在支持设备上验证：合规入口触发、加载成功、单次展示、关闭、加载与展示失败、页面退出、重复点击和监听清理；激励视频分别验证有效观看和提前关闭。设备或广告位不可用时列出未验证项。
