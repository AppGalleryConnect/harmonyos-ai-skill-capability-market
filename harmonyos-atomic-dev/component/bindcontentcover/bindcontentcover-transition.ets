/**
 * bindcontentcover-transition — 全模态转场动画
 * 展示 DEFAULT/NONE/ALPHA 三种转场、嵌套全模态
 * 元服务兼容性: modalTransition 从 API 11+ 可用 (元服务 API 11+)
 */
@ComponentV2
export struct BindContentCoverTransition {
  @Local resultLog: string = '等待操作...'
  @Local isShowAlpha: boolean = false
  @Local isShowNested1: boolean = false
  @Local isShowNested2: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  alphaBuilder() {
    Column() {
      Column({ space: 12 }) {
        Text('透明度渐变全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(Color.White)

        Text('ModalTransition.ALPHA — 透明度渐变出入')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Text('适用于查看大图、全屏查看文稿等场景')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Button('关闭')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowAlpha = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#9B59B6')
  }

  @Builder
  nestedBuilder1() {
    Column() {
      Column({ space: 12 }) {
        Text('第一层全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('可以在全模态内再拉起另一层全模态')
          .fontSize(14)
          .fontColor('#666666')

        Button('拉起第二层全模态')
          .fontSize(14)
          .backgroundColor('#049404')
          .onClick(() => {
            this.isShowNested2 = true
            this.appendLog('从第一层拉起第二层全模态')
          })
          .bindContentCover($$this.isShowNested2, this.nestedBuilder2(), {
            modalTransition: ModalTransition.ALPHA,
            onAppear: () => {
              this.appendLog('第二层全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('第二层全模态已关闭')
            }
          })

        Button('关闭第一层')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowNested1 = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#E8F4FD')
  }

  @Builder
  nestedBuilder2() {
    Column() {
      Column({ space: 12 }) {
        Text('第二层全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(Color.White)

        Text('后拉起的模态覆盖先前的模态')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Text('关闭此层后，第一层仍然显示')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Button('关闭第二层')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowNested2 = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#049404')
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindContentCover 转场动画')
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
            .maxLines(15)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. ALPHA 透明度渐变 ----
        Text('1. 透明度渐变转场 (ALPHA)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('透明度渐变出入，适合图片查看等场景')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示 ALPHA 全模态')
          .fontSize(14)
          .backgroundColor('#9B59B6')
          .onClick(() => {
            this.isShowAlpha = true
            this.appendLog('触发 ALPHA 全模态')
          })
          .bindContentCover($$this.isShowAlpha, this.alphaBuilder(), {
            modalTransition: ModalTransition.ALPHA,
            onAppear: () => {
              this.appendLog('ALPHA 全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('ALPHA 全模态已关闭')
            }
          })

        // ---- 2. 嵌套全模态 ----
        Text('2. 嵌套全模态')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('后拉起的模态覆盖先前的模态页面')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示嵌套全模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowNested1 = true
            this.appendLog('触发第一层全模态')
          })
          .bindContentCover($$this.isShowNested1, this.nestedBuilder1(), {
            modalTransition: ModalTransition.DEFAULT,
            onAppear: () => {
              this.appendLog('第一层全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('第一层全模态已关闭')
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('ModalTransition 枚举 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  DEFAULT (0) — 上下切换动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  NONE (1) — 无转场动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ALPHA (2) — 透明度渐变动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('嵌套规则:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  后拉起的模态覆盖先前的模态')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  关闭上层后下层仍然显示')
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
