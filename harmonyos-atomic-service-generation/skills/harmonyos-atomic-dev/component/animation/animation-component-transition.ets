/**
 * animation-component-transition — 组件内转场
 * 展示 TransitionEffect 的 asymmetric、SLIDE_SWITCH、move 等高级转场用法
 * 元服务兼容性：transition 接口 API 10+，asymmetric/move API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct AnimationComponentTransition {
  @Local resultLog: string = '等待操作...'
  @Local showBox: boolean = true
  @Local showAsymmetric: boolean = true
  @Local showSlideSwitch: boolean = true
  @Local showMove: boolean = true
  @Local animDuration: number = 600

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('transition 组件内转场')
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

        // 参数
        Text('1. 参数调节')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`持续时间: ${this.animDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+100')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.min(this.animDuration + 100, 3000)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
          Button('-100')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.max(this.animDuration - 100, 100)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // asymmetric 非对称转场
        Text('2. asymmetric 非对称转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showAsymmetric) {
            Column() {
              Text('出现: 从右滑入+放大')
                .fontSize(12)
                .fontColor(Color.White)
            }
            .width(200)
            .height(80)
            .backgroundColor('#E91E63')
            .borderRadius(12)
            .justifyContent(FlexAlign.Center)
            .transition(
              TransitionEffect.asymmetric(
                TransitionEffect.OPACITY
                  .combine(TransitionEffect.translate({ x: 200 }))
                  .combine(TransitionEffect.scale({ x: 0.5, y: 0.5 }))
                  .animation({ duration: this.animDuration, curve: Curve.FastOutSlowIn }),
                TransitionEffect.OPACITY
                  .combine(TransitionEffect.translate({ x: -200 }))
                  .combine(TransitionEffect.scale({ x: 1.5, y: 1.5 }))
                  .animation({ duration: this.animDuration, curve: Curve.FastOutLinearIn })
              )
            )
          }
        }
        .width('90%')
        .height(120)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showAsymmetric ? '非对称消失' : '非对称出现')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showAsymmetric = !this.showAsymmetric
              })
              this.appendLog(`asymmetric → ${this.showAsymmetric ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // move 方向滑出
        Text('3. move 边缘滑出转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showMove) {
            Column() {
              Text('从底部滑入')
                .fontSize(12)
                .fontColor(Color.White)
            }
            .width(200)
            .height(80)
            .backgroundColor('#009688')
            .borderRadius(12)
            .justifyContent(FlexAlign.Center)
            .transition(
              TransitionEffect.move(TransitionEdge.BOTTOM)
                .combine(TransitionEffect.OPACITY)
                .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
            )
          }
        }
        .width('90%')
        .height(120)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showMove ? '向下滑出' : '从底滑入')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showMove = !this.showMove
              })
              this.appendLog(`move(BOTTOM) → ${this.showMove ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // SLIDE_SWITCH 收缩切换
        Text('4. SLIDE_SWITCH 收缩滑入滑出')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showSlideSwitch) {
            Column() {
              Text('SLIDE_SWITCH 效果')
                .fontSize(12)
                .fontColor(Color.White)
            }
            .width(200)
            .height(80)
            .backgroundColor('#673AB7')
            .borderRadius(12)
            .justifyContent(FlexAlign.Center)
            .transition(
              TransitionEffect.SLIDE_SWITCH
                .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
            )
          }
        }
        .width('90%')
        .height(120)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showSlideSwitch ? '收缩滑出' : '收缩滑入')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showSlideSwitch = !this.showSlideSwitch
              })
              this.appendLog(`SLIDE_SWITCH → ${this.showSlideSwitch ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('可用 API (元服务 API 10+/11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  TransitionEffect.asymmetric(appear, disappear) — 非对称转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.move(TransitionEdge) — 边缘滑入滑出')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEdge.TOP/BOTTOM/START/END — 四个方向')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.SLIDE_SWITCH — 收缩滑入滑出')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  transition(onFinish) — 转场完成回调 (API 12+)')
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
