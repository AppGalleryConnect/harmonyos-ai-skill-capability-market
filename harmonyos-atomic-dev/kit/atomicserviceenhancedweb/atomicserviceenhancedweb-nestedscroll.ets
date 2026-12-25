/**
 * AtomicServiceEnhancedWeb - 嵌套滚动场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'NestedScroll';

@Entry
@ComponentV2
struct  NestedScroll {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('嵌套滚动')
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

          Text('嵌套滚动功能需要元服务专用依赖')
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

        // nestedScroll 说明
        Column() {
          Text('nestedScroll 配置')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          Column() {
            Text('nestedScroll: NestedScrollOptions | NestedScrollOptionsExt')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 8 })

            Text('控制 AtomicServiceEnhancedWeb 与父容器的滚动协调')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // 滚动模式说明
          Column() {
            Text('滚动模式')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• NestedScrollMode.PARALLEL - 并行滚动')
              .fontSize(12)
              .fontColor('#666666')

            Text('  Web 和父容器同时响应滚动')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• NestedScrollMode.SELF_FIRST - Web 优先')
              .fontSize(12)
              .fontColor('#666666')

            Text('  Web 先滚动，Web 滚动完父容器滚动')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• NestedScrollMode.PARENT_FIRST - 父容器优先')
              .fontSize(12)
              .fontColor('#666666')

            Text('  父容器先滚动，父容器滚动完 Web 滚动')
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

          // 配置选项
          Column() {
            Text('配置选项')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('NestedScrollOptions（基础配置）:')
              .fontSize(12)
              .fontColor('#333333')
              .margin({ bottom: 4 })

            Text('• scrollForward: NestedScrollMode - 向上滚动模式')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('• scrollBackward: NestedScrollMode - 向下滚动模式')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('NestedScrollOptionsExt（扩展配置）:')
              .fontSize(12)
              .fontColor('#333333')
              .margin({ top: 8, bottom: 4 })

            Text('• scrollUp: NestedScrollMode - 向上滚动模式')
              .fontSize(11)
              .fontColor('#666666')
              .margin({ left: 12 })

            Text('• scrollDown: NestedScrollMode - 向下滚动模式')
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

            Text('@Local nestedScroll: NestedScrollOptions = {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  scrollForward: NestedScrollMode.PARALLEL,')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  scrollBackward: NestedScrollMode.PARALLEL')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('};')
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

            Text('  nestedScroll: this.nestedScroll')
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
