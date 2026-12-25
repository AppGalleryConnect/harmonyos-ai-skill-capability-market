/**
 * bindcontentcover-custom — 自定义转场与交互关闭
 * 展示 TransitionEffect 自定义转场、onWillDismiss 交互式关闭
 * 元服务兼容性: transition/onWillDismiss 从 API 12+ 可用 (元服务 API 12+)
 */
@ComponentV2
export struct BindContentCoverCustom {
  @Local resultLog: string = '等待操作...'
  @Local isShowCustom: boolean = false
  @Local isShowDismiss: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  customTransitionBuilder() {
    Column() {
      Column({ space: 12 }) {
        Text('自定义转场全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('使用 TransitionEffect.SLIDE 横向滑入')
          .fontSize(14)
          .fontColor('#666666')

        Text('与 modalTransition 同时设置时，transition 优先')
          .fontSize(13)
          .fontColor('#FF6B00')

        Button('关闭')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowCustom = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#F0E6FF')
  }

  @Builder
  dismissBuilder() {
    Column() {
      Column({ space: 12 }) {
        Text('onWillDismiss 交互关闭')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('注册 onWillDismiss 后，返回/下滑不会立即关闭')
          .fontSize(14)
          .fontColor('#666666')

        Text('可在回调中根据 reason 决定是否关闭')
          .fontSize(13)
          .fontColor('#FF6B00')

        Text('DismissReason.PRESS_BACK — 返回键')
          .fontSize(12)
          .fontColor('#999999')
          .width('100%')

        Button('关闭')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowDismiss = false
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

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindContentCover 自定义转场')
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

        // ---- 1. 自定义转场 ----
        Text('1. TransitionEffect 自定义转场 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('使用 TransitionEffect 替代系统转场')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示自定义转场全模态')
          .fontSize(14)
          .backgroundColor('#9B59B6')
          .onClick(() => {
            this.isShowCustom = true
            this.appendLog('触发自定义转场全模态')
          })
          .bindContentCover($$this.isShowCustom, this.customTransitionBuilder(), {
            modalTransition: ModalTransition.NONE,
            backgroundColor: Color.White,
            transition: TransitionEffect.SLIDE,
            onAppear: () => {
              this.appendLog('自定义转场全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('自定义转场全模态已关闭')
            }
          })

        // ---- 2. onWillDismiss ----
        Text('2. onWillDismiss 交互式关闭 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('注册后可拦截返回键/下滑关闭，根据 reason 决定')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示 onWillDismiss 全模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowDismiss = true
            this.appendLog('触发 onWillDismiss 全模态')
          })
          .bindContentCover($$this.isShowDismiss, this.dismissBuilder(), {
            modalTransition: ModalTransition.DEFAULT,
            onWillDismiss: (dismissAction: DismissContentCoverAction) => {
              if (dismissAction.reason === DismissReason.PRESS_BACK) {
                this.appendLog('onWillDismiss: 返回键触发, 自动关闭')
              } else {
                this.appendLog(`onWillDismiss: reason=${dismissAction.reason}, 自动关闭`)
              }
              dismissAction.dismiss()
            },
            onAppear: () => {
              this.appendLog('onWillDismiss 全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('onWillDismiss 全模态已关闭')
            }
          })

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
          Text('  transition: TransitionEffect — 自定义转场')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onWillDismiss: DismissContentCoverAction — 关闭拦截')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('TransitionEffect 常用:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  SLIDE — 横向滑入')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  OPACITY — 透明度渐变')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  translate({ x }) — 自定义平移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  rotate / scale — 旋转/缩放')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('DismissReason 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  PRESS_BACK — 返回键关闭')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TOUCH_OUTSIDE — 点击外部区域')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  transition 与 modalTransition 同时设置时，transition 生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onWillDismiss 回调内不能再做 onWillDismiss 拦截')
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
