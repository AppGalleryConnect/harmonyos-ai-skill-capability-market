/**
 * selecttitlebar-basic — SelectTitleBar 下拉菜单标题栏基础用法
 * 展示 options/selected/onSelected, subtitle, badgeValue, hidesBackButton, menuItems
 * 元服务兼容性：从 API 11+ 可用
 */
import { SelectTitleBar, SelectTitleBarMenuItem } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct SelectTitleBarBasic {
  @Local resultLog: string = '等待操作...'
  @Local selectedIndex: number = 0
  @Local hidesBack: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private menuItems: Array<SelectTitleBarMenuItem> = [
    {
      value: $r('sys.media.ohos_save_button_filled'),
      isEnabled: true,
      action: () => { this.appendLog('菜单按钮 — 保存') }
    },
    {
      value: $r('sys.media.ohos_ic_public_copy'),
      isEnabled: true,
      action: () => { this.appendLog('菜单按钮 — 复制') }
    }
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('SelectTitleBar 下拉菜单标题栏')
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

        // ---- 1. 基本下拉标题栏（隐藏返回按钮）----
        Text('1. 基本下拉选择（hidesBackButton: true）')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          SelectTitleBar({
            options: [
              { value: '所有照片' },
              { value: '本地（设备）' },
              { value: '本地（储存卡）' }
            ],
            selected: this.selectedIndex,
            hidesBackButton: true,
            onSelected: (index: number) => {
              this.selectedIndex = index
              this.appendLog(`下拉选中: index=${index}`)
            }
          })
        }
        .width('100%')

        // ---- 2. 带返回按钮 ----
        Text('2. 带返回按钮 (hidesBackButton: false)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          SelectTitleBar({
            options: [
              { value: '页面A' },
              { value: '页面B' },
              { value: '页面C' }
            ],
            selected: 0,
            hidesBackButton: false,
            onSelected: (index: number) => {
              this.appendLog(`带返回: index=${index}`)
            }
          })
        }
        .width('100%')

        // ---- 3. 带副标题和菜单按钮 ----
        Text('3. 带副标题 + 右侧菜单按钮')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          SelectTitleBar({
            options: [
              { value: '所有照片' },
              { value: '本地（设备）' },
              { value: '本地（储存卡）' }
            ],
            selected: 1,
            subtitle: 'example@example.com',
            menuItems: this.menuItems,
            onSelected: (index: number) => {
              this.appendLog(`完整模式: index=${index}`)
            }
          })
        }
        .width('100%')

        // ---- 4. 带消息标记 ----
        Text('4. 带消息标记 (badgeValue)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          SelectTitleBar({
            options: [
              { value: '所有消息' },
              { value: '未读消息' },
              { value: '已读消息' }
            ],
            selected: 0,
            subtitle: '99条未读',
            badgeValue: 99,
            hidesBackButton: true,
            menuItems: this.menuItems,
            onSelected: (index: number) => {
              this.appendLog(`消息模式: index=${index}`)
            }
          })
        }
        .width('100%')

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('SelectTitleBar (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  import { SelectTitleBar } from \'@kit.ArkUI\'')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  SelectTitleBar({ selected, options, menuItems?, subtitle?, badgeValue?, hidesBackButton?, onSelected? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  options: Array<SelectOption> — 下拉菜单选项')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  menuItems: { value, isEnabled?, action? } (最多4项)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  hidesBackButton — 是否隐藏返回箭头')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  badgeValue — 消息标记 (≤0不显示, 最大99)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: 不支持通用属性和通用事件')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
            .margin({ top: 4 })
          Text('注意: 入参对象不可为 undefined')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('注意: selected 是 @Prop 装饰器，需使用 @State 传入')
            .fontSize(12)
            .fontColor('#FF6B00')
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
