/**
 * bindsheet-basic — 基础半模态弹窗
 * 展示 bindSheet 基础用法、$$双向绑定、生命周期回调
 * 元服务兼容性: bindSheet 从 API 11+ 可用 (元服务 API 11+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct BindSheetBasic {
  @Local resultLog: string = '等待操作...'
  @Local isShowBasic: boolean = false
  @Local isShowFitContent: boolean = false
  @Local sheetHeight: SheetSize = SheetSize.MEDIUM

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  basicBuilder() {
    Column({ space: 12 }) {
      Text('半模态内容区')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)

      Text('这是基础底部半模态弹窗的内容区域。')
        .fontSize(14)
        .fontColor('#666666')

      Row({ space: 12 }) {
        Button('MEDIUM')
          .fontSize(12)
          .onClick(() => {
            this.sheetHeight = SheetSize.MEDIUM
            this.appendLog('切换高度: MEDIUM')
          })
        Button('LARGE')
          .fontSize(12)
          .onClick(() => {
            this.sheetHeight = SheetSize.LARGE
            this.appendLog('切换高度: LARGE')
          })
      }

      Button('关闭半模态')
        .fontSize(13)
        .backgroundColor('#FF4444')
        .onClick(() => {
          this.isShowBasic = false
        })
    }
    .width('100%')
    .padding(20)
  }

  @Builder
  fitContentBuilder() {
    Column({ space: 12 }) {
      Text('自适应高度内容')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)

      Text('FIT_CONTENT 模式下，高度由内容自动决定。')
        .fontSize(14)
        .fontColor('#666666')

      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowFitContent = false
        })
    }
    .width('100%')
    .padding(20)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindSheet 基础用法')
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

        // ---- 1. 基础半模态 ----
        Text('1. 底部半模态弹窗')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前状态: ${this.isShowBasic ? '显示中' : '已关闭'}`)
          .fontSize(14)
          .fontColor(this.isShowBasic ? '#00B578' : '#666666')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Text(`高度模式: ${this.sheetHeight === SheetSize.MEDIUM ? 'MEDIUM (60%)' : 'LARGE (几乎全屏)'}`)
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示半模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowBasic = true
            this.appendLog('触发显示半模态')
          })
          .bindSheet($$this.isShowBasic, this.basicBuilder(), {
            height: this.sheetHeight,
            dragBar: true,
            backgroundColor: Color.White,
            onWillAppear: () => {
              this.appendLog('onWillAppear: 半模态即将显示')
            },
            onAppear: () => {
              this.appendLog('onAppear: 半模态已显示')
            },
            onWillDisappear: () => {
              this.appendLog('onWillDisappear: 半模态即将消失')
            },
            onDisappear: () => {
              this.appendLog('onDisappear: 半模态已消失')
            }
          })

        // ---- 2. FIT_CONTENT 自适应高度 ----
        Text('2. FIT_CONTENT 自适应高度')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('内容高度由 builder 根节点自动决定')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('自适应高度半模态')
          .fontSize(14)
          .onClick(() => {
            this.isShowFitContent = true
            this.appendLog('显示 FIT_CONTENT 半模态')
          })
          .bindSheet($$this.isShowFitContent, this.fitContentBuilder(), {
            height: SheetSize.FIT_CONTENT,
            showClose: true,
            dragBar: false,
            backgroundColor: '#F0F8FF',
            onAppear: () => {
              this.appendLog('FIT_CONTENT 半模态已显示')
            },
            onDisappear: () => {
              this.appendLog('FIT_CONTENT 半模态已关闭')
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
          Text('  .bindSheet(isShow, builder, options?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('推荐使用 $$ 双向绑定 isShow:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .bindSheet($$this.isShow, builder, options)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('SheetSize 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  MEDIUM — 窗口高度的60%')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  LARGE — 几乎全屏')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  FIT_CONTENT — 适应内容高度 (元服务 API 12+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('生命周期回调 (元服务 API 11+/12+):')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onWillAppear / onAppear')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onWillDisappear / onDisappear')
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
          Text('  离场动效期间无法再次拉起')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  宿主节点需已上树才能拉起')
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
