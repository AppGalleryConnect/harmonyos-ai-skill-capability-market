/**
 * uipickercomponent-hybrid — 图文组合类型选择器
 * 使用 Row 子组件包含 Text + SymbolGlyph 实现图文组合选项
 * 元服务兼容: API 22+ 全部可用
 */
@ComponentV2
export struct UIPickerComponentHybrid {
  @Local selectedIndex: number = 0
  @Local resultText: string = '当前选中索引: 0'
  @Local eventLog: string = '等待操作...'

  private textList: string[] = ['日历1', '日历2', '日历3', '日历4', '日历5', '日历6', '日历7', '日历8']
  private symbolList: Resource[] = [
    $r('sys.symbol.calendar_01'),
    $r('sys.symbol.calendar_02'),
    $r('sys.symbol.calendar_03'),
    $r('sys.symbol.calendar_04'),
    $r('sys.symbol.calendar_05'),
    $r('sys.symbol.calendar_06'),
    $r('sys.symbol.calendar_07'),
    $r('sys.symbol.calendar_08')
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('图文组合类型选择器')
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

        // 纯文本选择器 (对照)
        Text('纯文本选择器 (对照)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent() {
          ForEach(this.textList, (item: string) => {
            Text(item)
              .textAlign(TextAlign.Center)
          })
        }
        .onChange((idx: number) => {
          try {
            this.eventLog = `文本选择器 onChange → ${this.textList[idx]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 图文组合选择器
        Text('图文组合选择器 (Row + SymbolGlyph + Text)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.symbolList, (item: Resource, index: number) => {
            Row({ space: 8 }) {
              SymbolGlyph(item)
                .height(20)
              Text(this.textList[index])
            }
          })
        }
        .onChange((idx: number) => {
          try {
            this.selectedIndex = idx
            this.resultText = `当前选中: ${this.textList[idx]} (索引 ${idx})`
            this.eventLog = `图文选择器 onChange → ${this.textList[idx]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('选中日历1').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 0
              this.eventLog = '手动选中 日历1'
            })
          Button('选中日历5').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 4
              this.eventLog = '手动选中 日历5'
            })
          Button('选中日历8').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 7
              this.eventLog = '手动选中 日历8'
            })
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Row 容器作为子组件, 包含 Text + SymbolGlyph')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Row 高度固定 40vp, 内部子组件高度可设置')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('图片建议高度 ≤ 40vp 避免裁剪')
            .fontSize(12)
            .fontColor('#666666')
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
