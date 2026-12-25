/**
 * text-copy-event — Text 复制与选择
 * 展示 copyOption / selection / onCopy 事件
 * 元服务兼容性：copyOption 从 API 11+，onCopy 从 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextCopyEvent {
  @Local resultLog: string = '等待操作...'
  @Local selStart: number = 0
  @Local selEnd: number = 5

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 复制与选择')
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

        // 1. copyOption
        Text('1. copyOption 复制支持')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Text('可复制文本 — 长按选择复制')
            .fontSize(16)
            .fontColor('#333333')
            .copyOption(CopyOptions.LocalDevice)
            .onCopy((value: string) => {
              this.appendLog(`onCopy: "${value}"`)
            })

          Text('不可复制文本 — Inactive')
            .fontSize(16)
            .fontColor('#999999')
            .copyOption(CopyOptions.None)

          Text('跨设备可复制 — CrossDevice')
            .fontSize(16)
            .fontColor('#007DFF')
            .copyOption(CopyOptions.InApp)
            .onCopy((value: string) => {
              this.appendLog(`应用内复制: "${value}"`)
            })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. onCopy 事件
        Text('2. onCopy 复制事件')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text('长按此文本并复制，将触发 onCopy 回调')
            .fontSize(16)
            .fontColor('#333333')
            .copyOption(CopyOptions.LocalDevice)
            .onCopy((value: string) => {
              this.appendLog(`复制内容: "${value}"`)
            })
          Text('提示: 长按文本可选择并复制')
            .fontSize(12)
            .fontColor('#999999')
            .margin({ top: 4 })
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F0F7FF')
        .borderRadius(8)

        // 3. selection 区域选择
        Text('3. selection 文本选择区域')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Text(`start: ${this.selStart}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+5')
            .fontSize(12)
            .onClick(() => {
              this.selStart = Math.min(this.selStart + 5, 20)
              this.appendLog(`selStart = ${this.selStart}`)
            })
          Text(`end: ${this.selEnd}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+5')
            .fontSize(12)
            .onClick(() => {
              this.selEnd = Math.min(this.selEnd + 5, 30)
              this.appendLog(`selEnd = ${this.selEnd}`)
            })
        }
        .width('90%')

        Column() {
          Text('这是一段可选择的文本内容，用于演示 selection 区域选择功能。')
            .fontSize(16)
            .fontColor('#333333')
            .copyOption(CopyOptions.LocalDevice)
            .selection(this.selStart, this.selEnd)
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
          Text('复制选择属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  copyOption(CopyOptions) — None/LocalDevice/CrossDevice')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  selection(start, end) — 设置选择区域')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onCopy((value: string) => void) — 复制事件回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  需设置 copyOption 非 None 才能触发 onCopy')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  selection 需配合 copyOption 使用')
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
