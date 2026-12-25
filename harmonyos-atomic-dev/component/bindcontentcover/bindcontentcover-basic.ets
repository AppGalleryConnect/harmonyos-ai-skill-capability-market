/**
 * bindcontentcover-basic — 基础全模态弹窗
 * 展示 bindContentCover 基础用法、$$双向绑定、生命周期回调
 * 元服务兼容性: bindContentCover 从 API 11+ 可用 (元服务 API 11+)
 */
@ComponentV2
export struct BindContentCoverBasic {
  @Local resultLog: string = '等待操作...'
  @Local isShowDefault: boolean = false
  @Local isShowNone: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  defaultBuilder() {
    Column() {
      Column({ space: 12 }) {
        Text('上下切换全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(Color.White)

        Text('ModalTransition.DEFAULT — 上下切换动画')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Text('这是通过 bindContentCover 拉起的全屏模态页面。')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Button('关闭全模态')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowDefault = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#007DFF')
  }

  @Builder
  noneBuilder() {
    Column() {
      Column({ space: 12 }) {
        Text('无动画全模态')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(Color.White)

        Text('ModalTransition.NONE — 无转场动画，立即显示')
          .fontSize(14)
          .fontColor('#CCCCCC')

        Button('关闭全模态')
          .fontSize(14)
          .backgroundColor('#FF4444')
          .onClick(() => {
            this.isShowNone = false
          })
      }
      .width('100%')
      .padding(24)
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#FF6B00')
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindContentCover 基础用法')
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

        // ---- 1. DEFAULT 上下切换 ----
        Text('1. 上下切换转场 (DEFAULT)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('默认转场方式，从底部滑入/滑出')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示 DEFAULT 全模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowDefault = true
            this.appendLog('触发 DEFAULT 全模态')
          })
          .bindContentCover($$this.isShowDefault, this.defaultBuilder(), {
            modalTransition: ModalTransition.DEFAULT,
            backgroundColor: Color.White,
            onWillAppear: () => {
              this.appendLog('onWillAppear: 全模态即将显示')
            },
            onAppear: () => {
              this.appendLog('onAppear: 全模态已显示')
            },
            onWillDisappear: () => {
              this.appendLog('onWillDisappear: 全模态即将消失')
            },
            onDisappear: () => {
              this.appendLog('onDisappear: 全模态已消失')
            }
          })

        // ---- 2. NONE 无动画 ----
        Text('2. 无动画转场 (NONE)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('无转场动画，立即显示全屏内容')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示 NONE 全模态')
          .fontSize(14)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            this.isShowNone = true
            this.appendLog('触发 NONE 全模态')
          })
          .bindContentCover($$this.isShowNone, this.noneBuilder(), {
            modalTransition: ModalTransition.NONE,
            onAppear: () => {
              this.appendLog('NONE 全模态已显示')
            },
            onDisappear: () => {
              this.appendLog('NONE 全模态已关闭')
            }
          })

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
          Text('  .bindContentCover(isShow, builder, options?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('推荐使用 $$ 双向绑定:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .bindContentCover($$this.isShow, builder, options)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('ModalTransition 枚举 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  DEFAULT — 上下切换动画 (默认)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  NONE — 无转场动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ALPHA — 透明度渐变动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('生命周期回调 (元服务 API 11+/12+):')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onWillAppear / onAppear (元服务 API 12+/11+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onWillDisappear / onDisappear (元服务 API 12+/11+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  不支持路由跳转')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  不支持横竖屏切换')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  builder 根节点需唯一')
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
