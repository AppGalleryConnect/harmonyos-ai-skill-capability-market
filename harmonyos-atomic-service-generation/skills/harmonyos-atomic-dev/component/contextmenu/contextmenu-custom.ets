/**
 * contextmenu-custom — ContextMenu 自定义样式与位置
 * 展示 enableArrow、placement、offset、自定义菜单内容、ContextMenuController.close
 * 元服务兼容性：offset/placement/enableArrow/arrowOffset 从 API 11+ 可用
 *                ContextMenuController 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ContextMenuCustom {
  @Local resultLog: string = '等待操作...'
  @Local showArrow: boolean = true
  @Local currentPlacement: Placement = Placement.Bottom

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  ArrowMenu() {
    Column() {
      Text('编辑')
        .fontSize(14)
        .width('100%')
        .height(36)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('指向菜单 — 编辑')
        })
      Divider().height(0.5).color('#E0E0E0')
      Text('分享')
        .fontSize(14)
        .width('100%')
        .height(36)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('指向菜单 — 分享')
        })
      Divider().height(0.5).color('#E0E0E0')
      Text('更多')
        .fontSize(14)
        .width('100%')
        .height(36)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('指向菜单 — 更多')
        })
    }
    .width(120)
  }

  @Builder
  DraggableMenu() {
    Column() {
      Text('拖拽时关闭菜单')
        .fontSize(14)
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
      Divider().height(0.5).color('#E0E0E0')
      Text('取消')
        .fontSize(14)
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
    }
    .width(140)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ContextMenu 自定义样式')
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

        // ---- 1. enableArrow 箭头 + placement 位置 ----
        Text('1. enableArrow + placement 指向型菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`箭头: ${this.showArrow ? '显示' : '隐藏'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换箭头')
            .fontSize(12)
            .onClick(() => {
              this.showArrow = !this.showArrow
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 8 }) {
          Button('Top')
            .fontSize(11)
            .height(28)
            .backgroundColor(this.currentPlacement === Placement.Top ? '#007DFF' : '#CCCCCC')
            .onClick(() => { this.currentPlacement = Placement.Top })
          Button('Bottom')
            .fontSize(11)
            .height(28)
            .backgroundColor(this.currentPlacement === Placement.Bottom ? '#007DFF' : '#CCCCCC')
            .onClick(() => { this.currentPlacement = Placement.Bottom })
          Button('Left')
            .fontSize(11)
            .height(28)
            .backgroundColor(this.currentPlacement === Placement.Left ? '#007DFF' : '#CCCCCC')
            .onClick(() => { this.currentPlacement = Placement.Left })
          Button('Right')
            .fontSize(11)
            .height(28)
            .backgroundColor(this.currentPlacement === Placement.Right ? '#007DFF' : '#CCCCCC')
            .onClick(() => { this.currentPlacement = Placement.Right })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Text('右键点击此区域 (长按也可触发)')
          .fontSize(14)
          .width('90%')
          .height(80)
          .textAlign(TextAlign.Center)
          .backgroundColor('#F3E5F5')
          .borderRadius(8)
          .bindContextMenu(this.ArrowMenu, ResponseType.RightClick, {
            enableArrow: this.showArrow,
            placement: this.currentPlacement,
            offset: { x: 0, y: 10 },
            onAppear: () => {
              this.appendLog(`指向菜单弹出 (arrow=${this.showArrow}, placement=${this.currentPlacement})`)
            },
            onDisappear: () => {
              this.appendLog('指向菜单关闭')
            }
          })

        // ---- 2. 自定义菜单内容 ----
        Text('2. 自定义菜单内容 (CustomBuilder)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('长按弹出带图标的自定义菜单')
          .fontSize(14)
          .width('90%')
          .height(80)
          .textAlign(TextAlign.Center)
          .backgroundColor('#E0F2F1')
          .borderRadius(8)
          .bindContextMenu(this.DraggableMenu, ResponseType.LongPress, {
            onAppear: () => {
              this.appendLog('自定义菜单弹出')
            },
            onDisappear: () => {
              this.appendLog('自定义菜单关闭')
            }
          })

        // ---- 3. ContextMenuController.close() (API 12+) ----
        Text('3. ContextMenuController.close() — 代码关闭菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text('长按下方区域弹出菜单，然后点击按钮关闭')
            .fontSize(12)
            .fontColor('#666666')
        }
        .width('90%')

        Text('长按弹出菜单')
          .fontSize(14)
          .width('90%')
          .height(60)
          .textAlign(TextAlign.Center)
          .backgroundColor('#FFF8E1')
          .borderRadius(8)
          .bindContextMenu(this.ArrowMenu, ResponseType.LongPress)

        Button('代码关闭菜单 (API 12+)')
          .fontSize(13)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            try {
              this.getUIContext().getContextMenuController().close()
              this.appendLog('通过 ContextMenuController.close() 关闭菜单')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`关闭菜单错误: code=${err.code}, msg=${err.message}`)
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('位置/样式选项 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  ContextMenuOptions.offset — 菜单偏移量 {x, y}')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ContextMenuOptions.placement — Placement.Top/Bottom/Left/Right ...')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ContextMenuOptions.enableArrow — 是否显示箭头 (默认 false)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ContextMenuOptions.arrowOffset — 箭头偏移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('代码关闭 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  getUIContext().getContextMenuController().close()')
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
