/**
 * toast-basic — Toast 基础用法
 * 展示 showToast 的 message、duration、bottom 基础参数
 * 元服务兼容性：promptAction.showToast 从 API 11+ 可用
 */
import { promptAction } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ToastBasic {
  @Local resultLog: string = '等待操作...'
  @Local toastDuration: number = 2000
  @Local toastBottom: number = 80
  @Local toastMessage: string = '操作成功'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Toast 基础用法')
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

        // ---- 1. 最简 Toast ----
        Text('1. 最简 Toast (仅 message)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('显示最简 Toast')
            .fontSize(13)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: 'Hello Toast!'
                })
                this.appendLog('最简 Toast 已显示')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 自定义 duration ----
        Text('2. 自定义 duration (持续时间)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`持续时间: ${this.toastDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+500ms')
            .fontSize(12)
            .onClick(() => {
              this.toastDuration = Math.min(this.toastDuration + 500, 10000)
            })
          Button('-500ms')
            .fontSize(12)
            .onClick(() => {
              this.toastDuration = Math.max(this.toastDuration - 500, 1500)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button(`显示 Toast (${this.toastDuration}ms)`)
            .fontSize(13)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: `Toast 显示 ${this.toastDuration}ms`,
                  duration: this.toastDuration
                })
                this.appendLog(`Toast 显示, duration=${this.toastDuration}ms`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('边界值 1500ms')
            .fontSize(12)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '最小持续时间 1500ms',
                  duration: 1500
                })
                this.appendLog('边界 1500ms Toast')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 自定义 bottom ----
        Text('3. 自定义 bottom (底部间距)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`bottom: ${this.toastBottom}vp`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+20')
            .fontSize(12)
            .onClick(() => {
              this.toastBottom = Math.min(this.toastBottom + 20, 300)
            })
          Button('-20')
            .fontSize(12)
            .onClick(() => {
              this.toastBottom = Math.max(this.toastBottom - 20, 20)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button(`bottom=${this.toastBottom} Toast`)
            .fontSize(13)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: `底部间距 ${this.toastBottom}vp`,
                  duration: 2000,
                  bottom: this.toastBottom
                })
                this.appendLog(`Toast 显示, bottom=${this.toastBottom}vp`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 自定义 message ----
        Text('4. 自定义消息文本')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          TextInput({ placeholder: '输入 Toast 消息', text: this.toastMessage })
            .width('60%')
            .fontSize(13)
            .onChange((value: string) => {
              this.toastMessage = value
            })
          Button('显示')
            .fontSize(13)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: this.toastMessage || '默认消息',
                  duration: 2000
                })
                this.appendLog(`Toast: "${this.toastMessage}"`)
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
          Text('可用 API (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  promptAction.showToast(options) — 显示即时反馈')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('ShowToastOptions 基础参数:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  message: Resource (必填) — 显示的文本')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  duration: number (可选) — 持续时间, 默认1500ms, 范围[1500,10000]')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  bottom: string|number (可选) — 距导航条高度, 默认80vp')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  duration < 1500 自动取默认值 1500ms')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  duration > 10000 自动取上限 10000ms')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  Toast 字体最大放大倍数为 2')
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
