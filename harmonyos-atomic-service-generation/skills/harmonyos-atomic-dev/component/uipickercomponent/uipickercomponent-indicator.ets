/**
 * uipickercomponent-indicator — selectionIndicator 选中项指示器
 * 展示 BACKGROUND 背景 / DIVIDER 分割线两种指示器样式
 * 元服务兼容: API 22+ selectionIndicator 可用
 */
import { LengthMetrics } from '@kit.ArkUI'

@ComponentV2
export struct UIPickerComponentIndicator {
  @Local indicatorType: PickerIndicatorType = PickerIndicatorType.BACKGROUND
  @Local bgColor: string = '#FFCDD2'
  @Local dividerColor: string = '#FF6B00'
  @Local strokeWidth: number = 4
  @Local resultText: string = '当前: BACKGROUND 背景指示器'
  @Local eventLog: string = '切换类型查看效果'

  private items: string[] = ['红', '橙', '黄', '绿', '青', '蓝', '紫', '黑', '白', '灰']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('selectionIndicator 指示器样式')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultText)
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        Column() {
          Text(this.eventLog)
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
            .padding(12)
        }
        .width('90%')
        .backgroundColor('#F0F0F0')
        .borderRadius(8)

        // 类型切换
        Text('指示器类型切换')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('BACKGROUND')
            .fontSize(12)
            .height(36)
            .backgroundColor(this.indicatorType === PickerIndicatorType.BACKGROUND ? '#007DFF' : '#CCCCCC')
            .onClick(() => {
              try {
                this.indicatorType = PickerIndicatorType.BACKGROUND
                this.resultText = '当前: BACKGROUND 背景指示器'
                this.eventLog = '切换为背景指示器模式'
              } catch (err) {
                this.eventLog = `错误: ${(err as BusinessError).message}`
              }
            })
          Button('DIVIDER')
            .fontSize(12)
            .height(36)
            .backgroundColor(this.indicatorType === PickerIndicatorType.DIVIDER ? '#007DFF' : '#CCCCCC')
            .onClick(() => {
              try {
                this.indicatorType = PickerIndicatorType.DIVIDER
                this.resultText = '当前: DIVIDER 分割线指示器'
                this.eventLog = '切换为分割线指示器模式'
              } catch (err) {
                this.eventLog = `错误: ${(err as BusinessError).message}`
              }
            })
        }

        // 背景指示器颜色
        Text('背景颜色 (仅 BACKGROUND 生效)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('红色').fontSize(12).height(36)
            .onClick(() => { this.bgColor = '#FFCDD2' })
          Button('蓝色').fontSize(12).height(36)
            .onClick(() => { this.bgColor = '#BBDEFB' })
          Button('绿色').fontSize(12).height(36)
            .onClick(() => { this.bgColor = '#C8E6C9' })
        }

        // 分割线设置 (仅 DIVIDER 生效)
        Text('分割线设置 (仅 DIVIDER 生效)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('线宽2').fontSize(12).height(36)
            .onClick(() => { this.strokeWidth = 2 })
          Button('线宽6').fontSize(12).height(36)
            .onClick(() => { this.strokeWidth = 6 })
          Button('橙色线').fontSize(12).height(36)
            .onClick(() => { this.dividerColor = '#FF6B00' })
          Button('紫色线').fontSize(12).height(36)
            .onClick(() => { this.dividerColor = '#9C27B0' })
        }

        // 选择器
        UIPickerComponent() {
          ForEach(this.items, (item: string) => {
            Text(item)
          })
        }
        .selectionIndicator({
          type: this.indicatorType,
          backgroundColor: this.bgColor,
          dividerColor: this.dividerColor,
          strokeWidth: LengthMetrics.vp(this.strokeWidth)
        })
        .onChange((idx: number) => {
          try {
            this.eventLog = `onChange → 选中 ${this.items[idx]} (索引 ${idx})`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('.selectionIndicator(style: PickerIndicatorStyle)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('PickerIndicatorType: BACKGROUND(0) | DIVIDER(1)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('BACKGROUND 生效: backgroundColor, borderRadius')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('DIVIDER 生效: strokeWidth, dividerColor, startMargin, endMargin')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('元服务兼容: API 22+ 全部可用')
            .fontSize(12)
            .fontColor('#4CAF50')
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
