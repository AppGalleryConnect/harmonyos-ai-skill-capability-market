/**
 * popup-basic — Popup 气泡提示基础用法
 * 展示 bindPopup 基本用法、按钮、位置控制、自定义内容
 * 元服务兼容性：bindPopup 从 API 11+ 可用，部分属性 12+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct PopupBasic {
  @Local resultLog: string = '等待操作...'
  @Local showTextPopup: boolean = false
  @Local showButtonPopup: boolean = false
  @Local showCustomPopup: boolean = false
  @Local popupPlacement: Placement = Placement.Bottom

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  customPopupBuilder() {
    Column() {
      Text('自定义气泡内容')
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
      Text('这里可以放置任意自定义组件')
        .fontSize(13)
        .fontColor('#666666')
        .margin({ top: 4 })
      Button('关闭')
        .fontSize(12)
        .margin({ top: 8 })
        .onClick(() => {
          this.showCustomPopup = false
          this.appendLog('自定义气泡: 手动关闭')
        })
    }
    .padding(16)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Popup 气泡提示')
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

        // ---- 1. 文本气泡 ----
        Text('1. 基本文本气泡')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('显示文本气泡')
          .onClick(() => {
            this.showTextPopup = !this.showTextPopup
            this.appendLog(`文本气泡: ${this.showTextPopup ? '显示' : '隐藏'}`)
          })
          .bindPopup(this.showTextPopup, {
            message: '这是一个基础文本气泡提示',
            placement: Placement.Bottom,
            onStateChange: (e) => {
              this.appendLog(`气泡状态: isVisible=${e.isVisible}`)
            }
          })

        // ---- 2. 带按钮气泡 ----
        Text('2. 带按钮的气泡')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示按钮气泡')
          .onClick(() => {
            this.showButtonPopup = !this.showButtonPopup
          })
          .bindPopup(this.showButtonPopup, {
            message: '确认执行此操作？',
            primaryButton: {
              value: '确认',
              action: () => {
                this.showButtonPopup = false
                this.appendLog('气泡按钮: 确认')
              }
            },
            secondaryButton: {
              value: '取消',
              action: () => {
                this.showButtonPopup = false
                this.appendLog('气泡按钮: 取消')
              }
            }
          })

        // ---- 3. 自定义气泡内容 ----
        Text('3. 自定义气泡内容 (CustomPopupOptions)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示自定义气泡')
          .onClick(() => {
            this.showCustomPopup = !this.showCustomPopup
          })
          .bindPopup(this.showCustomPopup, {
            builder: this.customPopupBuilder,
            placement: Placement.Top,
            onStateChange: (e) => {
              if (!e.isVisible) {
                this.showCustomPopup = false
              }
            }
          })

        // ---- 4. 位置控制 ----
        Text('4. 弹出位置控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('Top').fontSize(12).onClick(() => { this.popupPlacement = Placement.Top })
          Button('Bottom').fontSize(12).onClick(() => { this.popupPlacement = Placement.Bottom })
          Button('Left').fontSize(12).onClick(() => { this.popupPlacement = Placement.Left })
          Button('Right').fontSize(12).onClick(() => { this.popupPlacement = Placement.Right })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        Button('位置测试')
          .bindPopup(true, {
            message: `当前位置: ${this.popupPlacement}`,
            placement: this.popupPlacement,
            enableArrow: true
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('bindPopup (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .bindPopup(show, PopupOptions | CustomPopupOptions)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('PopupOptions: message, primaryButton, secondaryButton')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  placement, offset, enableArrow, targetSpace, mask')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('CustomPopupOptions: builder, placement, onStateChange')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('API 12+: autoCancel, width, radius, shadow, transition')
            .fontSize(12)
            .fontColor('#00B578')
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
