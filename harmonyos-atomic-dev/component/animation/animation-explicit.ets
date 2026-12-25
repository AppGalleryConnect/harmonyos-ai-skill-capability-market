/**
 * 动画-显式动画 — animateTo 闭包动画
 * 展示 UIContext.animateTo 实现属性变化过渡动画
 * 元服务兼容性：animateTo 接口 API 11+ 可用，API 18 废弃全局调用改用 UIContext.animateTo
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct AnimateToExplicit {
  @Local resultLog: string = '等待操作...'
  @Local boxWidth: number = 100
  @Local boxHeight: number = 100
  @Local rotateAngle: number = 0
  @Local opacityVal: number = 1.0
  @Local translateX: number = 0
  @Local duration: number = 1000
  @Local delay: number = 0
  @Local iterations: number = 1

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('animateTo 显式动画')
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

        // 动画展示区
        Text('1. 动画效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(this.boxWidth)
            .height(this.boxHeight)
            .backgroundColor('#FF6B6B')
            .borderRadius(12)
            .rotate({ angle: this.rotateAngle })
            .opacity(this.opacityVal)
            .translate({ x: this.translateX })
        }
        .width('90%')
        .height(200)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        // 参数控制区
        Text('2. 参数调节')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`持续时间: ${this.duration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+200')
            .fontSize(12)
            .onClick(() => {
              this.duration = Math.min(this.duration + 200, 5000)
              this.appendLog(`持续时间 → ${this.duration}ms`)
            })
          Button('-200')
            .fontSize(12)
            .onClick(() => {
              this.duration = Math.max(this.duration - 200, 200)
              this.appendLog(`持续时间 → ${this.duration}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`延迟: ${this.delay}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+100')
            .fontSize(12)
            .onClick(() => {
              this.delay = Math.min(this.delay + 100, 2000)
              this.appendLog(`延迟 → ${this.delay}ms`)
            })
          Button('-100')
            .fontSize(12)
            .onClick(() => {
              this.delay = Math.max(this.delay - 100, 0)
              this.appendLog(`延迟 → ${this.delay}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`重复: ${this.iterations}次`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+1')
            .fontSize(12)
            .onClick(() => {
              this.iterations = Math.min(this.iterations + 1, 10)
              this.appendLog(`重复 → ${this.iterations}次`)
            })
          Button('-1')
            .fontSize(12)
            .onClick(() => {
              this.iterations = Math.max(this.iterations - 1, 1)
              this.appendLog(`重复 → ${this.iterations}次`)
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
          Button('缩放动画')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.duration,
                  delay: this.delay,
                  iterations: this.iterations,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('缩放动画完成')
                  }
                }, () => {
                  this.boxWidth = this.boxWidth === 100 ? 200 : 100
                  this.boxHeight = this.boxHeight === 100 ? 200 : 100
                })
                this.appendLog(`启动缩放动画 duration=${this.duration}ms`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('旋转动画')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.duration,
                  curve: Curve.Linear,
                  iterations: this.iterations,
                  onFinish: () => {
                    this.appendLog('旋转动画完成')
                  }
                }, () => {
                  this.rotateAngle = this.rotateAngle === 0 ? 360 : 0
                })
                this.appendLog(`启动旋转动画 → ${this.rotateAngle === 0 ? 360 : 0}度`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('平移动画')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.duration,
                  curve: Curve.FastOutSlowIn,
                  onFinish: () => {
                    this.appendLog('平移动画完成')
                  }
                }, () => {
                  this.translateX = this.translateX === 0 ? 80 : 0
                })
                this.appendLog(`启动平移动画 → ${this.translateX === 0 ? 80 : 0}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          Button('透明度动画')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.duration,
                  curve: Curve.Smooth,
                  onFinish: () => {
                    this.appendLog('透明度动画完成')
                  }
                }, () => {
                  this.opacityVal = this.opacityVal === 1.0 ? 0.2 : 1.0
                })
                this.appendLog(`启动透明度动画 → ${this.opacityVal === 1.0 ? 0.2 : 1.0}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('组合动画')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.duration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('组合动画完成')
                  }
                }, () => {
                  this.boxWidth = this.boxWidth === 100 ? 180 : 100
                  this.boxHeight = this.boxHeight === 100 ? 180 : 100
                  this.rotateAngle = this.rotateAngle === 0 ? 180 : 0
                  this.opacityVal = this.opacityVal === 1.0 ? 0.5 : 1.0
                  this.translateX = this.translateX === 0 ? 60 : 0
                })
                this.appendLog('启动组合动画(缩放+旋转+透明度+平移)')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('重置')
            .fontSize(12)
            .backgroundColor('#999999')
            .onClick(() => {
              this.boxWidth = 100
              this.boxHeight = 100
              this.rotateAngle = 0
              this.opacityVal = 1.0
              this.translateX = 0
              this.appendLog('已重置所有状态')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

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
          Text('  UIContext.animateTo(AnimateParam, () => void) — 显式动画接口')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.duration — 动画持续时间(ms)，默认1000')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.curve — 动画曲线(Curve枚举)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.delay — 延迟播放时间(ms)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.iterations — 播放次数，-1无限循环')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.playMode — PlayMode.Normal/Reverse/Alternate')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AnimateParam.onFinish — 播放完成回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: API 18 废弃全局 animateTo，推荐使用 UIContext.animateTo')
            .fontSize(12)
            .fontColor('#FF9800')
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
