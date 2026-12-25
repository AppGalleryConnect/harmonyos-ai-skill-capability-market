/**
 * bindsheet-style — 半模态样式自定义
 * 展示 preferType 居中/跟手样式、蒙层颜色、边框、阴影等外观配置
 * 元服务兼容性: preferType 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct BindSheetStyle {
  @Local resultLog: string = '等待操作...'
  @Local isShowCenter: boolean = false
  @Local isShowPopup: boolean = false
  @Local isShowCustomBg: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  @Builder
  centerBuilder() {
    Column({ space: 12 }) {
      Text('居中弹窗')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
      Text('这是居中样式的半模态弹窗')
        .fontSize(14)
        .fontColor('#666666')
      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowCenter = false
        })
    }
    .width('100%')
    .padding(24)
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  popupBuilder() {
    Column({ space: 12 }) {
      Text('跟手弹窗')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
      Text('这是跟手样式的半模态弹窗，面板不会跟随滑动')
        .fontSize(14)
        .fontColor('#666666')
      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowPopup = false
        })
    }
    .width('100%')
    .padding(24)
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  customBgBuilder() {
    Column({ space: 12 }) {
      Text('自定义外观')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
      Text('自定义蒙层颜色、边框、阴影')
        .fontSize(14)
        .fontColor('#666666')
      Button('关闭')
        .fontSize(13)
        .onClick(() => {
          this.isShowCustomBg = false
        })
    }
    .width('100%')
    .padding(24)
    .alignItems(HorizontalAlign.Center)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('bindSheet 样式自定义')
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
            .maxLines(15)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. 居中弹窗 ----
        Text('1. 居中样式 (SheetType.CENTER)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('窗口宽度 >= 600vp 时默认居中样式，默认高度 560vp')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示居中半模态')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.isShowCenter = true
            this.appendLog('触发居中半模态')
          })
          .bindSheet($$this.isShowCenter, this.centerBuilder(), {
            preferType: SheetType.CENTER,
            height: 400,
            backgroundColor: Color.White,
            maskColor: '#66000000',
            showClose: true,
            onAppear: () => {
              this.appendLog('居中半模态已显示')
            },
            onDisappear: () => {
              this.appendLog('居中半模态已关闭')
            }
          })

        // ---- 2. 跟手弹窗 ----
        Text('2. 跟手样式 (SheetType.POPUP)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('跟手弹窗不下滑关闭，默认允许下层交互')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('显示跟手半模态')
          .fontSize(14)
          .backgroundColor('#049404')
          .onClick(() => {
            this.isShowPopup = true
            this.appendLog('触发跟手半模态')
          })
          .bindSheet($$this.isShowPopup, this.popupBuilder(), {
            preferType: SheetType.POPUP,
            height: 350,
            backgroundColor: '#FFFFF0',
            showClose: true,
            enableOutsideInteractive: true,
            onAppear: () => {
              this.appendLog('跟手半模态已显示')
            },
            onDisappear: () => {
              this.appendLog('跟手半模态已关闭')
            }
          })

        // ---- 3. 自定义外观 ----
        Text('3. 自定义蒙层/边框/阴影')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Button('显示自定义外观半模态')
          .fontSize(14)
          .backgroundColor('#FF6B00')
          .onClick(() => {
            this.isShowCustomBg = true
            this.appendLog('触发自定义外观半模态')
          })
          .bindSheet($$this.isShowCustomBg, this.customBgBuilder(), {
            height: SheetSize.MEDIUM,
            backgroundColor: '#F0E6FF',
            maskColor: '#33000000',
            borderWidth: 2,
            borderColor: '#9B59B6',
            shadow: { radius: 20, color: '#339B59B6', offsetX: 0, offsetY: -5 },
            showClose: true,
            dragBar: true,
            title: { title: '自定义外观面板' },
            onAppear: () => {
              this.appendLog('自定义外观半模态已显示')
            }
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('可用 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  preferType: SheetType — 弹窗样式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  maskColor: ResourceColor — 蒙层颜色 (元服务 API 11+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  backgroundColor: ResourceColor — 背景色 (元服务 API 11+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  enableOutsideInteractive: boolean — 下层是否可交互')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  borderWidth/borderColor/borderStyle — 边框')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  shadow: ShadowOptions — 阴影')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  blurStyle: BlurStyle — 模糊背景')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('SheetType 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  BOTTOM — 底部弹窗 (默认)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  CENTER — 居中弹窗')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  POPUP — 跟手弹窗 (不下滑关闭)')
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
