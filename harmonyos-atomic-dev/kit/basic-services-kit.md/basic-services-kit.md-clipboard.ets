/**
 * basic-services-kit.md-clipboard — 剪贴板复制粘贴
 * @kit.BasicServicesKit.pasteboard 模块的文本复制与粘贴功能
 * 元服务API: API 11+ 支持
 */
import { pasteboard, BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct BasicServicesKitClipboard {
  @Local resultText: string = '点击按钮复制或粘贴文本'
  @Local copyText: string = 'Hello 元服务剪贴板测试文本'
  @Local pasteText: string = ''
  @Local lastCopiedTime: string = '--:--:--'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('剪贴板复制粘贴')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('pasteboard.setData() / getData() / getSystemPasteboard()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('操作结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('最后复制时间: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.lastCopiedTime)
              .fontSize(12)
              .fontColor('#00B578')
          }
          .width('100%')
          if (this.pasteText) {
            Column() {
              Text('剪贴板内容: ')
                .fontSize(12)
                .fontColor('#999999')
              Text(this.pasteText)
                .fontSize(14)
                .fontColor('#333333')
            }
            .width('100%')
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 复制文本输入
        Text('复制文本')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextArea({ text: this.copyText, placeholder: '输入要复制的文本' })
          .width('90%')
          .height(80)
          .onChange((value: string) => {
            this.copyText = value
          })

        // 复制控制按钮
        Text('剪贴板控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('复制文本')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .onClick(() => this.copyToClipboard())
          Button('粘贴文本')
            .layoutWeight(1)
            .backgroundColor('#00B578')
            .borderRadius(8)
            .onClick(() => this.pasteFromClipboard())
        }
        .width('90%')

        // 注意事项
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务API从API 11开始支持')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 支持文本、HTML、URI、Want、PixelMap等内容')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 粘贴时需要检查剪贴板是否有内容')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 实际使用需在真机上测试剪贴板功能')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('import { pasteboard } from "@kit.BasicServicesKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('// 获取系统剪贴板')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let systemPasteboard = pasteboard.getSystemPasteboard()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 复制文本')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let pasteData = pasteboard.createData(')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  pasteboard.MIMETYPE_TEXT_PLAIN, text)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('systemPasteboard.setData(pasteData)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 粘贴文本')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let data = await systemPasteboard.getData()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let text = data.getPrimaryText()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 清空剪贴板')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('systemPasteboard.clear()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 11+ 支持')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
        }
        .alignItems(HorizontalAlign.Start)
        .margin({ left: 16, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }

  private async copyToClipboard(): Promise<void> {
    try {
      if (!this.copyText || this.copyText.trim() === '') {
        this.resultText = '请输入要复制的文本'
        return
      }

      let pasteData = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, this.copyText)
      let systemPasteboard = pasteboard.getSystemPasteboard()

      await systemPasteboard.setData(pasteData)

      let now = new Date()
      this.lastCopiedTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
      this.resultText = `复制成功: "${this.copyText.substring(0, 20)}${this.copyText.length > 20 ? '...' : ''}"`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `复制失败: [${err.code}] ${err.message}`
    }
  }

  private async pasteFromClipboard(): Promise<void> {
    try {
      let systemPasteboard = pasteboard.getSystemPasteboard()
      let pasteData = await systemPasteboard.getData()

      if (!pasteData) {
        this.resultText = '剪贴板为空'
        this.pasteText = ''
        return
      }

      let text = pasteData.getPrimaryText()

      if (!text) {
        this.resultText = '剪贴板中没有文本内容'
        this.pasteText = ''
        return
      }

      this.pasteText = text
      this.resultText = `粘贴成功: "${text.substring(0, 20)}${text.length > 20 ? '...' : ''}"`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `粘贴失败: [${err.code}] ${err.message}`
    }
  }
}