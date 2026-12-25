/**
 * contextmenu-basic — ContextMenu 基础用法
 * 展示 bindMenu(MenuElement[]) 点击菜单 和 bindContextMenu 长按菜单
 * 元服务兼容性：bindMenu/bindContextMenu 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ContextMenuBasic {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  LongPressMenu() {
    Column() {
      Text('操作1: 复制')
        .fontSize(14)
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('长按菜单 — 复制')
        })
      Divider().height(0.5).color('#E0E0E0')
      Text('操作2: 粘贴')
        .fontSize(14)
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('长按菜单 — 粘贴')
        })
      Divider().height(0.5).color('#E0E0E0')
      Text('操作3: 删除')
        .fontSize(14)
        .fontColor('#FA2A2D')
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.appendLog('长按菜单 — 删除')
        })
    }
    .width(120)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ContextMenu 上下文菜单')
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

        // ---- 1. bindMenu 点击菜单 ----
        Text('1. bindMenu — 点击弹出菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('点击此文本弹出菜单')
          .fontSize(16)
          .fontColor('#007DFF')
          .width('90%')
          .height(60)
          .textAlign(TextAlign.Center)
          .backgroundColor('#E8F4FD')
          .borderRadius(8)
          .bindMenu([
            {
              value: '新建文件',
              action: () => {
                this.appendLog('点击菜单 — 新建文件')
              }
            },
            {
              value: '打开文件',
              action: () => {
                this.appendLog('点击菜单 — 打开文件')
              }
            },
            {
              value: '保存文件',
              action: () => {
                this.appendLog('点击菜单 — 保存文件')
              }
            }
          ], {
            onAppear: () => {
              this.appendLog('点击菜单已弹出')
            },
            onDisappear: () => {
              this.appendLog('点击菜单已关闭')
            }
          })

        // ---- 2. bindContextMenu 长按菜单 ----
        Text('2. bindContextMenu — 长按弹出菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('长按此区域弹出上下文菜单')
          .fontSize(16)
          .fontColor('#FF6B00')
          .width('90%')
          .height(80)
          .textAlign(TextAlign.Center)
          .backgroundColor('#FFF3E0')
          .borderRadius(8)
          .bindContextMenu(this.LongPressMenu, ResponseType.LongPress, {
            onAppear: () => {
              this.appendLog('长按菜单已弹出')
            },
            onDisappear: () => {
              this.appendLog('长按菜单已关闭')
            }
          })

        // ---- 3. bindContextMenu 右键菜单 (PC/2in1) ----
        Text('3. bindContextMenu — 右键点击菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('右键点击此区域 (PC/2in1设备)')
          .fontSize(16)
          .fontColor('#00B578')
          .width('90%')
          .height(60)
          .textAlign(TextAlign.Center)
          .backgroundColor('#E8F5E9')
          .borderRadius(8)
          .bindContextMenu(this.LongPressMenu, ResponseType.RightClick)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('核心 API (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .bindMenu(MenuElement[] | CustomBuilder, options?) — 点击弹出')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  MenuElement: { value, icon?, action }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .bindContextMenu(CustomBuilder, ResponseType, options?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ResponseType: LongPress | RightClick')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ContextMenu.close() — 关闭菜单 (API 18 废弃, 推荐 getUIContext())')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: bindContextMenu 仅支持子窗显示, 不支持 CustomBuilder 中弹多级菜单')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
            .margin({ top: 4 })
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
