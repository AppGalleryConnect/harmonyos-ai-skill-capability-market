/**
 * text_timer-event — TextTimer 事件回调
 * 展示 onTimer 事件的 utc/elapsedTime 参数及自动启动
 * 元服务兼容性：onTimer 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerEvent {
  @Local resultLog: string = '等待操作...'
  @Local elapsedSeconds: number = 0
  @Local utcValue: number = 0
  @Local tickCount: number = 0
  private textTimerController: TextTimerController = new TextTimerController()
  private countdownController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 事件回调')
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

        // 正计时 onTimer
        Text('1. 正计时 — onTimer 回调')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          TextTimer({ controller: this.textTimerController })
            .format('mm:ss.SS')
            .fontSize(36)
            .fontColor('#333333')
            .onTimer((utc: number, elapsedTime: number) => {
              this.utcValue = utc
              this.elapsedSeconds = elapsedTime
              this.tickCount++
            })

          Row({ space: 16 }) {
            Column() {
              Text('utc')
                .fontSize(11)
                .fontColor('#999999')
              Text(`${this.utcValue}`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
            }
            Column() {
              Text('elapsedTime')
                .fontSize(11)
                .fontColor('#999999')
              Text(`${this.elapsedSeconds}`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor('#00B578')
            }
            Column() {
              Text('tick次数')
                .fontSize(11)
                .fontColor('#999999')
              Text(`${this.tickCount}`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor('#FF9800')
            }
          }
          .margin({ top: 8 })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        Row({ space: 12 }) {
          Button('开始')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.textTimerController.start()
                this.tickCount = 0
                this.appendLog('正计时已开始')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('暂停')
            .fontSize(14)
            .backgroundColor('#FF9800')
            .onClick(() => {
              try {
                this.textTimerController.pause()
                this.appendLog('正计时已暂停')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.textTimerController.reset()
                this.tickCount = 0
                this.elapsedSeconds = 0
                this.utcValue = 0
                this.appendLog('正计时已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 倒计时 onTimer
        Text('2. 倒计时 — onTimer 回调 (30秒)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          TextTimer({ isCountDown: true, count: 30000, controller: this.countdownController })
            .format('mm:ss.SS')
            .fontSize(36)
            .fontColor('#FF4444')
            .onTimer((utc: number, elapsedTime: number) => {
              const remaining = Math.max(0, 300 - elapsedTime)
              this.appendLog(`倒计时: 剩余 ${(remaining / 10).toFixed(1)}秒`)
            })
        }
        .width('90%')
        .height(100)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        Row({ space: 12 }) {
          Button('开始倒计时')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.countdownController.start()
                this.appendLog('倒计时已开始(30秒)')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('重置倒计时')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.countdownController.reset()
                this.appendLog('倒计时已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 自动启动演示
        Text('3. 创建后自动启动 (onAppear)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Text('创建后立即计时，无需手动start')
            .fontSize(12)
            .fontColor('#666666')
            .margin({ bottom: 8 })
          AutoStartTimer()
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('onTimer 事件 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onTimer(utc: number, elapsedTime: number) => void')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  utc — Linux时间戳(格式最小单位)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  elapsedTime — 已经过时间(格式最小单位)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  锁屏/后台状态不会触发事件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  高精度format(SS)时回调间隔可能波动')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  自动启动: 在onAppear中调用controller.start()')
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

@ComponentV2
struct AutoStartTimer {
  private autoStartController: TextTimerController = new TextTimerController()

  build() {
    Row() {
      TextTimer({ controller: this.autoStartController })
        .format('mm:ss.SS')
        .fontSize(24)
        .fontColor('#007DFF')
        .onAppear(() => {
          this.autoStartController.start()
        })
    }
    .width('100%')
    .justifyContent(FlexAlign.Center)
  }
}
