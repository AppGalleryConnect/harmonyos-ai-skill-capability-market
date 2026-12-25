/**
 * uipickercomponent-basic — UIPickerComponent 基础文本选择器
 * 展示构造方式、ForEach 数据源、selectedIndex 绑定、onChange 事件
 * 元服务兼容: API 22+ 全部可用
 */
@ComponentV2
export struct UIPickerComponentBasic {
  @Local selectedIndex: number = 2
  @Local resultText: string = '当前选中索引: 2'
  @Local eventLog: string = '等待操作...'

  private items: string[] = ['apple', 'banana', 'orange', 'grape', 'peach', 'mango', 'cherry', 'kiwi', 'melon', 'berry']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('UIPickerComponent 基础文本选择器')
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

        // 事件日志区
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

        // 文本选择器
        Text('文本选择器 (Text 子组件)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.items, (item: string) => {
            Text(item)
          })
        }
        .onChange((selectedIndex: number) => {
          try {
            this.selectedIndex = selectedIndex
            this.resultText = `当前选中: ${this.items[selectedIndex]} (索引 ${selectedIndex})`
            this.eventLog = `onChange → selectedIndex: ${selectedIndex}, value: ${this.items[selectedIndex]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 编程式切换选中项
        Text('编程式切换选中项')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('第0项')
            .fontSize(12)
            .height(36)
            .onClick(() => {
              this.selectedIndex = 0
              this.eventLog = `手动设置 selectedIndex = 0 (${this.items[0]})`
            })
          Button('第5项')
            .fontSize(12)
            .height(36)
            .onClick(() => {
              this.selectedIndex = 5
              this.eventLog = `手动设置 selectedIndex = 5 (${this.items[5]})`
            })
          Button('末项')
            .fontSize(12)
            .height(36)
            .onClick(() => {
              const lastIdx = this.items.length - 1
              this.selectedIndex = lastIdx
              this.eventLog = `手动设置 selectedIndex = ${lastIdx} (${this.items[lastIdx]})`
            })
        }

        // 重置按钮
        Button('重置为默认值')
          .width('90%')
          .height(40)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.selectedIndex = 2
            this.resultText = '当前选中索引: 2'
            this.eventLog = '已重置'
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('UIPickerComponent({ selectedIndex? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('子组件: Text | Image | Row | SymbolGlyph')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('.onChange((selectedIndex: number) => void)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('行高固定 40vp, 最多可见 7 项, 建议高度 200vp')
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
