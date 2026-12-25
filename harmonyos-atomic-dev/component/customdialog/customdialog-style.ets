/**
 * customdialog-style — CustomDialog 样式定制
 * 展示 customStyle、backgroundColor、cornerRadius、borderWidth/Color/Style、width/height、shadow
 * 元服务兼容性：基础样式 API 11+, border/width/height/shadow/backgroundBlurStyle 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@CustomDialog
struct StyleDialogContent {
  controller?: CustomDialogController
  build() {
    Column({ space: 12 }) {
      Text('样式定制弹窗')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
      Text('此弹窗展示了 CustomDialog 的样式选项，包括圆角、边框、背景色、阴影等。')
        .fontSize(13)
        .fontColor('#666666')
        .width('100%')
      Button('关闭')
        .fontSize(14)
        .onClick(() => {
          this.controller?.close()
        })
    }
    .padding(16)
    .alignItems(HorizontalAlign.Center)
  }
}

@ComponentV2
export struct CustomDialogStyle {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('CustomDialog 样式定制')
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

        // ---- 1. backgroundColor + cornerRadius ----
        Text('1. backgroundColor + cornerRadius (API 11+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('显示带背景色弹窗')
          .fontSize(13)
          .onClick(() => {
            try {
              new CustomDialogController({
                builder: StyleDialogContent(),
                backgroundColor: Color.White,
                cornerRadius: 24,
                alignment: DialogAlignment.Center,
                cancel: () => { this.appendLog('背景色弹窗关闭') }
              }).open()
              this.appendLog('带背景色弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`错误: ${err.code}`)
            }
          })

        // ---- 2. border + shadow (API 12+) ----
        Text('2. border + width/height + shadow (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示带边框阴影弹窗')
          .fontSize(13)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            try {
              new CustomDialogController({
                builder: StyleDialogContent(),
                alignment: DialogAlignment.Center,
                customStyle: false,
                cornerRadius: 20,
                width: 300,
                borderWidth: 1,
                borderStyle: BorderStyle.Solid,
                borderColor: '#007DFF',
                backgroundColor: Color.White,
                shadow: ({ radius: 20, color: '#66000000', offsetX: 0, offsetY: 4 }),
                cancel: () => { this.appendLog('边框阴影弹窗关闭') }
              }).open()
              this.appendLog('带边框阴影弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`错误: ${err.code}`)
            }
          })

        // ---- 3. customStyle: true — 完全自定义 ----
        Text('3. customStyle: true — 完全自定义容器')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示自定义容器弹窗')
          .fontSize(13)
          .backgroundColor('#00B578')
          .onClick(() => {
            try {
              new CustomDialogController({
                builder: StyleDialogContent(),
                customStyle: true,
                alignment: DialogAlignment.Center,
                cancel: () => { this.appendLog('customStyle 弹窗关闭') }
              }).open()
              this.appendLog('customStyle=true 弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`错误: ${err.code}`)
            }
          })

        // ---- 4. maskColor + maskRect ----
        Text('4. maskColor — 蒙层颜色 (API 11+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示半透明蒙层弹窗')
          .fontSize(13)
          .onClick(() => {
            try {
              new CustomDialogController({
                builder: StyleDialogContent(),
                maskColor: '#66000000',
                backgroundColor: Color.White,
                cornerRadius: 16,
                alignment: DialogAlignment.Center,
                cancel: () => { this.appendLog('蒙层弹窗关闭') }
              }).open()
              this.appendLog('蒙层弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`错误: ${err.code}`)
            }
          })

        // ---- 5. openAnimation / closeAnimation ----
        Text('5. openAnimation / closeAnimation (API 11+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示带动画弹窗')
          .fontSize(13)
          .onClick(() => {
            try {
              new CustomDialogController({
                builder: StyleDialogContent(),
                alignment: DialogAlignment.Center,
                cornerRadius: 16,
                backgroundColor: Color.White,
                openAnimation: { duration: 500, curve: Curve.EaseOut },
                closeAnimation: { duration: 300, curve: Curve.EaseIn },
                cancel: () => { this.appendLog('动画弹窗关闭') }
              }).open()
              this.appendLog('带动画弹窗已弹出')
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`错误: ${err.code}`)
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('样式属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  backgroundColor / cornerRadius / customStyle / maskColor')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  maskRect / openAnimation / closeAnimation')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('样式属性 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  width / height / borderWidth / borderColor / borderStyle')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  shadow / backgroundBlurStyle / isModal / onWillDismiss')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: customStyle=true 时圆角为0、背景透明、不支持设置宽高边框')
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
