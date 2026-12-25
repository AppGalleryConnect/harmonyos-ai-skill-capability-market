/**
 * AtomicServiceEnhancedWeb - 基础加载场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 * 当前环境未安装该依赖，以下为 API 说明
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'BasicLoad';

@Entry
@ComponentV2
struct BasicLoad {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('基础网页加载')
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

          Text('AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')

          Text('请确保在 entry/oh-package.json5 中添加以下依赖：')
            .fontSize(13)
            .fontColor('#666666')
            .width('100%')
            .margin({ top: 8 })
        }
        .width('100%')
        .padding(16)
        .backgroundColor('#FFF9F0')
        .borderRadius(8)
        .border({ width: 1, color: '#FFE0B2' })
        .margin({ bottom: 16 })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // 导入示例
          Column() {
            Text('导入声明')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('import { AtomicServiceEnhancedWeb, AtomicServiceEnhancedWebController }')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')

            Text('  from \'@atomicservice/ascfapi\'')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .margin({ left: 8 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .margin({ bottom: 12 })

          // 基础属性
          Column() {
            Text('基础属性')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('• src: 网页地址，支持本地($rawfile)和在线URL')
              .fontSize(12)
              .fontColor('#666666')

            Text('• controller: AtomicServiceEnhancedWebController')
              .fontSize(12)
              .fontColor('#666666')

            Text('• navPathStack: NavPathStack（NavDestination中需要）')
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

            Text('1. 加载本地 HTML')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 4 })

            Text('AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  src: $rawfile("index.html"),')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  controller: this.controller')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('})')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 8 })

            Text('2. 加载在线网页')
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .margin({ bottom: 4 })

            Text('AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  src: "https://example.com",')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  controller: this.controller')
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
          .margin({ bottom: 12 })

          // 通过 URL 参数传递数据
          Column() {
            Text('通过 URL 参数传递数据')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('在元服务中，推荐通过 URL 参数将数据传递给 H5：')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
              .margin({ bottom: 8 })

            Text('let params = { authCode: "xxx", userId: "123" };')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('let url = `https://example.com?authcode=${params.authCode}`;')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('注意: 请勿在 URL 参数中传递敏感信息')
              .fontSize(11)
              .fontColor('#FF9500')
              .width('100%')
              .margin({ top: 4 })
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding(12)
          .backgroundColor('#FFF9F0')
          .borderRadius(8)
          .border({ width: 1, color: '#FFE0B2' })
          .margin({ bottom: 12 })

          // NavDestination 容器
          Column() {
            Text('NavDestination 容器中使用')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('在 NavDestination 中使用时需要传入 navPathStack：')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')

            Text('NavDestination() {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    src: $rawfile("index.html"),')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    controller: this.controller,')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    navPathStack: this.navPathStack')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  })')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('}')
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
