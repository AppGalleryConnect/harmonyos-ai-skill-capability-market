/**
 * UI Design Kit - 模糊效果
 * 标准组件支持的模糊能力
 */

@Entry
@ComponentV2
struct UIDesignImmersive {
  @Local enableBlur: boolean = true
  @Local blurRadius: number = 40

  build() {
    Column() {
      // 功能标题
      Text('模糊效果')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        if (this.enableBlur) {
          this.buildImmersiveContent()
        } else {
          this.buildStandardContent()
        }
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
  buildImmersiveContent() {
    Column() {
      Row() {
        SymbolGlyph($r('sys.symbol.chevron_left'))
          .fontSize(20)
          .fontColor(['#333333'])
          .onClick(() => {
            // 返回操作
          })

        Text('沉浸模糊效果')
          .fontSize(18)
          .fontWeight(FontWeight.Medium)
          .layoutWeight(1)
          .textAlign(TextAlign.Center)

        SymbolGlyph($r('sys.symbol.circle'))
          .fontSize(20)
          .fontColor(['#333333'])
      }
      .width('100%')
      .height(56)
      .padding({ left: 16, right: 16 })
      .blur(this.blurRadius)
      .backgroundColor('rgba(255,255,255,0.5)')
      .border({ width: { bottom: 1 }, color: '#E0E0E0' })

      Scroll() {
        Column({ space: 16 }) {
          Text('内容区域')
            .fontSize(24)
            .fontWeight(FontWeight.Bold)
            .fontColor('#333333')
            .margin({ top: 40 })

          Text('模糊效果已启用')
            .fontSize(16)
            .fontColor('#666666')

          ForEach(Array(5), (_: ESObject, i: number) => {
            Column() {
              Row() {
                Column() {
                  Text(`卡片标题 ${i + 1}`)
                    .fontSize(16)
                    .fontWeight(FontWeight.Medium)
                    .fontColor('#333333')
                  Text('这是一段卡片描述文本，展示内容布局效果')
                    .fontSize(14)
                    .fontColor('#666666')
                    .margin({ top: 4 })
                }
                .alignItems(HorizontalAlign.Start)
                .layoutWeight(1)

                SymbolGlyph($r('sys.symbol.chevron_right'))
                  .fontSize(16)
                  .fontColor(['#999999'])
              }
              .width('100%')
              .padding(16)
              .borderRadius(12)
              .backgroundColor('#FFFFFF')
            }
          })
        }
        .width('100%')
        .padding(16)
      }
      .layoutWeight(1)
    }
    .width('100%')
    .height(400)
  }

  @Builder
  buildStandardContent() {
    Column() {
      Text('标准效果')
        .fontSize(18)
        .fontWeight(FontWeight.Medium)
        .fontColor('#333333')
        .margin({ top: 40 })

      Text('模糊效果已关闭')
        .fontSize(14)
        .fontColor('#666666')
        .margin({ top: 8 })

      this.buildPageContent('内容区域', '使用标准样式')
    }
    .width('100%')
    .height(400)
  }

  @Builder
  buildPageContent(title: string, subtitle: string) {
    Scroll() {
      Column({ space: 16 }) {
        Text(title)
          .fontSize(24)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
          .margin({ top: 40 })

        Text(subtitle)
          .fontSize(16)
          .fontColor('#666666')

        ForEach(Array(5), (_: ESObject, i: number) => {
          Column() {
            Row() {
              Column() {
                Text(`卡片标题 ${i + 1}`)
                  .fontSize(16)
                  .fontWeight(FontWeight.Medium)
                  .fontColor('#333333')
                Text('这是一段卡片描述文本，展示内容布局效果')
                  .fontSize(14)
                  .fontColor('#666666')
                  .margin({ top: 4 })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)

              SymbolGlyph($r('sys.symbol.chevron_right'))
                .fontSize(16)
                .fontColor(['#999999'])
            }
            .width('100%')
            .padding(16)
            .borderRadius(12)
            .backgroundColor('#FFFFFF')
          }
        })
      }
      .width('100%')
      .padding(16)
    }
    .width('100%')
    .layoutWeight(1)
  }

  @Builder
  buildApiInfo() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12 })

      Text('使用 .blur() 方法实现模糊效果')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：通过模糊半径控制模糊程度')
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

      Row() {
        Text('模糊效果:')
          .fontSize(14)
          .margin({ left: 16, right: 8 })

        Text('启用')
          .fontSize(12)
          .padding({ left: 12, right: 12, top: 6, bottom: 6 })
          .borderRadius(16)
          .backgroundColor(this.enableBlur ? '#007DFF' : '#E0E0E0')
          .fontColor(this.enableBlur ? '#FFFFFF' : '#333333')
          .margin({ right: 8 })
          .onClick(() => {
            this.enableBlur = true
          })

        Text('关闭')
          .fontSize(12)
          .padding({ left: 12, right: 12, top: 6, bottom: 6 })
          .borderRadius(16)
          .backgroundColor(!this.enableBlur ? '#007DFF' : '#E0E0E0')
          .fontColor(!this.enableBlur ? '#FFFFFF' : '#333333')
          .onClick(() => {
            this.enableBlur = false
          })
      }
      .width('100%')
      .padding({ bottom: 8 })

      Row() {
        Text('模糊半径:')
          .fontSize(14)
          .margin({ left: 16, right: 8 })

        Slider({
          value: this.blurRadius,
          min: 0,
          max: 100,
          step: 5,
          style: SliderStyle.OutSet
        })
          .layoutWeight(1)
          .blockColor('#007DFF')
          .trackColor('#E0E0E0')
          .selectedColor('#007DFF')
          .onChange((value: number) => {
            this.blurRadius = value
          })

        Text(`${this.blurRadius}`)
          .fontSize(14)
          .width(40)
      }
      .padding({ left: 16, right: 16, bottom: 8 })
    }
    .width('100%')
  }
}