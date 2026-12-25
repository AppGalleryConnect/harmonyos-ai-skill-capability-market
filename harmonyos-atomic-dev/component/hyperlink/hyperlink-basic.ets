/**
 * hyperlink-basic — Hyperlink 超链接基础用法
 * 展示 address, content, color 属性，Image 子组件
 * 元服务兼容性：Hyperlink 从 API 7+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct HyperlinkBasic {
  @Local resultLog: string = '等待操作...'
  @Local linkColor: string = '#ff007dff'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Hyperlink 超链接组件')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
            .maxLines(10)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. 文本超链接 ----
        Text('1. 文本超链接')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Hyperlink('https://developer.huawei.com', '访问华为开发者网站') {
          }
          .color(this.linkColor)
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 2. 颜色切换 ----
        Text('2. 自定义链接颜色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('蓝色')
            .fontSize(13)
            .backgroundColor('#ff007dff')
            .onClick(() => {
              this.linkColor = '#ff007dff'
              this.appendLog('颜色切换: 蓝色')
            })
          Button('红色')
            .fontSize(13)
            .backgroundColor('#ffe84026')
            .onClick(() => {
              this.linkColor = '#ffe84026'
              this.appendLog('颜色切换: 红色')
            })
          Button('绿色')
            .fontSize(13)
            .backgroundColor('#ff64bb5c')
            .onClick(() => {
              this.linkColor = '#ff64bb5c'
              this.appendLog('颜色切换: 绿色')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        Column() {
          Hyperlink('https://developer.huawei.com', '彩色链接示例') {
          }
          .color(this.linkColor)
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 3. 多个超链接 ----
        Text('3. 多个超链接')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 12 }) {
          Hyperlink('https://developer.huawei.com', 'HarmonyOS 开发者文档') {
          }
          .color('#ff007dff')

          Divider().width('100%')

          Hyperlink('https://www.example.com', '示例网站') {
          }
          .color('#ff564af7')

          Divider().width('100%')

          Hyperlink('https://www.example.org', '示例组织') {
          }
          .color('#ff64bb5c')
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 4. 带图片子组件 ----
        Text('4. 带图片子组件')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text('Hyperlink 可包含 Image 子组件，点击图片跳转')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
            .margin({ bottom: 8 })
        }
        .width('90%')
        .padding({ left: 16, right: 16, top: 8 })

        // 注意事项
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('1. 仅支持与系统浏览器配合使用')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('2. 跳转目标使用网络需申请 ohos.permission.INTERNET')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('3. 子组件存在时不显示 content 文本')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8 })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Hyperlink (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Hyperlink(address: string | Resource, content?: string | Resource) { }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .color(Color | number | string | Resource) — 链接文字颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  子组件: 可包含 Image')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  支持通用属性')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF9E6')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}
