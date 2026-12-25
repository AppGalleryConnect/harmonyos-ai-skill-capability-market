/**
 * text-adaptive — Text 自适应字号
 * 展示 minFontSize / maxFontSize / heightAdaptivePolicy
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextAdaptive {
  @Local resultLog: string = '等待操作...'
  @Local adaptivePolicy: TextHeightAdaptivePolicy = TextHeightAdaptivePolicy.MAX_LINES_FIRST

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private longText: string = '这是一段较长的文本，用于测试自适应字号效果。' +
    '当容器空间有限时，文本会自动缩小字号以适应显示区域。' +
    '通过 minFontSize 和 maxFontSize 可以控制字号缩放范围。'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 自适应字号')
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

        // 1. minFontSize + maxFontSize
        Text('1. minFontSize / maxFontSize 字号范围')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Text('固定宽度容器, maxLines=2, 字号10~20:')
            .fontSize(12)
            .fontColor('#999999')
          Text(this.longText)
            .fontSize(20)
            .fontColor('#333333')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .minFontSize(10)
            .maxFontSize(20)
            .width('100%')
            .height(60)
            .backgroundColor('#F8F8F8')
            .padding(8)
            .borderRadius(4)
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. 不同宽度对比
        Text('2. 不同容器宽度对比 (minFontSize=8, maxFontSize=20)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Column() {
            Text('宽度100%:')
              .fontSize(12)
              .fontColor('#999999')
            Text('自适应字号示例文本内容')
              .fontSize(20)
              .fontColor('#333333')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .minFontSize(8)
              .maxFontSize(20)
              .width('100%')
          }
          .padding(8)
          .backgroundColor('#F0F0F0')
          .borderRadius(4)

          Column() {
            Text('宽度70%:')
              .fontSize(12)
              .fontColor('#999999')
            Text('自适应字号示例文本内容')
              .fontSize(20)
              .fontColor('#333333')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .minFontSize(8)
              .maxFontSize(20)
              .width('70%')
          }
          .padding(8)
          .backgroundColor('#F0F0F0')
          .borderRadius(4)

          Column() {
            Text('宽度40%:')
              .fontSize(12)
              .fontColor('#999999')
            Text('自适应字号示例文本内容')
              .fontSize(20)
              .fontColor('#333333')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .minFontSize(8)
              .maxFontSize(20)
              .width('40%')
          }
          .padding(8)
          .backgroundColor('#F0F0F0')
          .borderRadius(4)
        }
        .width('90%')

        // 3. heightAdaptivePolicy
        Text('3. heightAdaptivePolicy 高度自适应策略')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('MaxLines')
            .fontSize(12)
            .backgroundColor(this.adaptivePolicy === TextHeightAdaptivePolicy.MAX_LINES_FIRST ? '#007DFF' : '#CCCCCC')
            .fontColor(this.adaptivePolicy === TextHeightAdaptivePolicy.MAX_LINES_FIRST ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.adaptivePolicy = TextHeightAdaptivePolicy.MAX_LINES_FIRST
              this.appendLog('策略: MaxLines')
            })
          Button('MinFontSize')
            .fontSize(12)
            .backgroundColor(this.adaptivePolicy === TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST ? '#007DFF' : '#CCCCCC')
            .fontColor(this.adaptivePolicy === TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.adaptivePolicy = TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST
              this.appendLog('策略: MinFontSize')
            })
          Button('LayoutConstraint')
            .fontSize(12)
            .backgroundColor(this.adaptivePolicy === TextHeightAdaptivePolicy.LAYOUT_CONSTRAINT_FIRST ? '#007DFF' : '#CCCCCC')
            .fontColor(this.adaptivePolicy === TextHeightAdaptivePolicy.LAYOUT_CONSTRAINT_FIRST ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.adaptivePolicy = TextHeightAdaptivePolicy.LAYOUT_CONSTRAINT_FIRST
              this.appendLog('策略: LayoutConstraint')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        Column() {
          Text(this.longText)
            .fontSize(16)
            .fontColor('#333333')
            .maxLines(3)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .minFontSize(10)
            .maxFontSize(16)
            .heightAdaptivePolicy(this.adaptivePolicy)
            .width('100%')
        }
        .width('90%')
        .height(80)
        .padding(8)
        .backgroundColor('#F0F0F0')
        .borderRadius(8)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('自适应属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  minFontSize(number|string|Resource) — 最小字号')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  maxFontSize(number|string|Resource) — 最大字号')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  heightAdaptivePolicy(TextHeightAdaptivePolicy)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    MaxLines — 优先满足最大行数, 字号自动调整')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    MinFontSize — 优先满足最小字号, 行数可超')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    LayoutConstraint — 布局约束优先')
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
