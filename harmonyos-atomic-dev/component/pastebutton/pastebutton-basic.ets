/**
 * pastebutton-basic — PasteButton 安全粘贴控件基础用法
 * 展示 PasteButton()、PasteButton(options)、onClick 回调
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct PasteButtonBasic {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private handlePaste: PasteButtonCallback =
    (event: ClickEvent, result: PasteButtonOnClickResult, error?: BusinessError<void>) => {
      if (result === PasteButtonOnClickResult.SUCCESS) {
        this.appendLog('粘贴授权成功')
      } else {
        this.appendLog(`粘贴授权失败: code=${error?.code}, msg=${error?.message}`)
      }
    }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('PasteButton 安全粘贴控件')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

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

        // ---- 1. 默认样式 ----
        Text('1. 默认样式 (图标+文字+背景)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        PasteButton()
          .onClick(this.handlePaste)

        // ---- 2. 仅图标 ----
        Text('2. 仅图标')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        PasteButton({ icon: PasteIconStyle.LINES })
          .onClick(this.handlePaste)

        // ---- 3. 图标+文字+胶囊按钮 ----
        Text('3. 图标+文字+胶囊按钮')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        PasteButton({ icon: PasteIconStyle.LINES, text: PasteDescription.PASTE, buttonType: ButtonType.Capsule })
          .onClick(this.handlePaste)

        // 注意事项
        Column() {
          Text('安全控件约束')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('1. 不支持通用属性，仅继承安全控件通用属性')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('2. 不支持通用事件，仅支持 onClick')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('3. icon/text 至少传入一个，否则使用默认样式')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('4. 背景色 alpha 低于 0x1a 会被系统强制调整为 0xff')
            .fontSize(12)
            .fontColor('#FF6B00')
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
          Text('PasteButton (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  PasteButton() — 默认样式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  PasteButton({ icon?, text?, buttonType? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  icon: PasteIconStyle.LINES')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  text: PasteDescription.PASTE')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  buttonType: ButtonType.Capsule / Normal / Circle')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .onClick(PasteButtonCallback)')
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
