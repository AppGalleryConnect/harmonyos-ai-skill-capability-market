/**
 * 动画-转场动画 — TransitionEffect 出现/消失转场
 * 展示 transition + TransitionEffect 实现组件出现消失动画
 * 元服务兼容性：transition 接口 API 10+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TransitionAnimation {
  @Local resultLog: string = '等待操作...'
  @Local showBox1: boolean = true
  @Local showBox2: boolean = true
  @Local showBox3: boolean = true
  @Local showBox4: boolean = true
  @Local animDuration: number = 600

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TransitionEffect 转场动画')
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

        // 参数控制区
        Text('1. 动画参数')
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

        // 透明度转场
        Text('2. OPACITY 透明度转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showBox1) {
            Column()
              .width(100)
              .height(100)
              .backgroundColor('#E91E63')
              .borderRadius(12)
              .transition(
                TransitionEffect.OPACITY
                  .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
              )
          }
        }
        .width('90%')
        .height(140)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showBox1 ? '消失' : '出现')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showBox1 = !this.showBox1
              })
              this.appendLog(`OPACITY转场 → ${this.showBox1 ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // SLIDE 滑动转场
        Text('3. SLIDE + combine 组合转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showBox2) {
            Column()
              .width(100)
              .height(100)
              .backgroundColor('#2196F3')
              .borderRadius(12)
              .transition(
                TransitionEffect.SLIDE
                  .combine(TransitionEffect.scale({ x: 0, y: 0 }))
                  .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
              )
          }
        }
        .width('90%')
        .height(140)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showBox2 ? '消失' : '出现')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showBox2 = !this.showBox2
              })
              this.appendLog(`SLIDE+scale组合转场 → ${this.showBox2 ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // translate 平移转场
        Text('4. translate 平移转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showBox3) {
            Column()
              .width(100)
              .height(100)
              .backgroundColor('#FF9800')
              .borderRadius(12)
              .transition(
                TransitionEffect.translate({ y: 150 })
                  .combine(TransitionEffect.OPACITY)
                  .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
              )
          }
        }
        .width('90%')
        .height(140)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showBox3 ? '消失' : '出现')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showBox3 = !this.showBox3
              })
              this.appendLog(`translate转场 → ${this.showBox3 ? '消失' : '出现'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // rotate 旋转转场
        Text('5. rotate 旋转+缩放转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (this.showBox4) {
            Column()
              .width(100)
              .height(100)
              .backgroundColor('#4CAF50')
              .borderRadius(12)
              .transition(
                TransitionEffect.rotate({ angle: 360 })
                  .combine(TransitionEffect.scale({ x: 0, y: 0 }))
                  .combine(TransitionEffect.OPACITY)
                  .animation({ duration: this.animDuration, curve: Curve.EaseInOut })
              )
          }
        }
        .width('90%')
        .height(140)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.showBox4 ? '消失' : '出现')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({ duration: this.animDuration }, () => {
                this.showBox4 = !this.showBox4
              })
              this.appendLog(`rotate+scale+opacity转场 → ${this.showBox4 ? '消失' : '出现'}`)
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
          Text('可用 API (元服务 API 10+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  TransitionEffect.OPACITY — 透明度转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.SLIDE — 滑动转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.translate({y}) — 平移转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.rotate({angle}) — 旋转转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.scale({x,y}) — 缩放转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .combine(effect) — 组合多个转场效果')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .animation(AnimateParam) — 设置转场动画参数')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .transition(effect) — 绑定到组件上')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TransitionEffect.asymmetric(appear, disappear) — 非对称转场')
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
