/**
 * uipickercomponent-events — onChange / onScrollStop 事件回调
 * 展示两个事件的触发时机和回调参数区别
 * 元服务兼容: API 22+ onChange / onScrollStop 可用
 */
@ComponentV2
export struct UIPickerComponentEvents {
  @Local selectedIndex: number = 0
  @Local onChangeLog: string = '未触发'
  @Local onScrollStopLog: string = '未触发'
  @Local changeCount: number = 0
  @Local scrollStopCount: number = 0

  private items: string[] = ['待办', '进行中', '已完成', '已验收', '已归档']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('onChange / onScrollStop 事件')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 事件日志区
        Column() {
          Text('onChange 日志')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })
          Text(this.onChangeLog)
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text(`触发次数: ${this.changeCount}`)
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .margin({ top: 4 })
        }
        .width('90%')
        .backgroundColor('#E8F5E9')
        .borderRadius(8)
        .padding(12)

        Column() {
          Text('onScrollStop 日志')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })
          Text(this.onScrollStopLog)
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text(`触发次数: ${this.scrollStopCount}`)
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .margin({ top: 4 })
        }
        .width('90%')
        .backgroundColor('#E3F2FD')
        .borderRadius(8)
        .padding(12)

        // 状态选择器
        Text('状态选择器')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.items, (item: string) => {
            Text(item)
              .textAlign(TextAlign.Center)
          })
        }
        .onChange((idx: number) => {
          try {
            this.selectedIndex = idx
            this.changeCount++
            this.onChangeLog = `onChange(${idx}) → ${this.items[idx]} | 第${this.changeCount}次`
          } catch (err) {
            this.onChangeLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .onScrollStop((idx: number) => {
          try {
            this.selectedIndex = idx
            this.scrollStopCount++
            this.onScrollStopLog = `onScrollStop(${idx}) → ${this.items[idx]} | 第${this.scrollStopCount}次`
          } catch (err) {
            this.onScrollStopLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('待办').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 0 })
          Button('进行中').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 1 })
          Button('已归档').fontSize(12).height(36)
            .onClick(() => { this.selectedIndex = 4 })
        }

        Button('重置计数')
          .width('90%')
          .height(40)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.changeCount = 0
            this.scrollStopCount = 0
            this.onChangeLog = '未触发'
            this.onScrollStopLog = '未触发'
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('.onChange((selectedIndex: number) => void)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('选中项变化时触发, 选项过半进入选中区即触发')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('.onScrollStop((selectedIndex: number) => void)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('滑动动画完全结束时触发, 新滑动打断旧滑动不触发')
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
