/**
 * animation-immediate — animateToImmediately 显式动画立即下发
 * 展示 animateToImmediately 绕过 vsync 立即下发动画命令的能力
 * 元服务兼容性：animateToImmediately API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct AnimationImmediate {
  @Local resultLog: string = '等待操作...'
  @Local boxWidth: number = 200
  @Local boxHeight: number = 80
  @Local boxOpacity: number = 0.3
  @Local bgColor: ResourceColor = '#4CAF50'
  @Local immediateDuration: number = 800
  @Local normalDuration: number = 800

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('animateToImmediately 立即下发')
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
        Text('1. 立即下发 vs 普通动画对比')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(this.boxWidth)
            .height(this.boxHeight)
            .backgroundColor(this.bgColor)
            .borderRadius(12)
            .opacity(this.boxOpacity)
        }
        .width('90%')
        .height(160)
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
          Text(`立即下发时长: ${this.immediateDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+200')
            .fontSize(12)
            .onClick(() => {
              this.immediateDuration = Math.min(this.immediateDuration + 200, 5000)
              this.appendLog(`立即下发时长 → ${this.immediateDuration}ms`)
            })
          Button('-200')
            .fontSize(12)
            .onClick(() => {
              this.immediateDuration = Math.max(this.immediateDuration - 200, 100)
              this.appendLog(`立即下发时长 → ${this.immediateDuration}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`普通动画时长: ${this.normalDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+200')
            .fontSize(12)
            .onClick(() => {
              this.normalDuration = Math.min(this.normalDuration + 200, 5000)
              this.appendLog(`普通动画时长 → ${this.normalDuration}ms`)
            })
          Button('-200')
            .fontSize(12)
            .onClick(() => {
              this.normalDuration = Math.max(this.normalDuration - 200, 100)
              this.appendLog(`普通动画时长 → ${this.normalDuration}ms`)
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
          Button('立即下发透明度')
            .fontSize(12)
            .onClick(() => {
              try {
                animateToImmediately({
                  duration: this.immediateDuration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('立即下发透明度完成')
                  }
                }, () => {
                  this.boxOpacity = this.boxOpacity < 1.0 ? 1.0 : 0.3
                })
                this.appendLog(`立即下发透明度 → ${this.boxOpacity < 1.0 ? 1.0 : 0.3}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('普通动画尺寸')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.normalDuration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('普通动画尺寸完成')
                  }
                }, () => {
                  this.boxWidth = this.boxWidth === 200 ? 120 : 200
                  this.boxHeight = this.boxHeight === 80 ? 150 : 80
                })
                this.appendLog(`普通动画尺寸 → ${this.boxWidth === 200 ? '120x150' : '200x80'}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          Button('组合: 立即下发+普通延迟')
            .fontSize(12)
            .onClick(() => {
              try {
                // 立即下发: 透明度动画马上执行
                animateToImmediately({
                  duration: this.immediateDuration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('立即下发(透明度)完成')
                  }
                }, () => {
                  this.boxOpacity = this.boxOpacity < 1.0 ? 1.0 : 0.3
                })
                // 普通动画: 延迟执行尺寸变化
                this.getUIContext()?.animateTo({
                  delay: this.immediateDuration,
                  duration: this.normalDuration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('延迟动画(尺寸)完成')
                  }
                }, () => {
                  this.boxWidth = this.boxWidth === 200 ? 120 : 200
                  this.boxHeight = this.boxHeight === 80 ? 150 : 80
                })
                this.appendLog('组合动画: 立即下发透明度 → 延迟尺寸变化')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('立即下发颜色')
            .fontSize(12)
            .onClick(() => {
              try {
                animateToImmediately({
                  duration: this.immediateDuration,
                  curve: Curve.EaseInOut,
                  onFinish: () => {
                    this.appendLog('颜色变化完成')
                  }
                }, () => {
                  this.bgColor = this.bgColor === '#4CAF50' ? '#FF5722' : '#4CAF50'
                })
                this.appendLog(`立即下发颜色 → ${this.bgColor === '#4CAF50' ? '#FF5722' : '#4CAF50'}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('重置')
            .fontSize(12)
            .backgroundColor('#999999')
            .onClick(() => {
              this.boxWidth = 200
              this.boxHeight = 80
              this.boxOpacity = 0.3
              this.bgColor = '#4CAF50'
              this.appendLog('已重置')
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
          Text('可用 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  animateToImmediately(AnimateParam, () => void) — 立即下发动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  参数与 animateTo 相同(duration/curve/delay/iterations等)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  区别: 绕过 vsync 立即发送到渲染层')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  适用: 主线程忙碌时仍需立即更新 UI 的场景')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  注意: 不支持 UIContext 版本，仅全局调用')
            .fontSize(12)
            .fontColor('#FF9800')
            .width('100%')
          Text('  注意: 推荐优先使用 animateTo，仅在必要时使用此 API')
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
