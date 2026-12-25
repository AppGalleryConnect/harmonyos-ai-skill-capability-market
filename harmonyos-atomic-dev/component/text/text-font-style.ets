/**
 * text-font-style — Text 字体样式
 * 展示 fontColor/fontSize/fontStyle/fontWeight/fontFamily/letterSpacing
 * 元服务兼容性：字体属性从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextFontStyle {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 字体样式')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 1. fontColor
        Text('1. fontColor 字体颜色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('蓝色').fontColor(Color.Blue).fontSize(16)
            Text('红色').fontColor('#FF4444').fontSize(16)
            Text('绿色').fontColor('#00B578').fontSize(16)
            Text('灰色').fontColor(Color.Gray).fontSize(16)
          }
          .width('100%')
          .justifyContent(FlexAlign.SpaceAround)
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. fontSize
        Text('2. fontSize 字体大小')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 6 }) {
          Text('12fp 文本').fontSize(12).fontColor('#333333')
          Text('16fp 文本').fontSize(16).fontColor('#333333')
          Text('20fp 文本').fontSize(20).fontColor('#333333')
          Text('28fp 文本').fontSize(28).fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. fontStyle
        Text('3. fontStyle 字体样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('Normal 正常样式').fontStyle(FontStyle.Normal).fontSize(16).fontColor('#333333')
          Text('Italic 斜体样式').fontStyle(FontStyle.Italic).fontSize(16).fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 4. fontWeight
        Text('4. fontWeight 字体粗细')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('Lighter (100)').fontWeight(FontWeight.Lighter).fontSize(16).fontColor('#333333')
          Text('Normal (400)').fontWeight(FontWeight.Normal).fontSize(16).fontColor('#333333')
          Text('Regular (400)').fontWeight(FontWeight.Regular).fontSize(16).fontColor('#333333')
          Text('Medium (500)').fontWeight(FontWeight.Medium).fontSize(16).fontColor('#333333')
          Text('Bold (700)').fontWeight(FontWeight.Bold).fontSize(16).fontColor('#333333')
          Text('Bolder (900)').fontWeight(FontWeight.Bolder).fontSize(16).fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 5. fontFamily
        Text('5. fontFamily 字体族')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('HarmonyOS Sans').fontFamily('HarmonyOS Sans').fontSize(16).fontColor('#333333')
          Text('HMOS Color Emoji').fontFamily('HMOS Color Emoji').fontSize(16).fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 6. letterSpacing
        Text('6. letterSpacing 字符间距')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('间距 0vp (默认)').letterSpacing(0).fontSize(16).fontColor('#333333')
          Text('间距 2vp').letterSpacing(2).fontSize(16).fontColor('#333333')
          Text('间距 5vp').letterSpacing(5).fontSize(16).fontColor('#333333')
          Text('间距 -1vp (紧凑)').letterSpacing(-1).fontSize(16).fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 7. lineHeight
        Text('7. lineHeight 行高')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Column() {
            Text('行高20: 多行文本示例\n第二行内容\n第三行内容')
              .lineHeight(20).fontSize(14).fontColor('#333333')
          }.width('100%').padding(8).backgroundColor('#F0F0F0').borderRadius(4)
          Column() {
            Text('行高30: 多行文本示例\n第二行内容\n第三行内容')
              .lineHeight(30).fontSize(14).fontColor('#333333')
          }.width('100%').padding(8).backgroundColor('#F0F0F0').borderRadius(4)
        }
        .width('90%')

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('字体属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  fontColor(ResourceColor) — 字体颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontSize(number|string|Resource) — 字体大小')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontStyle(FontStyle) — Normal/Italic')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontWeight(number|FontWeight|ResourceStr) — 字体粗细')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontFamily(string|Resource) — 字体族')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  letterSpacing(number|ResourceStr) — 字符间距')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  lineHeight(number|string|Resource) — 行高')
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
