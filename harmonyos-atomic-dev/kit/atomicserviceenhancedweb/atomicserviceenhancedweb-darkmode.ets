/**
 * AtomicServiceEnhancedWeb - 深色模式配置场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'DarkMode';

@Entry
@ComponentV2
struct  DarkMode {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('深色模式配置')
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

          Text('深色模式功能需要元服务专用依赖')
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

        // 属性说明
        Column() {
          Text('深色模式属性')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // darkMode
          Column() {
            Text('darkMode')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('类型: WebDarkMode')
              .fontSize(12)
              .fontColor('#666666')

            Text('选项:')
              .fontSize(12)
              .fontColor('#666666')
              .margin({ top: 4 })

            Text('  • WebDarkMode.Auto - 跟随系统')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('  • WebDarkMode.On - 强制深色')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('  • WebDarkMode.Off - 强制浅色')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // forceDarkAccess
          Column() {
            Text('forceDarkAccess')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('类型: boolean')
              .fontSize(12)
              .fontColor('#666666')

            Text('说明: 是否启用强制深色渲染')
              .fontSize(12)
              .fontColor('#666666')
              .margin({ top: 4 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // mixedMode
          Column() {
            Text('mixedMode')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('类型: MixedMode')
              .fontSize(12)
              .fontColor('#666666')

            Text('选项:')
              .fontSize(12)
              .fontColor('#666666')
              .margin({ top: 4 })

            Text('  • MixedMode.None - 不允许混合内容')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('  • MixedMode.All - 允许所有混合内容')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('  • MixedMode.Allows - 允许特定混合')
              .fontSize(11)
              .fontColor('#666666')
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

            Text('@State darkMode: WebDarkMode = WebDarkMode.Auto;')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('@State forceDarkAccess: boolean = false;')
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

            Text('  darkMode: this.darkMode,')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  forceDarkAccess: this.forceDarkAccess')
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
