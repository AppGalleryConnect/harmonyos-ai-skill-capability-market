/**
 * AtomicServiceEnhancedWeb - URL 拦截场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'LoadIntercept';

@Entry
@ComponentV2
struct  LoadIntercept {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('URL 拦截')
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

          Text('URL 拦截功能需要元服务专用依赖')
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

        // onLoadIntercept 说明
        Column() {
          Text('onLoadIntercept 说明')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          Column() {
            Text('onLoadIntercept(event: OnLoadInterceptEvent): boolean')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 8 })

            Text('在请求加载前触发，可以拦截或放行请求。')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')

            Text('返回 true: 拦截请求，阻止加载')
              .fontSize(12)
              .fontColor('#FF3B30')
              .width('100%')

            Text('返回 false: 不拦截，继续加载')
              .fontSize(12)
              .fontColor('#34C759')
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // event.data 方法
          Column() {
            Text('event.data 可用方法')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• getRequestUrl(): string - 获取请求 URL')
              .fontSize(12)
              .fontColor('#666666')

            Text('• getRequestMethod(): string - 获取请求方法')
              .fontSize(12)
              .fontColor('#666666')

            Text('• getRequestHeader(): Object - 获取请求头')
              .fontSize(12)
              .fontColor('#666666')

            Text('• isRequestGesture(): boolean - 是否手势触发')
              .fontSize(12)
              .fontColor('#666666')

            Text('• isMainFrame(): boolean - 是否主框架')
              .fontSize(12)
              .fontColor('#666666')

            Text('• isRedirect(): boolean - 是否重定向')
              .fontSize(12)
              .fontColor('#666666')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // 拦截场景示例
          Column() {
            Text('常见拦截场景')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Column() {
              Text('1. 拦截外部链接')
                .fontSize(12)
                .fontColor('#333333')

              Text('检查 URL 是否在允许列表内，不在则拦截')
                .fontSize(11)
                .fontColor('#999999')
                .margin({ left: 12 })
            }
            .width('100%')
            .margin({ bottom: 8 })

            Column() {
              Text('2. 拦截特定资源')
                .fontSize(12)
                .fontColor('#333333')

              Text('根据文件类型（如图片、视频）拦截加载')
                .fontSize(11)
                .fontColor('#999999')
                .margin({ left: 12 })
            }
            .width('100%')
            .margin({ bottom: 8 })

            Column() {
              Text('3. 拦截广告请求')
                .fontSize(12)
                .fontColor('#333333')

              Text('识别广告域名并拦截相关请求')
                .fontSize(11)
                .fontColor('#999999')
                .margin({ left: 12 })
            }
            .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#FFF9F0')
          .borderRadius(8)
          .border({ width: 1, color: '#FFE0B2' })
          .margin({ bottom: 12 })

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

            Text('  onLoadIntercept: (event) => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    const url = event.data.getRequestUrl();')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    // 拦截外部链接')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')

            Text('    if (!url.includes("example.com")) {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('      return true; // 拦截')
              .fontSize(11)
              .fontColor('#FF3B30')
              .width('100%')

            Text('    }')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    return false; // 放行')
              .fontSize(11)
              .fontColor('#34C759')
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
