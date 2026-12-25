/**
 * actionsheet-style — ActionSheet 样式定制
 * 展示 width、height、backgroundColor、backgroundBlurStyle、cornerRadius、border、shadow
 * 元服务兼容性：以上样式 API 从 API 12+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ActionSheetStyle {
  @Local resultLog: string = '等待操作...'
  @Local customWidth: number = 300
  @Local customHeight: number = 350
  @Local customRadius: number = 20

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ActionSheet 样式定制')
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

        // ---- 1. 自定义尺寸 ----
        Text('1. 自定义尺寸 (width / height)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Text(`宽: ${this.customWidth}vp`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+20')
            .fontSize(11)
            .onClick(() => { this.customWidth = Math.min(this.customWidth + 20, 400) })
          Button('-20')
            .fontSize(11)
            .onClick(() => { this.customWidth = Math.max(this.customWidth - 20, 200) })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 8 }) {
          Text(`高: ${this.customHeight}vp`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+20')
            .fontSize(11)
            .onClick(() => { this.customHeight = Math.min(this.customHeight + 20, 600) })
          Button('-20')
            .fontSize(11)
            .onClick(() => { this.customHeight = Math.max(this.customHeight - 20, 200) })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('自定义尺寸弹窗')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '自定义尺寸',
                  subtitle: `${this.customWidth} x ${this.customHeight}`,
                  message: '观察弹窗宽高变化',
                  autoCancel: true,
                  width: this.customWidth,
                  height: this.customHeight,
                  confirm: {
                    value: '关闭',
                    action: () => {
                      this.appendLog('自定义尺寸 — 关闭')
                    }
                  },
                  sheets: [
                    { title: '选项 A', action: () => { this.appendLog('自定义尺寸 — A') } },
                    { title: '选项 B', action: () => { this.appendLog('自定义尺寸 — B') } },
                    { title: '选项 C', action: () => { this.appendLog('自定义尺寸 — C') } }
                  ]
                })
                this.appendLog(`尺寸弹窗: ${this.customWidth}x${this.customHeight}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`尺寸弹窗错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 背景色与模糊 ----
        Text('2. 背景色与模糊 (backgroundColor / backgroundBlurStyle)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('白色背景')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '白色背景',
                  message: 'backgroundColor = Color.White',
                  autoCancel: true,
                  backgroundColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('白色背景 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 1', action: () => { this.appendLog('白色背景 — 1') } },
                    { title: '选项 2', action: () => { this.appendLog('白色背景 — 2') } }
                  ]
                })
                this.appendLog('白色背景 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`背景色错误: code=${err.code}`)
              }
            })

          Button('模糊背景')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '模糊背景',
                  message: 'backgroundBlurStyle = COMPONENT_ULTRA_THICK',
                  autoCancel: true,
                  backgroundBlurStyle: BlurStyle.COMPONENT_ULTRA_THICK,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('模糊背景 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 1', action: () => { this.appendLog('模糊背景 — 1') } },
                    { title: '选项 2', action: () => { this.appendLog('模糊背景 — 2') } }
                  ]
                })
                this.appendLog('模糊背景 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`模糊背景错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 圆角与边框 ----
        Text('3. 圆角与边框 (cornerRadius / borderWidth / borderColor / borderStyle)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Text(`圆角: ${this.customRadius}vp`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+5')
            .fontSize(11)
            .onClick(() => { this.customRadius = Math.min(this.customRadius + 5, 50) })
          Button('-5')
            .fontSize(11)
            .onClick(() => { this.customRadius = Math.max(this.customRadius - 5, 0) })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('圆角+蓝色边框')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '圆角与边框',
                  subtitle: `cornerRadius=${this.customRadius}`,
                  message: '蓝色实线边框 + 白色背景',
                  autoCancel: true,
                  cornerRadius: this.customRadius,
                  borderWidth: 2,
                  borderColor: Color.Blue,
                  borderStyle: BorderStyle.Solid,
                  backgroundColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE,
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('圆角边框 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 A', action: () => { this.appendLog('圆角边框 — A') } },
                    { title: '选项 B', action: () => { this.appendLog('圆角边框 — B') } }
                  ]
                })
                this.appendLog(`圆角边框弹窗: radius=${this.customRadius}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`圆角边框错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 阴影效果 ----
        Text('4. 阴影效果 (shadow)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('带阴影弹窗')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '阴影效果',
                  message: '观察弹窗周围的灰色阴影',
                  autoCancel: true,
                  backgroundColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE,
                  shadow: {
                    radius: 20,
                    color: Color.Grey,
                    offsetX: 10,
                    offsetY: 10
                  },
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('阴影弹窗 — 关闭') }
                  },
                  sheets: [
                    { title: '选项 1', action: () => { this.appendLog('阴影弹窗 — 1') } },
                    { title: '选项 2', action: () => { this.appendLog('阴影弹窗 — 2') } }
                  ]
                })
                this.appendLog('阴影 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`阴影弹窗错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 5. 综合样式 ----
        Text('5. 综合样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('全样式定制')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '综合样式',
                  subtitle: '全参数定制',
                  message: 'width + height + cornerRadius + border + shadow',
                  autoCancel: true,
                  width: 320,
                  height: 400,
                  cornerRadius: 24,
                  borderWidth: 1,
                  borderStyle: BorderStyle.Solid,
                  borderColor: '#DDDDDD',
                  backgroundColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE,
                  shadow: {
                    radius: 30,
                    color: '#66000000',
                    offsetX: 0,
                    offsetY: 8
                  },
                  confirm: {
                    defaultFocus: true,
                    value: '确认关闭',
                    action: () => { this.appendLog('综合样式 — 确认关闭') }
                  },
                  cancel: () => { this.appendLog('综合样式 — 遮罩关闭') },
                  sheets: [
                    { title: '操作 1', action: () => { this.appendLog('综合样式 — 操作 1') } },
                    { title: '操作 2', action: () => { this.appendLog('综合样式 — 操作 2') } },
                    { title: '操作 3', action: () => { this.appendLog('综合样式 — 操作 3') } }
                  ]
                })
                this.appendLog('综合样式 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`综合样式错误: code=${err.code}, msg=${err.message}`)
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
          Text('样式 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  width — 弹窗宽度 (默认最大 400vp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  height — 弹窗高度 (默认最大 0.9*(窗口高度-安全区域))')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  cornerRadius — 圆角半径 (默认 32vp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  borderWidth / borderColor / borderStyle — 边框')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  backgroundColor — 背景色 (默认 Transparent)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  backgroundBlurStyle — 背景模糊 (默认 COMPONENT_ULTRA_THICK)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  shadow — 阴影 (ShadowOptions)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: backgroundColor 会与 backgroundBlurStyle 叠加，不期望模糊可设为 BlurStyle.NONE')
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
