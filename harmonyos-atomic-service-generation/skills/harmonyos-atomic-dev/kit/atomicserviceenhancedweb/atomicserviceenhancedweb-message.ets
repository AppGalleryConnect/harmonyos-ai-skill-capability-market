/**
 * AtomicServiceEnhancedWeb - 消息通信场景（不支持）
 * 说明：AtomicServiceEnhancedWeb 组件需要 @atomicservice/ascfapi 依赖
 */

import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'Message';

@Entry
@ComponentV2
struct  Message {
  build() {
    Scroll() {
      Column() {
        // 标题区
        Text('消息通信')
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

          Text('消息通信功能需要元服务专用依赖')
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

        // 通信方式说明
        Column() {
          Text('通信方式')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .margin({ bottom: 12 })

          // onMessage 事件
          Column() {
            Text('1. onMessage 事件')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('ArkTS 端接收 H5 发送的消息')
              .fontSize(12)
              .fontColor('#666666')

            Text('H5 端调用: has.asWeb.postMessage(data)')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12, top: 4 })

            Text('ArkTS 端: onMessage: (event) => { ... }')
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

          // URL 参数传递
          Column() {
            Text('2. URL 参数传递')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('ArkTS 向 H5 传递数据的主要方式')
              .fontSize(12)
              .fontColor('#666666')

            Text('通过在 src URL 中添加参数实现')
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

          // 路由跳转
          Column() {
            Text('3. 路由跳转')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('H5 跳转到 ArkTS 页面')
              .fontSize(12)
              .fontColor('#666666')

            Text('H5 端: has.navPathStack.pushPath(...)')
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

          // 注意事项
          Column() {
            Text('注意事项')
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .margin({ bottom: 8 })

            Text('1. 不支持 registerJavaScriptProxy')
              .fontSize(12)
              .fontColor('#FF3B30')

            Text('   无法在 H5 中直接调用 ArkTS 方法')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('2. 不支持 runJavaScript')
              .fontSize(12)
              .fontColor('#FF3B30')

            Text('   无法从 ArkTS 执行 H5 脚本')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('3. H5 需要安装 JS SDK')
              .fontSize(12)
              .fontColor('#34C759')

            Text('   npm install @atomicservice/aseweb-sdk')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })

            Text('4. 请勿在 URL 参数中传递敏感信息')
              .fontSize(12)
              .fontColor('#FF9500')

            Text('   敏感信息应通过服务端对接获取')
              .fontSize(11)
              .fontColor('#999999')
              .margin({ left: 12 })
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

            Text('// ArkTS 接收消息')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')

            Text('AtomicServiceEnhancedWeb({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  src: $rawfile("index.html"),')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  onMessage: (event) => {')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('    console.log("收到消息:", event.data);')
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
              .margin({ bottom: 8 })

            Text('// H5 发送消息')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')

            Text('has.asWeb.postMessage({')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  data: { name: "Test", value: 123 },')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('  callback: (err, res) => { ... }')
              .fontSize(11)
              .fontColor('#333333')
              .width('100%')

            Text('});')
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
