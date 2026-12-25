/**
 * toast-style — Toast 样式自定义
 * 展示 backgroundColor、textColor、backgroundBlurStyle、shadow 样式参数
 * 元服务兼容性：样式参数从 API 12+ 可用
 */
import { promptAction } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

class ColorItem {
  name: string = ''
  value: ResourceColor = Color.Transparent

  constructor(name: string, value: ResourceColor) {
    this.name = name
    this.value = value
  }
}

@ComponentV2
export struct ToastStyle {
  @Local resultLog: string = '等待操作...'
  @Local selectedBgColor: number = 0
  @Local selectedTextColor: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private bgColorList: ColorItem[] = [
    new ColorItem('默认(透明)', Color.Transparent),
    new ColorItem('黑色', '#CC000000'),
    new ColorItem('蓝色', '#CC007DFF'),
    new ColorItem('绿色', '#CC00B578'),
    new ColorItem('红色', '#CCFF4444')
  ]

  private textColorList: ColorItem[] = [
    new ColorItem('默认(黑)', Color.Black),
    new ColorItem('白色', Color.White),
    new ColorItem('黄色', '#FFD700'),
    new ColorItem('浅灰', '#CCCCCC')
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Toast 样式自定义')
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

        // ---- 1. 背景颜色 ----
        Text('1. backgroundColor 背景颜色 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
          ForEach(this.bgColorList, (item: ColorItem, index: number) => {
            Button(item.name)
              .fontSize(12)
              .height(32)
              .margin(4)
              .backgroundColor(this.selectedBgColor === index ? '#007DFF' : '#E0E0E0')
              .fontColor(this.selectedBgColor === index ? Color.White : '#333333')
              .onClick(() => {
                this.selectedBgColor = index
              })
          })
        }
        .width('90%')

        Row({ space: 12 }) {
          Button('显示背景色 Toast')
            .fontSize(13)
            .onClick(() => {
              const bgItem = this.bgColorList[this.selectedBgColor]
              try {
                promptAction.showToast({
                  message: `背景色: ${bgItem.name}`,
                  duration: 2000,
                  backgroundColor: bgItem.value,
                  backgroundBlurStyle: BlurStyle.NONE
                })
                this.appendLog(`Toast bgColor=${bgItem.name}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 文字颜色 ----
        Text('2. textColor 文字颜色 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
          ForEach(this.textColorList, (item: ColorItem, index: number) => {
            Button(item.name)
              .fontSize(12)
              .height(32)
              .margin(4)
              .backgroundColor(this.selectedTextColor === index ? '#007DFF' : '#E0E0E0')
              .fontColor(this.selectedTextColor === index ? Color.White : '#333333')
              .onClick(() => {
                this.selectedTextColor = index
              })
          })
        }
        .width('90%')

        Row({ space: 12 }) {
          Button('显示文字色 Toast')
            .fontSize(13)
            .onClick(() => {
              const textItem = this.textColorList[this.selectedTextColor]
              try {
                promptAction.showToast({
                  message: `文字颜色: ${textItem.name}`,
                  duration: 2000,
                  textColor: textItem.value,
                  backgroundColor: '#CC000000',
                  backgroundBlurStyle: BlurStyle.NONE
                })
                this.appendLog(`Toast textColor=${textItem.name}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 模糊材质 ----
        Text('3. backgroundBlurStyle 模糊材质 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('默认模糊')
            .fontSize(12)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '默认模糊材质',
                  duration: 2000,
                  backgroundBlurStyle: BlurStyle.COMPONENT_ULTRA_THICK
                })
                this.appendLog('Toast COMPONENT_ULTRA_THICK')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('关闭模糊')
            .fontSize(12)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '无模糊, 纯色背景',
                  duration: 2000,
                  backgroundBlurStyle: BlurStyle.NONE,
                  backgroundColor: '#CC007DFF',
                  textColor: Color.White
                })
                this.appendLog('Toast BlurStyle.NONE')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 阴影效果 ----
        Text('4. shadow 阴影效果 (API 12+)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('默认阴影')
            .fontSize(12)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '默认阴影效果',
                  duration: 2000
                })
                this.appendLog('Toast 默认阴影')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('自定义阴影')
            .fontSize(12)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '自定义阴影',
                  duration: 2000,
                  shadow: {
                    radius: 20,
                    color: '#66000000',
                    offsetX: 0,
                    offsetY: 4
                  }
                })
                this.appendLog('Toast 自定义阴影')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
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
          Button('深色主题 Toast')
            .fontSize(13)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '深色主题 Toast 示例',
                  duration: 2500,
                  backgroundColor: '#CC333333',
                  textColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE,
                  shadow: { radius: 15, color: '#33000000', offsetX: 0, offsetY: 2 }
                })
                this.appendLog('深色主题 Toast')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('亮色主题 Toast')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '亮色主题 Toast 示例',
                  duration: 2500,
                  backgroundColor: '#EEEFFFFFF',
                  textColor: '#333333',
                  backgroundBlurStyle: BlurStyle.NONE,
                  shadow: { radius: 10, color: '#22000000', offsetX: 0, offsetY: 2 }
                })
                this.appendLog('亮色主题 Toast')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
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
          Text('样式参数 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  backgroundColor: ResourceColor — 背板颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  textColor: ResourceColor — 文本颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  backgroundBlurStyle: BlurStyle — 模糊材质')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  shadow: ShadowOptions — 背板阴影')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  backgroundColor 会与 backgroundBlurStyle 叠加')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  设 BlurStyle.NONE 可关闭模糊, 使背景色生效')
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
