/**
 * 动画-关键帧动画 — keyframeAnimateTo 多段关键帧动画
 * 展示 UIContext.keyframeAnimateTo 实现多段连续动画
 * 元服务兼容性：keyframeAnimateTo 接口 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct KeyframeAnimation {
  @Local resultLog: string = '等待操作...'
  @Local boxScale: number = 1.0
  @Local boxRotate: number = 0
  @Local boxOpacity: number = 1.0
  @Local boxTranslateX: number = 0
  @Local iterationCount: number = 1

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('keyframeAnimateTo 关键帧动画')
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
        Text('1. 关键帧动画效果（多段连续）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(80)
            .height(80)
            .backgroundColor('#9C27B0')
            .borderRadius(12)
            .scale({ x: this.boxScale, y: this.boxScale })
            .rotate({ angle: this.boxRotate })
            .opacity(this.boxOpacity)
            .translate({ x: this.boxTranslateX })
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
          Text(`重复: ${this.iterationCount}次`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+1')
            .fontSize(12)
            .onClick(() => {
              this.iterationCount = Math.min(this.iterationCount + 1, 5)
              this.appendLog(`重复 → ${this.iterationCount}次`)
            })
          Button('-1')
            .fontSize(12)
            .onClick(() => {
              this.iterationCount = Math.max(this.iterationCount - 1, 1)
              this.appendLog(`重复 → ${this.iterationCount}次`)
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
          Button('缩放脉冲')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.keyframeAnimateTo({
                  iterations: this.iterationCount,
                  onFinish: () => {
                    this.appendLog('缩放脉冲完成')
                  }
                }, [
                  {
                    duration: 400,
                    event: () => {
                      this.boxScale = 1.5
                    }
                  },
                  {
                    duration: 400,
                    event: () => {
                      this.boxScale = 0.5
                    }
                  },
                  {
                    duration: 400,
                    event: () => {
                      this.boxScale = 1.0
                    }
                  }
                ])
                this.appendLog('启动缩放脉冲关键帧动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('旋转弹跳')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.keyframeAnimateTo({
                  iterations: this.iterationCount,
                  onFinish: () => {
                    this.appendLog('旋转弹跳完成')
                  }
                }, [
                  {
                    duration: 500,
                    curve: Curve.EaseOut,
                    event: () => {
                      this.boxRotate = 180
                      this.boxScale = 1.3
                    }
                  },
                  {
                    duration: 500,
                    curve: Curve.EaseIn,
                    event: () => {
                      this.boxRotate = 360
                      this.boxScale = 1.0
                    }
                  }
                ])
                this.appendLog('启动旋转弹跳关键帧动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          Button('移动渐隐')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.keyframeAnimateTo({
                  iterations: this.iterationCount,
                  onFinish: () => {
                    this.appendLog('移动渐隐完成')
                  }
                }, [
                  {
                    duration: 600,
                    event: () => {
                      this.boxTranslateX = 80
                      this.boxOpacity = 0.3
                    }
                  },
                  {
                    duration: 300,
                    event: () => {
                      this.boxTranslateX = -40
                      this.boxOpacity = 0.7
                    }
                  },
                  {
                    duration: 600,
                    event: () => {
                      this.boxTranslateX = 0
                      this.boxOpacity = 1.0
                    }
                  }
                ])
                this.appendLog('启动移动渐隐关键帧动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('组合效果')
            .fontSize(12)
            .onClick(() => {
              try {
                this.getUIContext()?.keyframeAnimateTo({
                  iterations: this.iterationCount,
                  onFinish: () => {
                    this.appendLog('组合关键帧动画完成')
                  }
                }, [
                  {
                    duration: 500,
                    curve: Curve.FastOutSlowIn,
                    event: () => {
                      this.boxScale = 1.5
                      this.boxRotate = 90
                      this.boxOpacity = 0.5
                      this.boxTranslateX = 60
                    }
                  },
                  {
                    duration: 300,
                    curve: Curve.EaseIn,
                    event: () => {
                      this.boxScale = 0.8
                      this.boxRotate = 270
                      this.boxOpacity = 0.8
                      this.boxTranslateX = -30
                    }
                  },
                  {
                    duration: 500,
                    curve: Curve.EaseOut,
                    event: () => {
                      this.boxScale = 1.0
                      this.boxRotate = 360
                      this.boxOpacity = 1.0
                      this.boxTranslateX = 0
                    }
                  }
                ])
                this.appendLog('启动组合关键帧动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('重置')
            .fontSize(12)
            .backgroundColor('#999999')
            .onClick(() => {
              this.boxScale = 1.0
              this.boxRotate = 0
              this.boxOpacity = 1.0
              this.boxTranslateX = 0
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
          Text('  UIContext.keyframeAnimateTo(param, keyframes) — 关键帧动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeAnimateParam.delay — 整体延时(ms)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeAnimateParam.iterations — 播放次数')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeAnimateParam.onFinish — 完成回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeState.duration — 该段持续时间(ms)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeState.curve — 该段动画曲线')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  KeyframeState.event — 关键帧闭包，改变属性值')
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
