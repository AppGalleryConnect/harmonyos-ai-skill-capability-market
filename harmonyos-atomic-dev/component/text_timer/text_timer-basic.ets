/**
 * text_timer-basic — TextTimer 基础正计时
 * 展示正计时模式 + TextTimerController 控制器(start/pause/reset)
 * 元服务兼容性：TextTimer + Controller 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerBasic {
  @Local resultLog: string = '等待操作...'
  @Local timerFormat: string = 'mm:ss.SS'
  private textTimerController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 基础正计时')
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

        // 计时器显示
        Column() {
          TextTimer({ controller: this.textTimerController })
            .format(this.timerFormat)
            .fontColor('#333333')
            .fontSize(48)
            .onTimer((utc: number, elapsedTime: number) => {
              this.appendLog(`utc=${utc}, elapsed=${elapsedTime}`)
            })
        }
        .width('90%')
        .height(120)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 控制按钮
        Text('计时器控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('开始')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.textTimerController.start()
                this.appendLog('计时器已开始')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`开始失败: code=${err.code}, msg=${err.message}`)
              }
            })
          Button('暂停')
            .fontSize(14)
            .backgroundColor('#FF9800')
            .onClick(() => {
              try {
                this.textTimerController.pause()
                this.appendLog('计时器已暂停')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`暂停失败: code=${err.code}, msg=${err.message}`)
              }
            })
          Button('重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.textTimerController.reset()
                this.appendLog('计时器已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`重置失败: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 格式切换
        Text('显示格式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('mm:ss.SS')
            .fontSize(12)
            .backgroundColor(this.timerFormat === 'mm:ss.SS' ? '#007DFF' : '#CCCCCC')
            .fontColor(this.timerFormat === 'mm:ss.SS' ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.timerFormat = 'mm:ss.SS'
              this.appendLog('格式切换: mm:ss.SS')
            })
          Button('HH:mm:ss')
            .fontSize(12)
            .backgroundColor(this.timerFormat === 'HH:mm:ss' ? '#007DFF' : '#CCCCCC')
            .fontColor(this.timerFormat === 'HH:mm:ss' ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.timerFormat = 'HH:mm:ss'
              this.appendLog('格式切换: HH:mm:ss')
            })
          Button('ss.SS')
            .fontSize(12)
            .backgroundColor(this.timerFormat === 'ss.SS' ? '#007DFF' : '#CCCCCC')
            .fontColor(this.timerFormat === 'ss.SS' ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.timerFormat = 'ss.SS'
              this.appendLog('格式切换: ss.SS')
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
          Text('  TextTimer(options?) — 文本计时器组件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TextTimerController.start() — 开始计时')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TextTimerController.pause() — 暂停计时')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TextTimerController.reset() — 重置计时器')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  format(value: string) — 设置显示格式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('默认行为:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  isCountDown=false 正计时, 从0开始递增')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  默认格式 HH:mm:ss.SS')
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
