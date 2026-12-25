/**
 * text-overflow — Text 溢出处理
 * 展示 textOverflow + maxLines、ellipsisMode、文本截断
 * 元服务兼容性：textOverflow/maxLines 从 API 11+，ellipsisMode 从 API 12+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextOverflowDemo {
  @Local resultLog: string = '等待操作...'
  @Local maxLinesValue: number = 2

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private longText: string = '这是一段很长的文本内容，用于演示文本溢出处理效果。' +
    '当文本内容超出容器宽度或最大行数限制时，可以通过 textOverflow 属性来控制显示方式。' +
    '支持裁剪(Clip)和省略号(Ellipsis)两种模式，配合 maxLines 使用。' +
    '在实际开发中，这种场景非常常见，比如列表项标题、消息摘要等。'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 溢出处理')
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

        // 1. Clip 模式
        Text('1. Clip 裁剪模式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Text(this.longText)
            .fontSize(14)
            .fontColor('#333333')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Clip })
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. Ellipsis 省略号模式
        Text('2. Ellipsis 省略号模式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text(this.longText)
            .fontSize(14)
            .fontColor('#333333')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. 动态 maxLines
        Text('3. 动态 maxLines 控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Text(`maxLines: ${this.maxLinesValue}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('-1')
            .fontSize(12)
            .onClick(() => {
              this.maxLinesValue = Math.max(1, this.maxLinesValue - 1)
              this.appendLog(`maxLines = ${this.maxLinesValue}`)
            })
          Button('+1')
            .fontSize(12)
            .onClick(() => {
              this.maxLinesValue = Math.min(10, this.maxLinesValue + 1)
              this.appendLog(`maxLines = ${this.maxLinesValue}`)
            })
        }
        .width('90%')

        Column() {
          Text(this.longText)
            .fontSize(14)
            .fontColor('#333333')
            .maxLines(this.maxLinesValue)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 4. 无 maxLines 限制
        Text('4. 无行数限制 (全文显示)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text(this.longText)
            .fontSize(14)
            .fontColor('#333333')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 5. 单行省略
        Text('5. 单行省略 (常见UI模式)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text('这是一个很长的标题文本，在列表中通常只显示一行，超出部分用省略号代替')
            .fontSize(14)
            .fontColor('#333333')
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .width('100%')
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
          Text('溢出属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  textOverflow({ overflow: TextOverflow })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TextOverflow: None / Clip / Ellipsis / Marquee')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  maxLines(number) — 最大行数')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  textOverflow 需配合 maxLines 使用')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ellipsisMode(API 12+) 控制省略号位置(头/中/尾)')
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
