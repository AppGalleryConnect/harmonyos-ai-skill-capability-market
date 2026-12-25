/**
 * UI Design Kit - 操作栏组件
 * 标准组件支持的操作按钮组合
 */

@Entry
@ComponentV2
struct UIDesignActionBar {
  @Local isExpanded: boolean = false
  @Local notificationCount: number = 5

  build() {
    Column() {
      // 功能标题
      Text('操作栏组件')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        Stack({ alignContent: Alignment.BottomEnd }) {
          // 背景
          Column()
            .width('100%')
            .height(400)

          // 操作按钮组
          Column({ space: 12 }) {
            // 通知按钮（带红点）
            Button() {
              Badge({
                count: this.notificationCount,
                position: BadgePosition.RightTop,
                style: { fontSize: 10, badgeSize: 16 }
              }) {
                SymbolGlyph($r('sys.symbol.bell'))
                  .fontSize(20)
                  .fontColor(['#333333'])
              }
            }
            .type(ButtonType.Circle)
            .backgroundColor('#FFFFFF')
            .width(48)
            .height(48)
            .shadow({
              radius: 6,
              color: '#000000',
              offsetX: 0,
              offsetY: 3
            })
            .opacity(this.isExpanded ? 1 : 0)
            .translate({ y: this.isExpanded ? 0 : 20 })
            .animation({
              duration: 300,
              curve: Curve.EaseInOut,
              delay: 150
            })

            // 文档按钮
            Button() {
              SymbolGlyph($r('sys.symbol.doc_text'))
                .fontSize(20)
                .fontColor(['#333333'])
            }
            .type(ButtonType.Circle)
            .backgroundColor('#FFFFFF')
            .width(48)
            .height(48)
            .shadow({
              radius: 6,
              color: '#000000',
              offsetX: 0,
              offsetY: 3
            })
            .opacity(this.isExpanded ? 1 : 0)
            .translate({ y: this.isExpanded ? 0 : 20 })
            .animation({
              duration: 300,
              curve: Curve.EaseInOut,
              delay: 100
            })

            // 图片按钮
            Button() {
              SymbolGlyph($r('sys.symbol.square'))
                .fontSize(20)
                .fontColor(['#333333'])
            }
            .type(ButtonType.Circle)
            .backgroundColor('#FFFFFF')
            .width(48)
            .height(48)
            .shadow({
              radius: 6,
              color: '#000000',
              offsetX: 0,
              offsetY: 3
            })
            .opacity(this.isExpanded ? 1 : 0)
            .translate({ y: this.isExpanded ? 0 : 20 })
            .animation({
              duration: 300,
              curve: Curve.EaseInOut,
              delay: 50
            })

            // 相机按钮
            Button() {
              SymbolGlyph($r('sys.symbol.camera'))
                .fontSize(20)
                .fontColor(['#333333'])
            }
            .type(ButtonType.Circle)
            .backgroundColor('#FFFFFF')
            .width(48)
            .height(48)
            .shadow({
              radius: 6,
              color: '#000000',
              offsetX: 0,
              offsetY: 3
            })
            .opacity(this.isExpanded ? 1 : 0)
            .translate({ y: this.isExpanded ? 0 : 20 })
            .animation({
              duration: 300,
              curve: Curve.EaseInOut
            })

            // 主按钮
            Button() {
              SymbolGlyph(this.isExpanded ? $r('sys.symbol.xmark') : $r('sys.symbol.plus'))
                .fontSize(24)
                .fontColor(['#FFFFFF'])
            }
            .type(ButtonType.Circle)
            .backgroundColor(this.isExpanded ? '#FF3B30' : '#007DFF')
            .width(56)
            .height(56)
            .shadow({
              radius: 8,
              color: '#000000',
              offsetX: 0,
              offsetY: 4
            })
            .onClick(() => {
              this.isExpanded = !this.isExpanded
            })
            .rotate({ angle: this.isExpanded ? 45 : 0 })
            .animation({
              duration: 300,
              curve: Curve.EaseInOut
            })
          }
          .alignItems(HorizontalAlign.End)
          .padding(16)
        }
        .width('100%')
        .height(400)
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
  buildApiInfo() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12 })

      Text('使用标准组件实现操作栏功能')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：展开/收起动效、Badge 提醒、动画控制')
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
        Text('通知数量:')
          .fontSize(14)
          .margin({ left: 16, right: 8 })

        Text('-')
          .fontSize(18)
          .width(40)
          .textAlign(TextAlign.Center)
          .onClick(() => {
            if (this.notificationCount > 0) {
              this.notificationCount--
            }
          })

        Text(`${this.notificationCount}`)
          .fontSize(16)
          .width(40)
          .textAlign(TextAlign.Center)
          .fontWeight(FontWeight.Medium)

        Text('+')
          .fontSize(18)
          .width(40)
          .textAlign(TextAlign.Center)
          .onClick(() => {
            if (this.notificationCount < 99) {
              this.notificationCount++
            }
          })
      }
      .padding({ left: 16, right: 16 })
    }
    .width('100%')
  }
}