/**
 * composetitlebar-basic — ComposeTitleBar 基础用法
 * 展示 title、subtitle、menuItems（右侧菜单按钮）、item（左侧头像）
 * 元服务兼容性：ComposeTitleBar 从 API 11+ 可用
 */
import { ComposeTitleBar, ComposeTitleBarMenuItem } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ComposeTitleBarBasic {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ComposeTitleBar 标题栏')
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

        // ---- 1. 仅标题 ----
        Text('1. 仅标题')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          ComposeTitleBar({ title: '页面标题' })
        }
        .width('100%')

        // ---- 2. 标题 + 副标题 ----
        Text('2. 标题 + 副标题')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          ComposeTitleBar({
            title: '设置',
            subtitle: '应用设置与管理'
          })
        }
        .width('100%')

        // ---- 3. 标题 + 右侧菜单按钮 ----
        Text('3. 标题 + 右侧菜单按钮 (menuItems)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          ComposeTitleBar({
            title: '消息',
            subtitle: '3条未读消息',
            menuItems: [
              {
                value: $r('sys.media.ohos_save_button_filled'),
                isEnabled: true,
                action: () => {
                  this.appendLog('菜单按钮 — 保存')
                }
              },
              {
                value: $r('sys.media.ohos_ic_public_copy'),
                isEnabled: true,
                action: () => {
                  this.appendLog('菜单按钮 — 复制')
                }
              }
            ]
          })
        }
        .width('100%')

        // ---- 4. 标题 + 左侧头像 (item) ----
        Text('4. 标题 + 左侧头像 (item)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          ComposeTitleBar({
            title: '个人中心',
            subtitle: '已登录',
            item: {
              isEnabled: true,
              value: $r('sys.media.ohos_app_icon')
            },
            menuItems: [
              {
                isEnabled: true,
                value: $r('sys.media.ohos_ic_public_edit'),
                action: () => {
                  this.appendLog('头像标题栏 — 编辑按钮')
                }
              }
            ]
          })
        }
        .width('100%')

        // ---- 5. 4个菜单按钮 ----
        Text('5. 最多4个右侧菜单按钮')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          ComposeTitleBar({
            title: '文件管理',
            subtitle: '最近文档',
            menuItems: [
              {
                value: $r('sys.media.ohos_save_button_filled'),
                isEnabled: true,
                action: () => { this.appendLog('菜单 — 保存') }
              },
              {
                value: $r('sys.media.ohos_ic_public_copy'),
                isEnabled: true,
                action: () => { this.appendLog('菜单 — 复制') }
              },
              {
                value: $r('sys.media.ohos_ic_public_edit'),
                isEnabled: true,
                action: () => { this.appendLog('菜单 — 编辑') }
              },
              {
                value: $r('sys.media.ohos_ic_public_remove'),
                isEnabled: true,
                action: () => { this.appendLog('菜单 — 移除') }
              }
            ]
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
          Text('ComposeTitleBar (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  import { ComposeTitleBar } from \'@kit.ArkUI\'')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ComposeTitleBar({ item?, title, subtitle?, menuItems? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ComposeTitleBarMenuItem: { value, isEnabled?, action? }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  item — 左侧头像菜单项 (不支持 action)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  menuItems — 右侧菜单列表 (最多4项)')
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
