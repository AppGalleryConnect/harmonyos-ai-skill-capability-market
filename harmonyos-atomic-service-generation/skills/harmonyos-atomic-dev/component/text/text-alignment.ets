/**
 * text-alignment — Text 对齐与排版
 * 展示 textAlign / textCase / baselineOffset / textIndent
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextAlignment {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 对齐与排版')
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

        // 1. textAlign
        Text('1. textAlign 文本对齐')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Column() {
            Text('左对齐 (Start)')
              .textAlign(TextAlign.Start)
              .fontSize(14)
              .fontColor('#333333')
              .width('100%')
              .backgroundColor('#F0F0F0')
              .padding(8)
              .borderRadius(4)
          }

          Column() {
            Text('居中对齐 (Center)')
              .textAlign(TextAlign.Center)
              .fontSize(14)
              .fontColor('#333333')
              .width('100%')
              .backgroundColor('#F0F0F0')
              .padding(8)
              .borderRadius(4)
          }

          Column() {
            Text('右对齐 (End)')
              .textAlign(TextAlign.End)
              .fontSize(14)
              .fontColor('#333333')
              .width('100%')
              .backgroundColor('#F0F0F0')
              .padding(8)
              .borderRadius(4)
          }
        }
        .width('90%')

        // 2. textCase
        Text('2. textCase 大小写转换')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('hello world (Normal)')
            .textCase(TextCase.Normal)
            .fontSize(15)
            .fontColor('#333333')
          Text('hello world (LowerCase)')
            .textCase(TextCase.LowerCase)
            .fontSize(15)
            .fontColor('#333333')
          Text('hello world (UpperCase)')
            .textCase(TextCase.UpperCase)
            .fontSize(15)
            .fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. baselineOffset
        Text('3. baselineOffset 基线偏移')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row() {
            Text('正常基线 ')
              .fontSize(14)
              .fontColor('#333333')
            Text('上移10')
              .fontSize(14)
              .fontColor('#007DFF')
              .baselineOffset(10)
            Text(' 正常')
              .fontSize(14)
              .fontColor('#333333')
          }
          Row() {
            Text('正常基线 ')
              .fontSize(14)
              .fontColor('#333333')
            Text('下移10')
              .fontSize(14)
              .fontColor('#FF4444')
              .baselineOffset(-10)
            Text(' 正常')
              .fontSize(14)
              .fontColor('#333333')
          }
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 4. textIndent
        Text('4. textIndent 首行缩进')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Column() {
            Text('无缩进: 这是一段示例文本，用于展示首行缩进效果。通过textIndent属性可以设置首行的缩进距离。')
              .fontSize(14)
              .fontColor('#333333')
              .width('100%')
          }.padding(8).backgroundColor('#F0F0F0').borderRadius(4)

          Column() {
            Text('缩进24: 这是一段示例文本，用于展示首行缩进效果。通过textIndent属性可以设置首行的缩进距离。')
              .fontSize(14)
              .fontColor('#333333')
              .textIndent(24)
              .width('100%')
          }.padding(8).backgroundColor('#F0F0F0').borderRadius(4)

          Column() {
            Text('缩进48: 这是一段示例文本，用于展示首行缩进效果。通过textIndent属性可以设置首行的缩进距离。')
              .fontSize(14)
              .fontColor('#333333')
              .textIndent(48)
              .width('100%')
          }.padding(8).backgroundColor('#F0F0F0').borderRadius(4)
        }
        .width('90%')

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('对齐排版属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  textAlign(TextAlign) — Start/Center/End/Justify')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  textCase(TextCase) — Normal/LowerCase/UpperCase')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  baselineOffset(number|ResourceStr) — 基线偏移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  textIndent(Length) — 首行缩进 (API 10+)')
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
