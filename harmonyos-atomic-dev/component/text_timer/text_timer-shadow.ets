/**
 * text_timer-shadow — TextTimer 文字阴影
 * 展示 textShadow 属性设置多重阴影效果
 * 元服务兼容性：textShadow 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerShadow {
  @Local resultLog: string = '等待操作...'
  @Local shadowPreset: number = 0
  private textTimerController: TextTimerController = new TextTimerController()

  private shadowPresets: Array<Array<ShadowOptions>> = [
    [{ radius: 10, color: '#FF0000', offsetX: 10, offsetY: 0 }],
    [
      { radius: 10, color: Color.Red, offsetX: 10, offsetY: 0 },
      { radius: 10, color: Color.Black, offsetX: 20, offsetY: 0 }
    ],
    [
      { radius: 10, color: Color.Red, offsetX: 10, offsetY: 0 },
      { radius: 10, color: Color.Black, offsetX: 20, offsetY: 0 },
      { radius: 10, color: Color.Brown, offsetX: 30, offsetY: 0 }
    ],
    [
      { radius: 5, color: '#33007DFF', offsetX: 2, offsetY: 2 },
      { radius: 10, color: '#66007DFF', offsetX: 4, offsetY: 4 }
    ]
  ]
  private shadowNames: string[] = [
    '单色阴影',
    '双色阴影',
    '三色渐变',
    '蓝色柔和'
  ]

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 文字阴影')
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

        // 带阴影的计时器
        Column() {
          TextTimer({ isCountDown: true, count: 60000, controller: this.textTimerController })
            .format('mm:ss.SS')
            .fontSize(48)
            .textShadow(this.shadowPresets[this.shadowPreset])
        }
        .width('90%')
        .height(140)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 控制按钮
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
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.textTimerController.reset()
                this.appendLog('已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 阴影预设选择
        Text('阴影预设')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          ForEach(this.shadowNames, (name: string, index: number) => {
            Button(name)
              .fontSize(12)
              .backgroundColor(this.shadowPreset === index ? '#007DFF' : '#CCCCCC')
              .fontColor(this.shadowPreset === index ? '#FFFFFF' : '#333333')
              .onClick(() => {
                this.shadowPreset = index
                this.appendLog(`阴影切换: ${name}`)
              })
          }, (name: string) => name)
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 多重阴影效果对比
        Text('阴影效果对比')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 12 }) {
          Column() {
            Text('单色红色阴影')
              .fontSize(11)
              .fontColor('#999999')
            TextTimer({ controller: this.textTimerController })
              .fontSize(28)
              .textShadow([{ radius: 10, color: '#FF0000', offsetX: 10, offsetY: 0 }])
          }
          .width('100%')
          .padding(8)
          .backgroundColor('#F0F0F0')
          .borderRadius(8)

          Column() {
            Text('绿色柔和阴影')
              .fontSize(11)
              .fontColor('#999999')
            TextTimer({ controller: this.textTimerController })
              .fontSize(28)
              .textShadow([{ radius: 8, color: '#3300B578', offsetX: 3, offsetY: 3 }])
          }
          .width('100%')
          .padding(8)
          .backgroundColor('#F0F0F0')
          .borderRadius(8)
        }
        .width('90%')

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('textShadow 属性 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  textShadow(ShadowOptions | Array<ShadowOptions>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  radius: number — 模糊半径')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  color: ResourceColor — 阴影颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetX: number — X轴偏移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetY: number — Y轴偏移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  不支持fill字段, 不支持智能取色模式')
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
