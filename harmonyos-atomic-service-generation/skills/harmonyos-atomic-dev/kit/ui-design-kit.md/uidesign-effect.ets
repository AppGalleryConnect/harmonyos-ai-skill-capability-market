/**
 * UI Design Kit - 视效组件说明
 * 标准组件支持的视效效果
 */

@Entry
@ComponentV2
struct UIDesignEffect {
  @Local enableBlur: boolean = true
  @Local enableShadow: boolean = true

  build() {
    Column() {
      // 功能标题
      Text('视效组件')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        Scroll() {
          Column({ space: 16 }) {
            // 模糊效果按钮
            this.buildEffectButton('模糊效果', '#007DFF', this.enableBlur, false)

            // 阴影效果按钮
            this.buildEffectButton('阴影效果', '#000000', false, this.enableShadow)

            // 模糊 + 阴影
            this.buildEffectButton('组合效果', '#000000', this.enableBlur, this.enableShadow)
          }
          .width('100%')
          .padding(16)
        }
        .layoutWeight(1)
        .width('100%')
      }
      .layoutWeight(1)
      .margin({ left: 16, right: 16, top: 16, bottom: 16 })
      .borderRadius(12)
      .backgroundColor('#F5F5F5')
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  buildEffectButton(title: string, effectColor: string, blurEnabled: boolean, shadowEnabled: boolean) {
    Button(title)
      .width('100%')
      .height(56)
      .fontSize(16)
      .fontWeight(FontWeight.Medium)
      .backgroundColor('#FFFFFF')
      .fontColor('#333333')
      .borderRadius(12)
      .blur(blurEnabled ? 40 : 0)
      .shadow(shadowEnabled ? {
        radius: 20,
        color: effectColor,
        offsetX: 6,
        offsetY: 6
      } : undefined)
  }

  @Builder
  buildApiInfo() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12 })

      Text('标准组件支持模糊和阴影等基础视效')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：模糊效果、阴影、圆角')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 2 })
    }
    .width('100%')
    .padding({ bottom: 12 })
  }

  @Builder
  buildControls() {
    Column() {
      Text('参数控制')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12, bottom: 8 })

      // 效果开关
      Row({ space: 16 }) {
        Text('模糊效果:')
          .fontSize(14)

        this.buildToggle(this.enableBlur, (value: boolean) => {
          this.enableBlur = value
        })

        Text('阴影效果:')
          .fontSize(14)

        this.buildToggle(this.enableShadow, (value: boolean) => {
          this.enableShadow = value
        })
      }
      .padding({ left: 16, right: 16, bottom: 8 })
    }
    .width('100%')
  }

  @Builder
  buildToggle(isOn: boolean, onChange: (value: boolean) => void) {
    Row() {
      Circle()
        .width(20)
        .height(20)
        .fill(isOn ? '#007DFF' : '#E0E0E0')
    }
    .width(44)
    .height(24)
    .borderRadius(12)
    .backgroundColor(isOn ? '#E6F2FF' : '#F5F5F5')
    .border({ width: 1, color: isOn ? '#007DFF' : '#E0E0E0' })
    .justifyContent(FlexAlign.Center)
    .onClick(() => {
      onChange(!isOn)
    })
  }
}