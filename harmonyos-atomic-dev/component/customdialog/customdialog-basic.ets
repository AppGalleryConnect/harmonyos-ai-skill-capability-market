/**
 * customdialog-basic — CustomDialog 基础弹窗
 * 展示 @CustomDialog 装饰器、CustomDialogController、open/close、autoCancel、alignment、cancel 回调
 * 元服务兼容性：CustomDialogController 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@CustomDialog
@Component
struct BasicDialog {
  controller?: CustomDialogController
  @State dialogInput: string = ''
  onConfirm: (value: string) => void = () => {}

  build() {
    Column({ space: 12 }) {
      Text('基础自定义弹窗')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
      TextInput({ placeholder: '请输入内容', text: this.dialogInput })
        .width('90%')
        .height(44)
        .onChange((value: string) => {
          this.dialogInput = value
        })
      Text('这是一段弹窗说明文字，支持自定义内容布局。')
        .fontSize(13)
        .fontColor('#666666')
        .width('90%')
      Row({ space: 16 }) {
        Button('取消')
          .fontSize(14)
          .backgroundColor('#E0E0E0')
          .fontColor('#333333')
          .onClick(() => {
            this.controller?.close()
          })
        Button('确认')
          .fontSize(14)
          .onClick(() => {
            this.onConfirm(this.dialogInput)
            this.controller?.close()
          })
      }
      .margin({ top: 4 })
    }
    .padding(20)
    .alignItems(HorizontalAlign.Center)
  }
}

@ComponentV2
export struct CustomDialogBasic {
  @Local resultLog: string = '等待操作...'
  @Local autoCancelEnabled: boolean = true

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private dialogController: CustomDialogController | null = new CustomDialogController({
    builder: BasicDialog({
      onConfirm: (value: string) => {
        this.appendLog(`基础弹窗确认: "${value}"`)
      }
    }),
    cancel: () => {
      this.appendLog('基础弹窗 — 遮罩层关闭(cancel)')
    },
    autoCancel: true,
    alignment: DialogAlignment.Center,
    offset: { dx: 0, dy: 0 },
    customStyle: false,
    cornerRadius: 16
  })

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('CustomDialog 自定义弹窗')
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

        // ---- 1. 基础弹窗 ----
        Text('1. 基础弹窗 — 居中对齐')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('显示基础弹窗')
          .fontSize(13)
          .onClick(() => {
            try {
              this.dialogController?.open()
              this.appendLog('基础弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`弹窗错误: code=${err.code}, msg=${err.message}`)
            }
          })

        // ---- 2. autoCancel 控制 ----
        Text('2. autoCancel — 点击遮罩是否关闭')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`autoCancel: ${this.autoCancelEnabled ? 'true' : 'false'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.autoCancelEnabled = !this.autoCancelEnabled
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Button('显示 autoCancel 弹窗')
          .fontSize(13)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            try {
              const controller = new CustomDialogController({
                builder: BasicDialog({
                  onConfirm: (value: string) => {
                    this.appendLog(`autoCancel 弹窗确认: "${value}"`)
                  }
                }),
                autoCancel: this.autoCancelEnabled,
                alignment: DialogAlignment.Center,
                cancel: () => {
                  this.appendLog(`autoCancel=${this.autoCancelEnabled} — 遮罩关闭`)
                }
              })
              controller.open()
              this.appendLog(`autoCancel 弹窗已弹出 (autoCancel=${this.autoCancelEnabled})`)
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`弹窗错误: code=${err.code}`)
            }
          })

        // ---- 3. 不同对齐方式 ----
        Text('3. alignment — 弹窗对齐方式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('Center')
            .fontSize(11)
            .height(28)
            .onClick(() => {
              new CustomDialogController({
                builder: BasicDialog({ onConfirm: (v: string) => { this.appendLog(`Center 弹窗确认: "${v}"`) } }),
                alignment: DialogAlignment.Center
              }).open()
            })
          Button('Bottom')
            .fontSize(11)
            .height(28)
            .onClick(() => {
              new CustomDialogController({
                builder: BasicDialog({ onConfirm: (v: string) => { this.appendLog(`Bottom 弹窗确认: "${v}"`) } }),
                alignment: DialogAlignment.Bottom,
                offset: { dx: 0, dy: -20 }
              }).open()
            })
          Button('Top')
            .fontSize(11)
            .height(28)
            .onClick(() => {
              new CustomDialogController({
                builder: BasicDialog({ onConfirm: (v: string) => { this.appendLog(`Top 弹窗确认: "${v}"`) } }),
                alignment: DialogAlignment.Top,
                offset: { dx: 0, dy: 20 }
              }).open()
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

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
          Text('  @CustomDialog struct — 定义弹窗内容')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  CustomDialogController — 弹窗控制器')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .open() / .close() — 打开/关闭弹窗')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  builder / autoCancel / alignment / offset / cancel')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  customStyle / cornerRadius / maskColor / maskRect')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: Controller 仅在 @Component struct 成员变量定义时有效')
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
