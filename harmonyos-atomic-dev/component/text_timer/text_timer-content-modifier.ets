/**
 * text_timer-content-modifier — TextTimer 自定义内容区
 * 展示 contentModifier 实现 ContentModifier<TextTimerConfiguration>
 * 元服务兼容性：contentModifier 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

class StopwatchModifier implements ContentModifier<TextTimerConfiguration> {
  applyContent(): WrappedBuilder<[TextTimerConfiguration]> {
    return wrapBuilder(stopwatchBuilder)
  }
}

@Builder
function stopwatchBuilder(config: TextTimerConfiguration) {
  Column() {
    Stack({ alignContent: Alignment.Center }) {
      Circle({ width: 120, height: 120 })
        .fill(config.started ? (config.isCountDown ? '#232323' : '#717171') : '#929292')
      Column({ space: 4 }) {
        Text(config.isCountDown ? '倒计时' : '正计时')
          .fontColor(Color.White)
          .fontSize(14)
        Text(
          config.isCountDown ?
            `剩余 ${Math.max(config.count / 1000 - config.elapsedTime / 100, 0).toFixed(1)}/${(config.count / 1000).toFixed(0)} 秒` :
            `${(config.elapsedTime / 100).toFixed(0)} 秒`
        )
          .fontColor(Color.White)
          .fontSize(16)
          .fontWeight(FontWeight.Bold)
      }
    }
  }
}

@ComponentV2
export struct TextTimerContentModifier {
  @Local resultLog: string = '等待操作...'
  private modifier: StopwatchModifier = new StopwatchModifier()
  private countDownController: TextTimerController = new TextTimerController()
  private countUpController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 自定义内容区')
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

        // 倒计时自定义内容
        Text('1. 倒计时 — 秒表样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          TextTimer({ isCountDown: true, count: 10000, controller: this.countDownController })
            .contentModifier(this.modifier)
            .onTimer((utc: number, elapsedTime: number) => {
              const remaining = Math.max(0, 100 - elapsedTime / 10)
              if (remaining <= 0) {
                this.appendLog('倒计时结束!')
              }
            })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 正计时自定义内容
        Text('2. 正计时 — 秒表样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          TextTimer({ isCountDown: false, controller: this.countUpController })
            .contentModifier(this.modifier)
            .onTimer((utc: number, elapsedTime: number) => {
              this.appendLog(`正计时: ${elapsedTime}`)
            })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 控制按钮
        Row({ space: 12 }) {
          Button('全部开始')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.countDownController.start()
                this.countUpController.start()
                this.appendLog('计时器已开始')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('全部暂停')
            .fontSize(14)
            .backgroundColor('#FF9800')
            .onClick(() => {
              try {
                this.countDownController.pause()
                this.countUpController.pause()
                this.appendLog('计时器已暂停')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('全部重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.countDownController.reset()
                this.countUpController.reset()
                this.appendLog('计时器已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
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
          Text('contentModifier (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  contentModifier(modifier: ContentModifier<TextTimerConfiguration>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('TextTimerConfiguration 属性:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  count: number — 倒计时总时长(毫秒)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  isCountDown: boolean — 是否倒计时')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  started: boolean — 是否已开始计时')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  elapsedTime: number — 经过的时长')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('用法:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  1. 自定义class实现ContentModifier<TextTimerConfiguration>')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  2. applyContent()返回wrapBuilder包装的@Builder')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  3. Builder参数接收TextTimerConfiguration')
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
