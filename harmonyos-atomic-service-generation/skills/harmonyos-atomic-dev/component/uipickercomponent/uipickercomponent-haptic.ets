/**
 * uipickercomponent-haptic — enableHapticFeedback 触控反馈
 * 展示 UIPickerComponent 振动反馈的开关控制
 * 元服务兼容: API 22+ enableHapticFeedback 可用 (需声明 ohos.permission.VIBRATE)
 */
@ComponentV2
export struct UIPickerComponentHaptic {
  @Local hapticEnabled: boolean = true
  @Local selectedIndex: number = 0
  @Local resultText: string = '触控反馈: 开启'
  @Local eventLog: string = '滚动选择器感受振动反馈 (需系统硬件支持)'

  private items: string[] = []
  aboutToAppear(): void {
    for (let i = 1; i <= 12; i++) {
      this.items.push(i + '月')
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('enableHapticFeedback 触控反馈')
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

        // 触控反馈开关
        Text('触控反馈开关')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.hapticEnabled })
            .onChange((isOn: boolean) => {
              try {
                this.hapticEnabled = isOn
                this.resultText = `触控反馈: ${isOn ? '开启' : '关闭'}`
                this.eventLog = isOn ? '滚动时有振动反馈 (需系统支持)' : '振动反馈已关闭'
              } catch (err) {
                this.eventLog = `错误: ${(err as BusinessError).message}`
              }
            })
          Text(this.hapticEnabled ? '振动开启' : '振动关闭')
            .fontSize(14)
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 月份选择器
        Text('月份选择器')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.items, (item: string) => {
            Text(item)
              .fontSize(20)
              .textAlign(TextAlign.Center)
          })
        }
        .canLoop(true)
        .enableHapticFeedback(this.hapticEnabled)
        .selectionIndicator({ type: PickerIndicatorType.DIVIDER })
        .onChange((idx: number) => {
          try {
            this.selectedIndex = idx
            this.eventLog = `onChange → ${this.items[idx]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .onScrollStop((idx: number) => {
          try {
            this.selectedIndex = idx
            this.eventLog = `onScrollStop → ${this.items[idx]} (含振动反馈)`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('1月').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 0 })
          Button('6月').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 5 })
          Button('12月').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 11 })
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('.enableHapticFeedback(enable: Optional<boolean>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('默认值: true, 需配置 ohos.permission.VIBRATE')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('实际振动效果取决于系统硬件支持')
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
