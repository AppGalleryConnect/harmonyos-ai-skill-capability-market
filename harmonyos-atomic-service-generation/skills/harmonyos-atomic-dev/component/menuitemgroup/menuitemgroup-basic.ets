/**
 * menuitemgroup-basic — MenuItemGroup 基础用法
 * 展示 header/footer 分组标题、与 bindMenu/bindContextMenu 配合使用
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct MenuItemGroupBasic {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  MenuWithGroups() {
    Menu() {
      MenuItemGroup({ header: '编辑操作' }) {
        MenuItem({ content: '复制' })
          .onClick(() => { this.appendLog('点击: 复制') })
        MenuItem({ content: '粘贴' })
          .onClick(() => { this.appendLog('点击: 粘贴') })
        MenuItem({ content: '剪切' })
          .onClick(() => { this.appendLog('点击: 剪切') })
      }
      MenuItemGroup({ header: '文件操作', footer: '更多操作即将推出' }) {
        MenuItem({ content: '保存' })
          .onClick(() => { this.appendLog('点击: 保存') })
        MenuItem({ content: '另存为' })
          .onClick(() => { this.appendLog('点击: 另存为') })
      }
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('MenuItemGroup 菜单分组')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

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

        Text('1. bindMenu 触发菜单分组')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('点击打开菜单')
          .width('60%')
          .bindMenu(this.MenuWithGroups)

        Text('2. 长按触发上下文菜单')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('长按此文字触发菜单')
          .fontSize(16)
          .padding(16)
          .backgroundColor('#E3F2FD')
          .borderRadius(8)
          .bindContextMenu(this.MenuWithGroups, ResponseType.LongPress)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('MenuItemGroup (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  MenuItemGroup({ header?, footer? }) { MenuItem... }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  header — 分组标题 (ResourceStr)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  footer — 分组尾部说明 (ResourceStr)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  子组件: 仅支持 MenuItem')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  使用场景: 在 Menu/.bindMenu/.bindContextMenu 内部')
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
