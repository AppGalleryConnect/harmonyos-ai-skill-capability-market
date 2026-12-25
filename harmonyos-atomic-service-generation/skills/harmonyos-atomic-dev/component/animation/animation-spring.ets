/**
 * 动画-弹簧曲线 — curves.springMotion / curves.responsiveSpringMotion
 * 展示弹簧曲线实现物理弹性动画和跟手动画效果
 * 元服务兼容性：curves.springMotion API 11+ 可用
 */
import { curves } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct SpringCurveAnimation {
  @Local resultLog: string = '等待操作...'
  @Local boxScale: number = 1.0
  @Local boxTranslateX: number = 0
  @Local boxTranslateY: number = 0
  @Local boxRotate: number = 0
  @Local boxWidth: number = 80
  @Local stiffness: number = 0.6
  @Local damping: number = 0.8

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('curves.springMotion 弹簧曲线')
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

        // 弹簧动画展示区
        Text('1. 弹簧曲线动画效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(this.boxWidth)
            .height(this.boxWidth)
            .backgroundColor('#FF5722')
            .borderRadius(12)
            .scale({ x: this.boxScale, y: this.boxScale })
            .rotate({ angle: this.boxRotate })
            .translate({ x: this.boxTranslateX, y: this.boxTranslateY })
        }
        .width('90%')
        .height(200)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        // 弹簧参数
        Text('2. 弹簧参数')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`stiffness: ${this.stiffness.toFixed(1)}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+0.1')
            .fontSize(12)
            .onClick(() => {
              this.stiffness = Math.min(this.stiffness + 0.1, 1.0)
              this.appendLog(`stiffness → ${this.stiffness.toFixed(1)}`)
            })
          Button('-0.1')
            .fontSize(12)
            .onClick(() => {
              this.stiffness = Math.max(this.stiffness - 0.1, 0.1)
              this.appendLog(`stiffness → ${this.stiffness.toFixed(1)}`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`damping: ${this.damping.toFixed(1)}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+0.1')
            .fontSize(12)
            .onClick(() => {
              this.damping = Math.min(this.damping + 0.1, 1.0)
              this.appendLog(`damping → ${this.damping.toFixed(1)}`)
            })
          Button('-0.1')
            .fontSize(12)
            .onClick(() => {
              this.damping = Math.max(this.damping - 0.1, 0.1)
              this.appendLog(`damping → ${this.damping.toFixed(1)}`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 操作按钮
        Text('3. 操作')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          Button('弹簧缩放')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  curve: curves.springMotion(this.stiffness, this.damping)
                }, () => {
                  this.boxScale = this.boxScale === 1.0 ? 1.8 : 1.0
                })
                this.appendLog(`弹簧缩放 → ${this.boxScale === 1.0 ? 1.8 : 1.0}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('弹簧平移')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  curve: curves.springMotion(this.stiffness, this.damping)
                }, () => {
                  this.boxTranslateX = this.boxTranslateX === 0 ? 80 : 0
                })
                this.appendLog(`弹簧平移 → ${this.boxTranslateX === 0 ? 80 : 0}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('弹簧旋转')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  curve: curves.springMotion(this.stiffness, this.damping)
                }, () => {
                  this.boxRotate = this.boxRotate === 0 ? 180 : 0
                })
                this.appendLog(`弹簧旋转 → ${this.boxRotate === 0 ? 180 : 0}度`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          Button('弹簧组合')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  curve: curves.springMotion(this.stiffness, this.damping)
                }, () => {
                  this.boxScale = this.boxScale === 1.0 ? 1.5 : 1.0
                  this.boxRotate = this.boxRotate === 0 ? 90 : 0
                  this.boxTranslateX = this.boxTranslateX === 0 ? 50 : 0
                  this.boxWidth = this.boxWidth === 80 ? 120 : 80
                })
                this.appendLog('弹簧组合动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('属性弹簧')
            .fontSize(12)
            .onClick(() => {
              this.boxScale = this.boxScale === 1.0 ? 1.5 : 1.0
              this.appendLog('属性弹簧(animation) → 自动过渡')
            })

          Button('重置')
            .fontSize(12)
            .backgroundColor('#999999')
            .onClick(() => {
              this.boxScale = 1.0
              this.boxTranslateX = 0
              this.boxTranslateY = 0
              this.boxRotate = 0
              this.boxWidth = 80
              this.appendLog('已重置')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 属性弹簧展示
        Text('4. animation + springMotion 属性弹簧')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(this.boxWidth)
            .height(this.boxWidth)
            .backgroundColor('#00BCD4')
            .borderRadius(12)
            .scale({ x: this.boxScale, y: this.boxScale })
            .animation({ curve: curves.springMotion(this.stiffness, this.damping) })
        }
        .width('90%')
        .height(150)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignContent(Alignment.Center)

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
          Text('  curves.springMotion(stiffness?, damping?) — 离手弹簧曲线')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  curves.responsiveSpringMotion(stiffness?, damping?) — 跟手弹簧')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  stiffness — 弹簧刚度(0.0~1.0)，越大回弹越快')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  damping — 阻尼系数(0.0~1.0)，越大振荡越少')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  适合与 animateTo 或 animation 配合使用')
            .fontSize(12)
            .fontColor('#999999')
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
