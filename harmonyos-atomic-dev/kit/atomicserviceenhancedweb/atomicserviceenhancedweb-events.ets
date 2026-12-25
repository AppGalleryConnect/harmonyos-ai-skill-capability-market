/**
 * AtomicServiceEnhancedWeb - 加载事件监听场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'Events';

@Entry
@ComponentV2
struct  Events {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('加载事件监听')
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

          Text('事件回调功能需要元服务专用依赖')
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

        // 事件 API 说明
        Column() {
          Text('事件 API 说明')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // 页面加载事件
          Column() {
            Text('页面加载事件')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• onPageBegin(event: OnPageBeginEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - 页面开始加载时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('  - event.url: 当前加载的 URL')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• onPageEnd(event: OnPageEndEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - 页面加载完成时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('  - event.url: 完成加载的 URL')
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

          // 错误事件
          Column() {
            Text('错误事件')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• onErrorReceive(event: OnErrorReceiveEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - 资源加载错误时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('  - event.error: 错误信息')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• onHttpErrorReceive(event: OnHttpErrorReceiveEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - HTTP 错误时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('  - event.response: 响应信息')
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

          // 进度事件
          Column() {
            Text('进度事件')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• onProgressChange(event: OnProgressChangeEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - 加载进度变化时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('  - event.newProgress: 进度值（0-100）')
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

          // 其他事件
          Column() {
            Text('其他事件')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• onMessage(event: OnMessageEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - H5 调用 postMessage 时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• onLoadIntercept(event: OnLoadInterceptEvent)')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - URL 加载前触发，可拦截')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('• onControllerAttached()')
              .fontSize(12)
              .fontColor('#666666')

            Text('  - Controller 附加时触发')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)

          // 使用示例
          Column() {
            Text('使用示例')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  src: "https://example.com",')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  onPageBegin: (event) => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    console.log("Start:", event.url);')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  },')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  onPageEnd: (event) => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    console.log("End:", event.url);')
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
