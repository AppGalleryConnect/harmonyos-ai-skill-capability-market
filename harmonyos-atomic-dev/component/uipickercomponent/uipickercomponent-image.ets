/**
 * uipickercomponent-image — Image 图片类型选择器
 * 展示子组件为 Image 类型的滚动选择器
 * 元服务兼容: API 22+ 全部可用
 */
@ComponentV2
export struct UIPickerComponentImage {
  @Local selectedIndex: number = 0
  @Local resultText: string = '当前选中索引: 0'
  @Local eventLog: string = '等待操作...'

  private imageList: Resource[] = [
    $r('sys.media.ohos_ic_normal_white_grid_audio'),
    $r('sys.media.ohos_ic_normal_white_grid_calendar'),
    $r('sys.media.ohos_ic_normal_white_grid_compress'),
    $r('sys.media.ohos_ic_normal_white_grid_doc'),
    $r('sys.media.ohos_ic_normal_white_grid_flac'),
    $r('sys.media.ohos_ic_normal_white_grid_folder'),
    $r('sys.media.ohos_ic_normal_white_grid_html'),
    $r('sys.media.ohos_ic_normal_white_grid_image')
  ]

  private imageNames: string[] = ['音频', '日历', '压缩', '文档', 'FLAC', '文件夹', 'HTML', '图片']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Image 图片类型选择器')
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

        // 图片选择器
        Text('图片选择器 (Image 子组件)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        UIPickerComponent({ selectedIndex: this.selectedIndex }) {
          ForEach(this.imageList, (item: Resource) => {
            Image(item)
          })
        }
        .onChange((idx: number) => {
          try {
            this.selectedIndex = idx
            this.resultText = `当前选中: ${this.imageNames[idx]} (索引 ${idx})`
            this.eventLog = `onChange → ${this.imageNames[idx]}`
          } catch (err) {
            this.eventLog = `错误: ${(err as BusinessError).message}`
          }
        })
        .width('80%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('选中音频').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 0
              this.eventLog = '手动选中 音频'
            })
          Button('选中文件夹').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 5
              this.eventLog = '手动选中 文件夹'
            })
          Button('选中图片').fontSize(12).height(36)
            .onClick(() => {
              this.selectedIndex = 7
              this.eventLog = '手动选中 图片'
            })
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('子组件支持 Image 类型')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Image 高度固定 40vp, 图片过大会被裁剪')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('建议使用适合 40vp 高度的图标资源')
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
