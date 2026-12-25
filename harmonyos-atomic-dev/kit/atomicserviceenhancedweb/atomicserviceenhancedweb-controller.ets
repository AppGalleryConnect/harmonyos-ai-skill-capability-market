/**
 * AtomicServiceEnhancedWeb - 控制器操作场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'Controller';

@Entry
@ComponentV2
struct ControllerOps {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('控制器操作')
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

          Text('AtomicServiceEnhancedWebController 需要元服务专用依赖')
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

        // Controller API 说明
        Column() {
          Text('Controller API 说明')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // 导航方法
          Column() {
            Text('导航方法')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• accessForward(): boolean - 检查是否可以前进')
              .fontSize(12)
              .fontColor('#666666')

            Text('• accessBackward(): boolean - 检查是否可以后退')
              .fontSize(12)
              .fontColor('#666666')

            Text('• accessStep(step: number): boolean - 检查是否可以步进')
              .fontSize(12)
              .fontColor('#666666')

            Text('• forward(): void - 前进到下一页')
              .fontSize(12)
              .fontColor('#666666')

            Text('• backward(): void - 后退到上一页')
              .fontSize(12)
              .fontColor('#666666')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // 页面操作
          Column() {
            Text('页面操作')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• refresh(): void - 刷新当前页面')
              .fontSize(12)
              .fontColor('#666666')

            Text('• loadUrl(url: string): void - 加载指定 URL')
              .fontSize(12)
              .fontColor('#666666')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // UserAgent 方法
          Column() {
            Text('UserAgent 方法')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• getUserAgent(): string - 获取当前 UserAgent')
              .fontSize(12)
              .fontColor('#666666')

            Text('• setCustomUserAgent(ua: string): void - 设置自定义 UA')
              .fontSize(12)
              .fontColor('#666666')

            Text('• getCustomUserAgent(): string - 获取自定义 UA')
              .fontSize(12)
              .fontColor('#666666')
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

            Text('Button("前进")')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  .onClick(() => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    this.controller.forward();')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  })')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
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
