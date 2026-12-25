/**
 * toast-position — Toast 位置控制
 * 展示 alignment 和 offset 参数控制 Toast 弹出位置
 * 元服务兼容性：alignment/offset 从 API 12+ 可用
 */
import { promptAction } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

class AlignmentItem {
  name: string = ''
  value: Alignment = Alignment.Center

  constructor(name: string, value: Alignment) {
    this.name = name
    this.value = value
  }
}

@ComponentV2
export struct ToastPosition {
  @Local resultLog: string = '等待操作...'
  @Local selectedAlignment: number = 0
  @Local offsetDx: number = 0
  @Local offsetDy: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private alignmentList: AlignmentItem[] = [
    new AlignmentItem('Top', Alignment.Top),
    new AlignmentItem('Center', Alignment.Center),
    new AlignmentItem('Bottom', Alignment.Bottom),
    new AlignmentItem('TopStart', Alignment.TopStart),
    new AlignmentItem('TopEnd', Alignment.TopEnd),
    new AlignmentItem('BottomStart', Alignment.BottomStart),
    new AlignmentItem('BottomEnd', Alignment.BottomEnd)
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Toast 位置控制')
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

        // ---- 1. alignment 对齐方式 ----
        Text('1. alignment 对齐方式 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('选择 Toast 弹出位置:')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
          ForEach(this.alignmentList, (item: AlignmentItem, index: number) => {
            Button(item.name)
              .fontSize(12)
              .height(32)
              .margin(4)
              .backgroundColor(this.selectedAlignment === index ? '#007DFF' : '#E0E0E0')
              .fontColor(this.selectedAlignment === index ? Color.White : '#333333')
              .onClick(() => {
                this.selectedAlignment = index
              })
          })
        }
        .width('90%')

        Row({ space: 12 }) {
          Button('显示 alignment Toast')
            .fontSize(13)
            .onClick(() => {
              const alignItem = this.alignmentList[this.selectedAlignment]
              try {
                promptAction.showToast({
                  message: `Toast 位置: ${alignItem.name}`,
                  duration: 2000,
                  alignment: alignItem.value
                })
                this.appendLog(`Toast alignment=${alignItem.name}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. offset 偏移量 ----
        Text('2. offset 偏移量 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('在 alignment 基础上叠加偏移 (单位: px):')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Text(`dx: ${this.offsetDx}px`)
            .fontSize(13)
            .fontColor('#666666')
          Button('dx+20')
            .fontSize(12)
            .onClick(() => {
              this.offsetDx += 20
            })
          Button('dx-20')
            .fontSize(12)
            .onClick(() => {
              this.offsetDx -= 20
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`dy: ${this.offsetDy}px`)
            .fontSize(13)
            .fontColor('#666666')
          Button('dy+20')
            .fontSize(12)
            .onClick(() => {
              this.offsetDy += 20
            })
          Button('dy-20')
            .fontSize(12)
            .onClick(() => {
              this.offsetDy -= 20
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('显示 offset Toast')
            .fontSize(13)
            .onClick(() => {
              const alignItem = this.alignmentList[this.selectedAlignment]
              try {
                promptAction.showToast({
                  message: `offset dx=${this.offsetDx} dy=${this.offsetDy}`,
                  duration: 2000,
                  alignment: alignItem.value,
                  offset: { dx: this.offsetDx, dy: this.offsetDy }
                })
                this.appendLog(`Toast ${alignItem.name} offset(${this.offsetDx},${this.offsetDy})`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 常用位置预设 ----
        Text('3. 常用位置预设')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('顶部居中')
            .fontSize(12)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '顶部居中 Toast',
                  duration: 2000,
                  alignment: Alignment.Top,
                  offset: { dx: 0, dy: 50 }
                })
                this.appendLog('顶部居中 Toast')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('底部偏右')
            .fontSize(12)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '底部偏右 Toast',
                  duration: 2000,
                  alignment: Alignment.BottomEnd,
                  offset: { dx: -20, dy: -100 }
                })
                this.appendLog('底部偏右 Toast')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('位置参数 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  alignment: Alignment — 对齐方式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offset: { dx: number, dy: number } — 偏移量(px)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  设置 alignment 后 bottom 参数不生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offset 仅支持 px 类型数值')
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
