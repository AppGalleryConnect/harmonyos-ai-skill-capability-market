/**
 * text-basic — Text 基础用法
 * 展示 Text(content) 的字符串、Resource、空内容等基础场景
 * 元服务兼容性：Text 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextBasic {
  @Local resultLog: string = '等待操作...'
  @Local dynamicText: string = '动态文本内容'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 基础用法')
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

        // 1. 最简 Text
        Text('1. 最简 Text (字符串内容)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Text('Hello HarmonyOS!')
            .fontSize(18)
            .fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. 动态内容绑定
        Text('2. 动态内容绑定')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          TextInput({ placeholder: '输入文本内容', text: this.dynamicText })
            .width('100%')
            .fontSize(13)
            .onChange((value: string) => {
              this.dynamicText = value
              this.appendLog(`内容更新: ${value}`)
            })
          Text(this.dynamicText)
            .fontSize(18)
            .fontColor('#007DFF')
            .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. 空 Text
        Text('3. 空 Text (无内容)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row() {
          Text()
            .width(200)
            .height(40)
            .backgroundColor('#F0F0F0')
            .borderRadius(8)
            .textAlign(TextAlign.Center)
          Text('← 空Text占位')
            .fontSize(12)
            .fontColor('#999999')
            .margin({ left: 8 })
        }
        .width('90%')

        // 4. 多行文本
        Text('4. 多行文本 (含换行符)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text('第一行文本内容\n第二行文本内容\n第三行文本内容')
            .fontSize(15)
            .fontColor('#333333')
            .lineHeight(24)
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Text 接口 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Text(content?: string | Resource)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  content — 文本内容，支持string和Resource')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  支持 \\n 换行')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  空Text不显示内容但可设置尺寸占位')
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
