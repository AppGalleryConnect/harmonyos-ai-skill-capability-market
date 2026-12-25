/**
 * 动画-共享元素 — geometryTransition 共享元素转场
 * 展示 geometryTransition 实现两个组件间的共享元素过渡动画
 * 元服务兼容性：geometryTransition 在元服务中可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct SharedElementTransition {
  @Local resultLog: string = '等待操作...'
  @Local isExpanded: boolean = false
  @Local animDuration: number = 400

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('geometryTransition 共享元素转场')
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
              this.animDuration = Math.min(this.animDuration + 100, 2000)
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

        // 共享元素展示区
        Text('2. 共享元素转场效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Stack() {
          if (!this.isExpanded) {
            // 缩略状态 — 小圆
            Column() {
              Text('A')
                .fontSize(20)
                .fontWeight(FontWeight.Bold)
                .fontColor(Color.White)
            }
            .width(60)
            .height(60)
            .backgroundColor('#673AB7')
            .borderRadius(30)
            .justifyContent(FlexAlign.Center)
            .alignItems(HorizontalAlign.Center)
            .geometryTransition('sharedIcon')
            .transition(TransitionEffect.OPACITY)
            .id('smallIcon')
          } else {
            // 展开状态 — 大矩形
            Column({ space: 8 }) {
              Text('A')
                .fontSize(28)
                .fontWeight(FontWeight.Bold)
                .fontColor(Color.White)
              Text('共享元素详情')
                .fontSize(14)
                .fontColor('#E0E0E0')
              Text('点击收缩回小圆')
                .fontSize(12)
                .fontColor('#BDBDBD')
            }
            .width('85%')
            .height(180)
            .backgroundColor('#673AB7')
            .borderRadius(16)
            .justifyContent(FlexAlign.Center)
            .alignItems(HorizontalAlign.Center)
            .geometryTransition('sharedIcon')
            .transition(TransitionEffect.OPACITY)
            .id('bigCard')
          }
        }
        .width('90%')
        .height(220)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .alignContent(Alignment.Center)

        Button(this.isExpanded ? '收缩回小圆' : '展开为大卡片')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({
                duration: this.animDuration,
                curve: Curve.FastOutSlowIn
              }, () => {
                this.isExpanded = !this.isExpanded
              })
              this.appendLog(`共享元素转场 → ${this.isExpanded ? '展开' : '收缩'}`)
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`错误: ${e.code} - ${e.message}`)
            }
          })

        // 多共享元素展示
        Text('3. 多元素共享转场')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          if (!this.isExpanded) {
            Row({ space: 12 }) {
              Column()
                .width(40)
                .height(40)
                .backgroundColor('#F44336')
                .borderRadius(8)
                .geometryTransition('shared1')
                .transition(TransitionEffect.OPACITY)
              Column()
                .width(40)
                .height(40)
                .backgroundColor('#2196F3')
                .borderRadius(8)
                .geometryTransition('shared2')
                .transition(TransitionEffect.OPACITY)
              Column()
                .width(40)
                .height(40)
                .backgroundColor('#4CAF50')
                .borderRadius(8)
                .geometryTransition('shared3')
                .transition(TransitionEffect.OPACITY)
            }
          } else {
            Row({ space: 8 }) {
              Column()
                .width(90)
                .height(90)
                .backgroundColor('#F44336')
                .borderRadius(12)
                .geometryTransition('shared1')
                .transition(TransitionEffect.OPACITY)
              Column()
                .width(90)
                .height(90)
                .backgroundColor('#2196F3')
                .borderRadius(12)
                .geometryTransition('shared2')
                .transition(TransitionEffect.OPACITY)
              Column()
                .width(90)
                .height(90)
                .backgroundColor('#4CAF50')
                .borderRadius(12)
                .geometryTransition('shared3')
                .transition(TransitionEffect.OPACITY)
            }
          }
        }
        .width('90%')
        .height(130)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)

        Button('切换多元素共享')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              this.getUIContext()?.animateTo({
                duration: this.animDuration,
                curve: Curve.FastOutSlowIn
              }, () => {
                this.isExpanded = !this.isExpanded
              })
              this.appendLog(`多元素共享转场 → ${this.isExpanded ? '展开' : '收缩'}`)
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
          Text('可用 API (元服务可用):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .geometryTransition(id) — 共享元素转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  相同 id 的组件之间自动做位置和大小过渡')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  需配合 animateTo 触发 + transition 设置转场效果')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  transition(TransitionEffect.OPACITY) — 消失/出现透明度')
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
