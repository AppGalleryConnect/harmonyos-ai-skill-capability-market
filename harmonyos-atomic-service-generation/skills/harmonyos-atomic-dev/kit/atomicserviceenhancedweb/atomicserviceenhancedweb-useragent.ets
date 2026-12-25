/**
 * AtomicServiceEnhancedWeb - 用户代理配置场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'UserAgent';

@Entry
@ComponentV2
struct  UserAgent {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('用户代理配置')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .margin({ bottom: 16 })

        // 不支持提示区
        Column() {
          Row() {
            Text('⚠️')
              .fontSize(16)
              .margin({ right: 8 })

            Text('当前环境不支持')
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor('#FF9500')
          }
          .width('100%')
          .margin({ bottom: 12 })

          Text('UserAgent 配置功能需要元服务专用依赖')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
        }
        .width('100%')
        .padding(16)
        .backgroundColor('#FFF9F0')
        .borderRadius(8)
        .border({ width: 1, color: '#FFE0B2' })
        .margin({ bottom: 16 })

        // Controller 方法说明
        Column() {
          Text('Controller UserAgent 方法')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // getUserAgent
          Column() {
            Text('getUserAgent(): string')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('获取当前 Web 容器使用的 UserAgent 字符串')
              .fontSize(12)
              .fontColor('#666666')

            Text('可用于调试和验证 UserAgent 配置是否生效')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12, top: 4 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // setCustomUserAgent
          Column() {
            Text('setCustomUserAgent(ua: string): void')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('设置自定义 UserAgent')
              .fontSize(12)
              .fontColor('#666666')

            Text('• 覆盖默认 UserAgent')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• 适用于模拟不同设备或浏览器')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• 建议在 onControllerAttached 中调用')
              .fontSize(11)
              .fontColor('#FF9500')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // getCustomUserAgent
          Column() {
            Text('getCustomUserAgent(): string')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('获取当前设置的自定义 UserAgent')
              .fontSize(12)
              .fontColor('#666666')

            Text('• 如果未设置，返回默认 UA')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // onControllerAttached
          Column() {
            Text('onControllerAttached() 回调')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('Controller 附加到组件时触发')
              .fontSize(12)
              .fontColor('#666666')

            Text('• 推荐在此回调中设置 UserAgent')
              .fontSize(11)
              .fontColor('#34C759')
              .margin({ left: 12 })

            Text('• 确保 Controller 已正确初始化')
              .fontSize(11)
              .fontColor('#34C759')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // 使用示例
          Column() {
            Text('使用示例')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('@State controller: AtomicServiceEnhancedWebController')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  = new AtomicServiceEnhancedWebController();')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 8 })

            Text('AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  src: "https://example.com",')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  controller: this.controller,')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  onControllerAttached: () => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    this.controller.setCustomUserAgent(')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('      "Mozilla/5.1 (Phone; OpenHarmony)"')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    );')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  }')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('})')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)

          // 常用 UserAgent 示例
          Column() {
            Text('常用 UserAgent 示例')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('HarmonyOS 默认:')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')

            Text('Mozilla/5.1 (Phone; OpenHarmony 5.0) AppleWebKit/537.36...')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .margin({ left: 12 })
              .margin({ bottom: 8 })

            Text('模拟 iOS:')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')

            Text('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)...')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .margin({ left: 12 })
              .margin({ bottom: 8 })

            Text('模拟 Android:')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')

            Text('Mozilla/5.0 (Linux; Android 13; SM-G991B)...')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ top: 12 })
        }
        .width('100%')
        .padding(16)
      }
    }
    .scrollable(ScrollDirection.Vertical)
    .scrollBar(BarState.Auto)
    .edgeEffect(EdgeEffect.Spring)
    .width('100%')
    .height('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
  }
}
