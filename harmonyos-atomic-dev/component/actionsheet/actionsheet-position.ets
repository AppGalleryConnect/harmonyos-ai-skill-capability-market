/**
 * actionsheet-position — ActionSheet 位置与遮罩控制
 * 展示 alignment、offset、maskRect、isModal、showInSubWindow
 * 元服务兼容性：alignment/offset 从 API 11+；showInSubWindow/isModal 从 API 12+；maskRect 从 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ActionSheetPosition {
  @Local resultLog: string = '等待操作...'
  @Local isModalEnabled: boolean = true
  @Local currentAlignment: number = 0

  private alignmentOptions: string[] = ['Bottom', 'Center', 'Top', 'TopStart', 'TopEnd', 'BottomStart', 'BottomEnd']
  private alignmentValues: DialogAlignment[] = [
    DialogAlignment.Bottom, DialogAlignment.Center, DialogAlignment.Top,
    DialogAlignment.TopStart, DialogAlignment.TopEnd,
    DialogAlignment.BottomStart, DialogAlignment.BottomEnd
  ]

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ActionSheet 位置与遮罩控制')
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

        // ---- 1. 对齐方式 ----
        Text('1. 对齐方式 (alignment)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Text(`当前: ${this.alignmentOptions[this.currentAlignment]}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.currentAlignment = (this.currentAlignment + 1) % this.alignmentOptions.length
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('显示对齐弹窗')
            .fontSize(13)
            .onClick(() => {
              try {
                const alignment = this.alignmentValues[this.currentAlignment]
                this.getUIContext().showActionSheet({
                  title: `对齐方式: ${this.alignmentOptions[this.currentAlignment]}`,
                  message: '观察弹窗在不同位置的对齐效果',
                  autoCancel: true,
                  alignment: alignment,
                  confirm: {
                    value: '关闭',
                    action: () => {
                      this.appendLog(`alignment=${this.alignmentOptions[this.currentAlignment]} — 关闭`)
                    }
                  },
                  sheets: [
                    { title: '选项 A', action: () => { this.appendLog('对齐弹窗 — A') } },
                    { title: '选项 B', action: () => { this.appendLog('对齐弹窗 — B') } }
                  ]
                })
                this.appendLog(`对齐弹窗: ${this.alignmentOptions[this.currentAlignment]}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`对齐弹窗错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 偏移量 ----
        Text('2. 偏移量 (offset)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('向下偏移 -50vp')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '偏移测试',
                  message: 'offset: { dx: 0, dy: -50 }',
                  autoCancel: true,
                  alignment: DialogAlignment.Bottom,
                  offset: { dx: 0, dy: -50 },
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('偏移弹窗(dy=-50) — 关闭') }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('偏移弹窗 — 选项') } }
                  ]
                })
                this.appendLog('偏移弹窗(dy=-50) 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`偏移弹窗错误: code=${err.code}`)
              }
            })

          Button('水平偏移 +50vp')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '偏移测试',
                  message: 'offset: { dx: 50, dy: -20 }',
                  autoCancel: true,
                  alignment: DialogAlignment.Bottom,
                  offset: { dx: 50, dy: -20 },
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('偏移弹窗(dx=50) — 关闭') }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('偏移弹窗 — 选项') } }
                  ]
                })
                this.appendLog('偏移弹窗(dx=50) 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`偏移弹窗错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 模态/非模态 ----
        Text('3. 模态控制 (isModal)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`isModal: ${this.isModalEnabled ? 'true (有蒙层)' : 'false (无蒙层)'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.isModalEnabled = !this.isModalEnabled
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('测试 isModal')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: 'isModal 测试',
                  message: `isModal = ${this.isModalEnabled}`,
                  autoCancel: true,
                  isModal: this.isModalEnabled,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog(`isModal=${this.isModalEnabled} — 关闭`) }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('isModal 测试 — 选项') } }
                  ]
                })
                this.appendLog(`isModal ActionSheet 已弹出 (${this.isModalEnabled})`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`isModal 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 遮罩区域 (maskRect) ----
        Text('4. 遮罩区域 (maskRect)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('半屏遮罩')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '半屏遮罩',
                  message: '遮罩区域为上半屏，下半屏事件可穿透',
                  autoCancel: true,
                  maskRect: {
                    x: 0,
                    y: 0,
                    width: '100%',
                    height: '50%'
                  },
                  alignment: DialogAlignment.Top,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('半屏遮罩 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 1', action: () => { this.appendLog('半屏遮罩 — 1') } },
                    { title: '选项 2', action: () => { this.appendLog('半屏遮罩 — 2') } }
                  ]
                })
                this.appendLog('半屏遮罩 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`maskRect 错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 5. 子窗口显示 ----
        Text('5. 子窗口显示 (showInSubWindow)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('子窗口弹窗')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '子窗口弹窗',
                  message: 'showInSubWindow = true，弹窗在主窗口外显示',
                  autoCancel: true,
                  showInSubWindow: true,
                  isModal: true,
                  alignment: DialogAlignment.Center,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('子窗口弹窗 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 1', action: () => { this.appendLog('子窗口 — 1') } },
                    { title: '选项 2', action: () => { this.appendLog('子窗口 — 2') } }
                  ]
                })
                this.appendLog('子窗口 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`子窗口错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('位置 API (元服务兼容):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  alignment — 对齐方式 (默认 Bottom), 元服务 API 11+')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offset — 偏移量 {dx, dy}, 元服务 API 11+')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  maskRect — 遮罩区域 (默认全屏), 元服务 API 11+')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  isModal — 模态窗口 (默认 true), 元服务 API 12+')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  showInSubWindow — 子窗口显示 (默认 false), 元服务 API 12+')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('DialogAlignment: Bottom/Center/Top/TopStart/TopEnd/BottomStart/BottomEnd')
            .fontSize(12)
            .fontColor('#999999')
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
