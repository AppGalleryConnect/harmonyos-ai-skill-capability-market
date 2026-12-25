/**
 * text_timer-font-style — TextTimer 字体样式
 * 展示 fontColor/fontSize/fontStyle/fontWeight/fontFamily 属性
 * 元服务兼容性：字体属性从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerFontStyle {
  @Local resultLog: string = '等待操作...'
  private textTimerController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 字体样式')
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

        // 1. fontColor 字体颜色
        Text('1. fontColor 字体颜色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('蓝色:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontColor(Color.Blue)
              .fontSize(24)
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('红色:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontColor('#FF4444')
              .fontSize(24)
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('绿色:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontColor('#00B578')
              .fontSize(24)
          }
          .width('100%')
          .padding({ left: 12, right: 12 })
        }
        .width('90%')
        .padding(8)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // 2. fontSize 字体大小
        Text('2. fontSize 字体大小')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('16fp:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontSize(16)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('30fp:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontSize(30)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('48fp:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontSize(48)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })
        }
        .width('90%')
        .padding(8)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // 3. fontStyle 字体样式
        Text('3. fontStyle 字体样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('Normal:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontStyle(FontStyle.Normal)
              .fontSize(24)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('Italic:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontStyle(FontStyle.Italic)
              .fontSize(24)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })
        }
        .width('90%')
        .padding(8)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // 4. fontWeight 字体粗细
        Text('4. fontWeight 字体粗细')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('Lighter:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontWeight(FontWeight.Lighter)
              .fontSize(24)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('Normal:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontWeight(FontWeight.Normal)
              .fontSize(24)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('Bolder:')
              .fontSize(12)
              .fontColor('#666666')
              .width(60)
            TextTimer({ controller: this.textTimerController })
              .fontWeight(FontWeight.Bolder)
              .fontSize(24)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })
        }
        .width('90%')
        .padding(8)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // 5. fontFamily 字体族
        Text('5. fontFamily 字体族')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Row({ space: 16 }) {
            Text('HarmonyOS Sans:')
              .fontSize(12)
              .fontColor('#666666')
              .width(120)
            TextTimer({ controller: this.textTimerController })
              .fontFamily('HarmonyOS Sans')
              .fontSize(20)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })

          Row({ space: 16 }) {
            Text('HMOS Color Emoji:')
              .fontSize(12)
              .fontColor('#666666')
              .width(120)
            TextTimer({ controller: this.textTimerController })
              .fontFamily('HMOS Color Emoji')
              .fontSize(20)
              .fontColor('#333333')
          }
          .width('100%')
          .padding({ left: 12, right: 12 })
        }
        .width('90%')
        .padding(8)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('字体属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  fontColor(ResourceColor) — 字体颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontSize(Length) — 字体大小')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontStyle(FontStyle) — Normal / Italic')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontWeight(FontWeight) — Lighter/Normal/Bold/Bolder/数值')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontFamily(ResourceStr) — 字体族名称')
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
