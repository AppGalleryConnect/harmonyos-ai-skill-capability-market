/**
 * bindsheet-detents — 半模态多挡位高度切换
 * 展示 detents 多挡位、标题配置、关闭按钮、shouldDismiss 二次确认
 * 元服务兼容性: detents/title/showClose 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'
import { promptAction } from '@kit.ArkUI'

@ComponentV2
export struct BindSheetDetents {
  @Local resultLog: string = '等待操作...'
  @Local isShowThree: boolean = false
  @Local isShowNumeric: boolean = false
  @Local isShowConfirm: boolean = false
  @Local currentHeight: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  threeDetentsBuilder() {
    Column({ space: 12 }) {
      Text('三挡位半模态')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)

      Text('可以上下拖拽切换不同高度挡位')
        .fontSize(14)
        .fontColor('#666666')

      Text(`当前高度: ${this.currentHeight}px`)
        .fontSize(14)
        .fontColor('#007DFF')
        .fontWeight(FontWeight.Medium)

      List({ space: 8 }) {
        ForEach([1, 2, 3, 4, 5], (item: number) => {
          ListItem() {
            Row() {
              Text(`列表项 ${item}`)
                .fontSize(14)
                .width('80%')
                .height(50)
                .backgroundColor('#E8F4FD')
                .borderRadius(8)
                .textAlign(TextAlign.Center)
            }
          }
        }, (item: number) => item.toString())
      }
      .width('100%')
      .height(200)

      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowThree = false
        })
    }
    .width('100%')
    .padding({ left: 20, right: 20, top: 10, bottom: 20 })
  }

  @Builder
  numericDetentsBuilder() {
    Column({ space: 12 }) {
      Text('数值挡位半模态')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)

      Text('使用 200/400/600 像素值作为挡位高度')
        .fontSize(14)
        .fontColor('#666666')

      List({ space: 8 }) {
        ForEach([1, 2, 3], (item: number) => {
          ListItem() {
            Row() {
              Text(`列表项 ${item}`)
                .fontSize(14)
                .width('80%')
                .height(50)
                .backgroundColor('#FFF3CD')
                .borderRadius(8)
                .textAlign(TextAlign.Center)
            }
          }
        }, (item: number) => item.toString())
      }
      .width('100%')
      .height(150)

      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowNumeric = false
        })
    }
    .width('100%')
    .padding({ left: 20, right: 20, top: 10, bottom: 20 })
  }

  @Builder
  confirmBuilder() {
    Column({ space: 12 }) {
      Text('二次确认关闭')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)

      Text('下滑或点击返回时触发 shouldDismiss 回调')
        .fontSize(14)
        .fontColor('#666666')

      Text('需要手动调用 sheetDismiss.dismiss() 才会关闭')
        .fontSize(13)
        .fontColor('#FF6B00')

      Button('关闭')
        .fontSize(13)
        .backgroundColor('#FF4444')
        .onClick(() => {
          this.isShowConfirm = false
        })
    }
    .width('100%')
    .padding({ left: 20, right: 20, top: 10, bottom: 20 })
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindSheet 多挡位高度')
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

        // ---- 1. 三挡位半模态 ----
        Text('1. 三挡位高度切换 (MEDIUM / LARGE / 200)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('显示三挡位半模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowThree = true
            this.appendLog('触发显示三挡位半模态')
          })
          .bindSheet($$this.isShowThree, this.threeDetentsBuilder(), {
            detents: [SheetSize.MEDIUM, SheetSize.LARGE, 200],
            dragBar: true,
            showClose: true,
            title: { title: '多挡位面板', subtitle: '拖拽切换高度' },
            backgroundColor: Color.White,
            onHeightDidChange: (height: number) => {
              this.currentHeight = height
              this.appendLog(`高度变化: ${height}px`)
            },
            onDetentsDidChange: (height: number) => {
              this.appendLog(`挡位切换完成: ${height}px`)
            }
          })

        // ---- 2. 自定义数值挡位 ----
        Text('2. 自定义数值挡位 (200 / 400 / 600)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('使用具体像素值指定挡位高度')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示数值挡位半模态')
          .fontSize(14)
          .onClick(() => {
            this.isShowNumeric = true
            this.appendLog('触发显示数值挡位半模态')
          })
          .bindSheet($$this.isShowNumeric, this.numericDetentsBuilder(), {
            detents: [200, 400, 600],
            showClose: true,
            dragBar: true,
            title: { title: '数值挡位' },
            backgroundColor: '#F8F8F8',
            onAppear: () => {
              this.appendLog('数值挡位半模态已显示')
            },
            onDisappear: () => {
              this.appendLog('数值挡位半模态已关闭')
            }
          })

        // ---- 3. 二次确认关闭 ----
        Text('3. shouldDismiss 二次确认')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('关闭前弹窗确认，防止误操作')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示二次确认半模态')
          .fontSize(14)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            this.isShowConfirm = true
            this.appendLog('触发显示二次确认半模态')
          })
          .bindSheet($$this.isShowConfirm, this.confirmBuilder(), {
            height: SheetSize.MEDIUM,
            showClose: false,
            dragBar: true,
            title: { title: '二次确认关闭' },
            shouldDismiss: (sheetDismiss: SheetDismiss) => {
              this.appendLog('shouldDismiss 触发, 弹出确认对话框')
              promptAction.showDialog({
                title: '确认关闭',
                message: '确定要关闭此面板吗？',
                buttons: [
                  { text: '取消', color: '#666666' },
                  { text: '确定', color: '#FF4444' }
                ]
              }).then((result: promptAction.ShowDialogSuccessResponse) => {
                if (result.index === 1) {
                  this.appendLog('用户确认关闭')
                  sheetDismiss.dismiss()
                } else {
                  this.appendLog('用户取消关闭')
                }
              }).catch(() => {
                this.appendLog('对话框异常, 不关闭')
              })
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
          Text('  detents: SheetSize[] — 多挡位高度数组')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  dragBar: boolean — 是否显示控制条 (默认 true)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  showClose: boolean — 是否显示关闭按钮')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  title: { title, subtitle? } — 标题配置')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  shouldDismiss: SheetDismiss — 二次确认')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onHeightDidChange: Callback<number>')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onDetentsDidChange: Callback<number>')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  detents 第一个元素为初始高度')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  挡位切换判断: 速度>1000 或 距离>50%')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  多挡位时 dragBar 默认显示')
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
