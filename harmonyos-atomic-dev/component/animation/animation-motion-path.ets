/**
 * animation-motion-path — motionPath 路径动画
 * 展示组件沿 SVG 路径运动的效果
 * 元服务兼容性：motionPath 接口 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct AnimationMotionPath {
  @Local resultLog: string = '等待操作...'
  @Local toggle1: boolean = true
  @Local toggle2: boolean = true
  @Local toggle3: boolean = true
  @Local rotatable: boolean = true
  @Local animDuration: number = 3000

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('motionPath 路径动画')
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

        // 场景1: Z字形路径 (alignItems 触发)
        Text('1. Z字路径 (alignItems 切换)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Button('click me')
            .width(80)
            .height(40)
            .fontSize(13)
            .backgroundColor('#FF5722')
            .motionPath({
              path: 'Mstart.x start.y L280 40 L30 130 L280 220',
              from: 0.0,
              to: 1.0,
              rotatable: this.rotatable
            })
            .onClick(() => {
              try {
                this.getUIContext()?.animateTo({
                  duration: this.animDuration,
                  curve: Curve.Linear,
                  onFinish: () => {
                    this.appendLog('Z字路径动画完成')
                  }
                }, () => {
                  this.toggle1 = !this.toggle1
                })
                this.appendLog('启动Z字路径动画')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .height(260)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignItems(this.toggle1 ? HorizontalAlign.Start : HorizontalAlign.End)
        .justifyContent(FlexAlign.Start)

        // 场景2: 弧线路径
        Text('2. 弧线路径 (alignItems 切换)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Column()
            .width(30)
            .height(30)
            .backgroundColor('#2196F3')
            .borderRadius(15)
            .motionPath({
              path: 'Mstart.x start.y Q150 50 280 120 Q150 190 end.x end.y',
              from: 0.0,
              to: 1.0,
              rotatable: this.rotatable
            })
        }
        .width('90%')
        .height(260)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignItems(this.toggle2 ? HorizontalAlign.Start : HorizontalAlign.End)
        .justifyContent(FlexAlign.Start)

        Button('触发弧线路径')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({
                duration: this.animDuration,
                curve: Curve.Linear,
                onFinish: () => {
                  this.appendLog('弧线路径动画完成')
                }
              }, () => {
                this.toggle2 = !this.toggle2
              })
              this.appendLog('启动弧线路径动画')
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // 场景3: 直线路径
        Text('3. 对角直线路径')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Column()
            .width(30)
            .height(30)
            .backgroundColor('#4CAF50')
            .borderRadius(15)
            .motionPath({
              path: 'Mstart.x start.y Lend.x end.y',
              from: 0.0,
              to: 1.0,
              rotatable: this.rotatable
            })
        }
        .width('90%')
        .height(200)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignItems(this.toggle3 ? HorizontalAlign.Start : HorizontalAlign.End)
        .justifyContent(this.toggle3 ? FlexAlign.Start : FlexAlign.End)

        Button('触发直线路径')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({
                duration: this.animDuration,
                curve: Curve.EaseInOut,
                onFinish: () => {
                  this.appendLog('直线路径动画完成')
                }
              }, () => {
                this.toggle3 = !this.toggle3
              })
              this.appendLog('启动直线路径动画')
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // 参数控制区
        Text('4. 参数调节')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`持续时间: ${this.animDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+500')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.min(this.animDuration + 500, 10000)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
          Button('-500')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.max(this.animDuration - 500, 500)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`跟随旋转: ${this.rotatable ? '开' : '关'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.rotatable = !this.rotatable
              this.appendLog(`跟随旋转 → ${this.rotatable ? '开' : '关'}`)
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
          Text('  .motionPath(MotionPathOptions) — 路径动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  path — SVG路径 (M/L/Q/C/A, start.x/y end.x/y占位)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  from/to — 路径起终点(0.0~1.0)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  rotatable — 是否跟随路径旋转')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  触发: animateTo闭包内改变组件位置属性')
            .fontSize(12)
            .fontColor('#999999')
            .width('100%')
          Text('  如 Column.alignItems(toggle ? Start : End)')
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
