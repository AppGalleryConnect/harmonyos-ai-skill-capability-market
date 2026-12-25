/**
 * editabletitlebar-basic — EditableTitleBar 基础用法
 * 展示 leftIconStyle (Back/Cancel)、title、menuItems、onSave、onCancel
 * 元服务兼容性：EditableTitleBar 从 API 11+ 可用
 */
import { EditableTitleBar, EditableLeftIconType } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct EditableTitleBarBasic {
  @Local resultLog: string = '等待操作...'
  @Local currentMode: number = 0 // 0=Back, 1=Cancel

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('EditableTitleBar 可编辑标题栏')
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

        // ---- 1. 仅标题 + 返回按钮 (leftIconStyle: Back) ----
        Text('1. leftIconStyle: Back（返回按钮）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          EditableTitleBar({
            title: '编辑页面',
            leftIconStyle: EditableLeftIconType.Back,
            onSave: () => {
              this.appendLog('Back模式 — 保存回调 onSave')
            },
            onCancel: () => {
              this.appendLog('Back模式 — 取消回调 onCancel')
            }
          })
        }
        .width('100%')

        // ---- 2. Cancel 左侧图标 ----
        Text('2. leftIconStyle: Cancel（取消按钮）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          EditableTitleBar({
            title: '新建笔记',
            leftIconStyle: EditableLeftIconType.Cancel,
            onSave: () => {
              this.appendLog('Cancel模式 — 保存回调 onSave')
            },
            onCancel: () => {
              this.appendLog('Cancel模式 — 取消回调 onCancel')
            }
          })
        }
        .width('100%')

        // ---- 3. 带右侧菜单按钮 ----
        Text('3. 标题 + 右侧菜单按钮 (menuItems)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          EditableTitleBar({
            title: '文档编辑',
            leftIconStyle: EditableLeftIconType.Back,
            menuItems: [
              {
                value: $r('sys.media.ohos_ic_public_copy'),
                isEnabled: true,
                action: () => {
                  this.appendLog('菜单按钮 — 复制')
                }
              },
              {
                value: $r('sys.media.ohos_ic_public_edit'),
                isEnabled: true,
                action: () => {
                  this.appendLog('菜单按钮 — 编辑')
                }
              }
            ],
            onSave: () => {
              this.appendLog('带菜单 — 保存回调')
            },
            onCancel: () => {
              this.appendLog('带菜单 — 取消回调')
            }
          })
        }
        .width('100%')

        // ---- 4. 4个菜单按钮 ----
        Text('4. 最多4个右侧菜单按钮')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          EditableTitleBar({
            title: '高级编辑',
            leftIconStyle: EditableLeftIconType.Cancel,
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
            ],
            onSave: () => {
              this.appendLog('4菜单 — 保存回调')
            },
            onCancel: () => {
              this.appendLog('4菜单 — 取消回调')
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
          Text('EditableTitleBar (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  import { EditableTitleBar } from \'@kit.ArkUI\'')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  EditableTitleBar({ leftIconStyle, title, menuItems?, onSave, onCancel })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  leftIconStyle: EditableLeftIconType.Back | .Cancel')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  menuItems: { value, isEnabled?, action? } (最多4项)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onSave — 右侧保存按钮回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onCancel — 左侧返回/取消按钮回调')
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
