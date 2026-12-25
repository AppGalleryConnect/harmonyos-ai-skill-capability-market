/**
 * contextmenu-state — ContextMenu 状态控制弹出
 * 展示 bindMenu(isShow) 和 bindContextMenu(isShown) 通过布尔值控制菜单显隐
 * 元服务兼容性：bindMenu(isShow) 从 API 12+ 可用, bindContextMenu(isShown) 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ContextMenuState {
  @Local resultLog: string = '等待操作...'
  @Local menuVisible: boolean = false
  @Local contextMenuVisible: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  StateMenu() {
    Menu() {
      MenuItem({ content: '选项 A' })
        .onClick(() => {
          this.appendLog('状态菜单 — 选项 A')
        })
      MenuItem({ content: '选项 B' })
        .onClick(() => {
          this.appendLog('状态菜单 — 选项 B')
        })
      MenuItem({ content: '选项 C' })
        .onClick(() => {
          this.appendLog('状态菜单 — 选项 C')
        })
    }
  }

  @Builder
  StateContextMenu() {
    Menu() {
      MenuItem({ content: '复制' })
        .onClick(() => {
          this.appendLog('上下文菜单 — 复制')
        })
      MenuItem({ content: '剪切' })
        .onClick(() => {
          this.appendLog('上下文菜单 — 剪切')
        })
      MenuItem({ content: '粘贴' })
        .onClick(() => {
          this.appendLog('上下文菜单 — 粘贴')
        })
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ContextMenu 状态控制弹出')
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

        // ---- 1. bindMenu(isShow) 状态控制 ----
        Text('1. bindMenu(isShow) — 状态控制菜单 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`菜单状态: ${this.menuVisible ? '显示' : '隐藏'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换菜单')
            .fontSize(12)
            .onClick(() => {
              this.menuVisible = !this.menuVisible
              this.appendLog(`bindMenu isShow = ${this.menuVisible}`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Text('此文本绑定了状态菜单')
          .fontSize(14)
          .width('90%')
          .height(60)
          .textAlign(TextAlign.Center)
          .backgroundColor('#E3F2FD')
          .borderRadius(8)
          .bindMenu(this.menuVisible, this.StateMenu, {
            onAppear: () => {
              this.appendLog('状态菜单已弹出')
            },
            onDisappear: () => {
              this.menuVisible = false
              this.appendLog('状态菜单已关闭')
            }
          })

        // ---- 2. bindContextMenu(isShown) 状态控制 ----
        Text('2. bindContextMenu(isShown) — 状态控制上下文菜单 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`菜单状态: ${this.contextMenuVisible ? '显示' : '隐藏'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('弹出上下文菜单')
            .fontSize(12)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              this.contextMenuVisible = true
              this.appendLog('设置 isShown = true')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Text('此文本绑定了状态上下文菜单')
          .fontSize(14)
          .width('90%')
          .height(60)
          .textAlign(TextAlign.Center)
          .backgroundColor('#FCE4EC')
          .borderRadius(8)
          .bindContextMenu(this.contextMenuVisible, this.StateContextMenu, {
            placement: Placement.Bottom,
            aboutToDisappear: () => {
              this.contextMenuVisible = false
              this.appendLog('上下文菜单 aboutToDisappear')
            },
            onAppear: () => {
              this.appendLog('状态上下文菜单已弹出')
            },
            onDisappear: () => {
              this.appendLog('状态上下文菜单已关闭')
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('状态控制接口 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .bindMenu(isShow: boolean, content, options?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .bindContextMenu(isShown: boolean, content, options?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('关键点:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  - isShow/isShown 为 true 时弹出, false 时隐藏')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('  - 需在 aboutToDisappear 中重置状态为 false')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('  - bindContextMenu(isShown) 菜单位置仅由 placement 决定')
            .fontSize(12)
            .fontColor('#666666')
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
