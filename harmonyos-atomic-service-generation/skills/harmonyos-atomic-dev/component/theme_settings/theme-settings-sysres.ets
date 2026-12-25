/**
 * theme-settings-sysres — 系统资源深浅色适配
 * 展示使用 $r('sys.color.ohos_id_color_...') 系统资源自动适配深浅色
 * 卡片背景用 foreground，文字统一用 text_primary 保证对比度
 */
@ComponentV2
export struct ThemeSettingsSysres {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('系统资源深浅色适配')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .width('100%')
            .padding(12)
            .maxLines(10)
        }
        .width('90%')
        .backgroundColor($r('sys.color.comp_background_gray'))
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. 系统资源文本颜色 ----
        Text('1. 系统资源文本颜色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('以下文本颜色在深浅色模式下自动切换')
          .fontSize(13)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Column({ space: 10 }) {
          Row() {
            Text('text_primary')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
              .layoutWeight(1)
            Text('主要文本 — 最高对比度')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
          }
          Row() {
            Text('text_secondary')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_secondary'))
              .layoutWeight(1)
            Text('次要文本 — 中等对比度')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
          }
          Row() {
            Text('text_tertiary')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_tertiary'))
              .layoutWeight(1)
            Text('辅助文本 — 较低对比度')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
          }
          Row() {
            Text('text_hint')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_hint'))
              .layoutWeight(1)
            Text('提示文本 — 最低对比度')
              .fontSize(13)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor(Color.White)
        .borderRadius(8)

        // ---- 2. 系统资源背景色 ----
        Text('2. 系统资源背景色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('背景色在深浅模式下自动切换')
          .fontSize(13)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Column({ space: 8 }) {
          Text('foreground 卡片背景')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .padding(14)
            .width('100%')
            .textAlign(TextAlign.Center)
            .backgroundColor($r('sys.color.ohos_id_color_foreground'))
            .fontColor($r('sys.color.ohos_id_color_text_primary'))

          Text('background 页面背景')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .padding(14)
            .width('100%')
            .textAlign(TextAlign.Center)
            .backgroundColor($r('sys.color.ohos_id_color_background'))
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
        }
        .width('90%')

        // ---- 3. 对比: 固定色 vs 系统资源 ----
        Text('3. 对比: 固定色 vs 系统资源')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('切换深浅色模式后，右侧系统资源文字始终可见')
          .fontSize(13)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Column({ space: 6 }) {
            Text('固定颜色')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor('#fff')
            Text('#000000')
              .fontSize(18)
              .fontColor('#fff')
            Text('深色模式下不可见')
              .fontSize(11)
              .fontColor($r('sys.color.ohos_id_color_warning'))
          }
          .layoutWeight(1)
          .padding(12)
          .backgroundColor($r('sys.color.ohos_id_color_foreground'))
          .borderRadius(8)
          .alignItems(HorizontalAlign.Center)

          Column({ space: 6 }) {
            Text('系统资源')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
            Text('text_primary')
              .fontSize(18)
              .fontColor($r('sys.color.ohos_id_color_text_primary'))
            Text('深浅色均可见')
              .fontSize(11)
              .fontColor($r('sys.color.ohos_id_color_emphasize'))
          }
          .layoutWeight(1)
          .padding(12)
          .backgroundColor($r('sys.color.comp_background_gray'))
          .borderRadius(8)
          .alignItems(HorizontalAlign.Center)
        }
        .width('90%')

        // ---- 4. 系统资源 Button ----
        Text('4. 系统资源按钮样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('sys.color.ohos_id_color_text_primary'))
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('强调按钮')
            .fontSize(13)
            .backgroundColor($r('sys.color.ohos_id_color_emphasize'))
            .fontColor(Color.White)

          Button('警告按钮')
            .fontSize(13)
            .backgroundColor($r('sys.color.ohos_id_color_warning'))
            .fontColor(Color.White)
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .width('100%')
            .margin({ bottom: 8 })
          Text('系统资源用法:')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_emphasize'))
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  $r(\'sys.color.ohos_id_color_text_primary\')')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('  $r(\'sys.color.ohos_id_color_text_secondary\')')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('  $r(\'sys.color.ohos_id_color_background\')')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('  $r(\'sys.color.ohos_id_color_foreground\')')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('  $r(\'sys.color.ohos_id_color_emphasize\')')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('要点:')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_emphasize'))
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  卡片背景用 foreground, 文字用 text_primary')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
          Text('  不在卡片内使用 text_secondary 等低对比度颜色')
            .fontSize(12)
            .fontColor($r('sys.color.ohos_id_color_text_primary'))
            .fontFamily('monospace')
            .width('100%')
        }
        .width('90%')
        .backgroundColor($r('sys.color.background_primary'))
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
