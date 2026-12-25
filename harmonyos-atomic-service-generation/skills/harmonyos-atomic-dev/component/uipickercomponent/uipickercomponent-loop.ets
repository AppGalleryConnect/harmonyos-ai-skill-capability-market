/**
 * uipickercomponent-loop — canLoop 循环滚动示例
 * 展示 UIPickerComponent 的 canLoop 属性，支持 toggle 切换循环/非循环
 * 元服务兼容: API 22+ canLoop 可用
 */
@ComponentV2
export struct UIPickerComponentLoop {
  @Local loopEnabled: boolean = true
  @Local selectedIndex: number = 0
  @Local resultText: string = '当前: 循环模式'
  @Local eventLog: string = '子组件数 10，已满 8 个 → 循环生效'

  private items: string[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
  private fewItems: string[] = ['A', 'B', 'C']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('canLoop 循环滚动')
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

        // canLoop 控制器
        Text('canLoop 开关')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.loopEnabled })
            .onChange((isOn: boolean) => {
              try {
                this.loopEnabled = isOn
                this.resultText = `当前: ${isOn ? '循环模式' : '非循环模式'}`
                this.eventLog = `canLoop = ${isOn}, 10 个子组件 ${isOn ? '可' : '不可'}循环`
              } catch (err) {
                this.eventLog = `错误: ${(err as BusinessError).message}`
              }
            })
          Text(this.loopEnabled ? '循环滚动' : '非循环滚动')
            .fontSize(14)
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 满 8 项选择器
        Text('满 8 项选择器 (循环生效)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.items, (item: string) => {
            Text(item)
          })
        }
        .canLoop(this.loopEnabled)
        .onChange((idx: number) => {
          try {
            this.selectedIndex = idx
            this.eventLog = `onChange → ${this.items[idx]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 不足 8 项选择器
        Text('不足 8 项选择器 (循环不生效)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent() {
          ForEach(this.fewItems, (item: string) => {
            Text(item)
          })
        }
        .canLoop(true)
        .width('80%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('选中 "5"').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 4 })
          Button('选中 "10"').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 9 })
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('.canLoop(isLoop: Optional<boolean>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('默认值: true, 子组件 < 8 时循环不生效')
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
