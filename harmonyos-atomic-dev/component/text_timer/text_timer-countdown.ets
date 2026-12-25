/**
 * text_timer-countdown — TextTimer 倒计时模式
 * 展示 isCountDown=true + count 参数配置
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerCountdown {
  @Local resultLog: string = '等待操作...'
  @Local countdownMs: number = 60000
  @Local isRunning: boolean = false
  private textTimerController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private formatMs(ms: number): string {
    const totalSec = Math.floor(ms / 1000)
    const min = Math.floor(totalSec / 60)
    const sec = totalSec % 60
    return `${min}分${sec}秒`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 倒计时模式')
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

        // 倒计时显示
        Column() {
          TextTimer({ isCountDown: true, count: this.countdownMs, controller: this.textTimerController })
            .format('mm:ss.SS')
            .fontColor('#FF4444')
            .fontSize(48)
            .fontWeight(FontWeight.Bold)
            .onTimer((utc: number, elapsedTime: number) => {
              const remaining = Math.max(0, this.countdownMs / 1000 - elapsedTime / 100)
              if (remaining <= 0) {
                this.appendLog('倒计时结束!')
                this.isRunning = false
              }
            })
        }
        .width('90%')
        .height(120)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 倒计时时长配置
        Text('倒计时设置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Text(`时长: ${this.formatMs(this.countdownMs)}`)
            .fontSize(13)
            .fontColor('#666666')
        }
        .width('90%')

        Row({ space: 8 }) {
          Button('10秒')
            .fontSize(12)
            .backgroundColor(this.countdownMs === 10000 ? '#007DFF' : '#CCCCCC')
            .fontColor(this.countdownMs === 10000 ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.textTimerController.reset()
              this.countdownMs = 10000
              this.isRunning = false
              this.appendLog('设置: 10秒倒计时')
            })
          Button('30秒')
            .fontSize(12)
            .backgroundColor(this.countdownMs === 30000 ? '#007DFF' : '#CCCCCC')
            .fontColor(this.countdownMs === 30000 ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.textTimerController.reset()
              this.countdownMs = 30000
              this.isRunning = false
              this.appendLog('设置: 30秒倒计时')
            })
          Button('1分钟')
            .fontSize(12)
            .backgroundColor(this.countdownMs === 60000 ? '#007DFF' : '#CCCCCC')
            .fontColor(this.countdownMs === 60000 ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.textTimerController.reset()
              this.countdownMs = 60000
              this.isRunning = false
              this.appendLog('设置: 1分钟倒计时')
            })
          Button('5分钟')
            .fontSize(12)
            .backgroundColor(this.countdownMs === 300000 ? '#007DFF' : '#CCCCCC')
            .fontColor(this.countdownMs === 300000 ? '#FFFFFF' : '#333333')
            .onClick(() => {
              this.textTimerController.reset()
              this.countdownMs = 300000
              this.isRunning = false
              this.appendLog('设置: 5分钟倒计时')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 控制按钮
        Row({ space: 12 }) {
          Button('开始')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.textTimerController.start()
                this.isRunning = true
                this.appendLog(`倒计时开始: ${this.formatMs(this.countdownMs)}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`开始失败: code=${err.code}`)
              }
            })
          Button('暂停')
            .fontSize(14)
            .backgroundColor('#FF9800')
            .onClick(() => {
              try {
                this.textTimerController.pause()
                this.isRunning = false
                this.appendLog('倒计时已暂停')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`暂停失败: code=${err.code}`)
              }
            })
          Button('重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.textTimerController.reset()
                this.isRunning = false
                this.appendLog('倒计时已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`重置失败: code=${err.code}`)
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
          Text('倒计时参数 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  isCountDown: boolean — true开启倒计时, 默认false')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  count: number — 倒计时总时长(毫秒), 仅isCountDown=true时生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  默认值: 60000ms (1分钟)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  范围: 0 < count < 86400000 (24小时)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  修改count后需reset才能生效')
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
