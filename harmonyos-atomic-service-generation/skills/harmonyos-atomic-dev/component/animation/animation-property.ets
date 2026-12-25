/**
 * 动画-属性动画 — animation 属性动画
 * 展示 .animation() 接口实现组件属性变化的自动过渡动画
 * 元服务兼容性：animation 接口在元服务中可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct AnimationProperty {
  @Local resultLog: string = '等待操作...'
  @Local boxWidth: number = 80
  @Local boxHeight: number = 80
  @Local bgColor: ResourceColor = '#4CAF50'
  @Local rotateAngle: number = 0
  @Local opacityVal: number = 1.0
  @Local cornerRadius: number = 8
  @Local animDuration: number = 800

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('animation 属性动画')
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
        Text('1. 属性动画效果（属性变化时自动过渡）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          Column()
            .width(this.boxWidth)
            .height(this.boxHeight)
            .backgroundColor(this.bgColor)
            .borderRadius(this.cornerRadius)
            .rotate({ angle: this.rotateAngle })
            .opacity(this.opacityVal)
            .animation({
              duration: this.animDuration,
              curve: Curve.EaseInOut,
              delay: 0,
              iterations: 1,
              playMode: PlayMode.Normal
            })
        }
        .width('90%')
        .height(200)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        // 参数控制区
        Text('2. 动画参数')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`持续时间: ${this.animDuration}ms`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+200')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.min(this.animDuration + 200, 5000)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
          Button('-200')
            .fontSize(12)
            .onClick(() => {
              this.animDuration = Math.max(this.animDuration - 200, 100)
              this.appendLog(`持续时间 → ${this.animDuration}ms`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 操作按钮
        Text('3. 操作（改变属性自动触发动画）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          Button('尺寸切换')
            .fontSize(12)
            .onClick(() => {
              this.boxWidth = this.boxWidth === 80 ? 160 : 80
              this.boxHeight = this.boxHeight === 80 ? 160 : 80
              this.appendLog(`尺寸 → ${this.boxWidth}x${this.boxHeight}`)
            })

          Button('颜色切换')
            .fontSize(12)
            .onClick(() => {
              this.bgColor = this.bgColor === '#4CAF50' ? '#FF5722' : '#4CAF50'
              this.appendLog(`颜色 → ${this.bgColor}`)
            })

          Button('旋转')
            .fontSize(12)
            .onClick(() => {
              this.rotateAngle = this.rotateAngle === 0 ? 135 : 0
              this.appendLog(`旋转 → ${this.rotateAngle}度`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          Button('透明度')
            .fontSize(12)
            .onClick(() => {
              this.opacityVal = this.opacityVal === 1.0 ? 0.3 : 1.0
              this.appendLog(`透明度 → ${this.opacityVal}`)
            })

          Button('圆角')
            .fontSize(12)
            .onClick(() => {
              this.cornerRadius = this.cornerRadius === 8 ? 80 : 8
              this.appendLog(`圆角 → ${this.cornerRadius}`)
            })

          Button('组合切换')
            .fontSize(12)
            .onClick(() => {
              try {
                this.boxWidth = this.boxWidth === 80 ? 150 : 80
                this.boxHeight = this.boxHeight === 80 ? 150 : 80
                this.bgColor = this.bgColor === '#4CAF50' ? '#2196F3' : '#4CAF50'
                this.rotateAngle = this.rotateAngle === 0 ? 90 : 0
                this.cornerRadius = this.cornerRadius === 8 ? 50 : 8
                this.opacityVal = this.opacityVal === 1.0 ? 0.5 : 1.0
                this.appendLog('组合属性切换')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('重置')
            .fontSize(12)
            .backgroundColor('#999999')
            .onClick(() => {
              this.boxWidth = 80
              this.boxHeight = 80
              this.bgColor = '#4CAF50'
              this.rotateAngle = 0
              this.opacityVal = 1.0
              this.cornerRadius = 8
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
          Text('可用 API (元服务可用):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .animation(AnimateParam) — 属性动画，属性变化时自动过渡')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  duration — 动画持续时间(ms)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  curve — 动画曲线(Curve枚举)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  delay — 延迟时间(ms)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  iterations — 播放次数')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  playMode — PlayMode.Normal/Reverse/Alternate')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('适用属性: width/height/backgroundColor/opacity/rotate/borderRadius等')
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
