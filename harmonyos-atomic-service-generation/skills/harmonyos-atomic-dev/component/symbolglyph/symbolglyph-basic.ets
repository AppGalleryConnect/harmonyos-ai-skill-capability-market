/**
 * symbolglyph-basic — SymbolGlyph 基础用法
 * 展示系统图标显示、fontSize、fontWeight、fontColor
 * 元服务兼容性：SymbolGlyph 从 API 11+ 可用，元服务 API 12+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct SymbolGlyphBasic {
  @Local resultLog: string = '等待操作...'
  @Local currentSize: number = 48
  @Local currentWeight: FontWeight = FontWeight.Normal

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('SymbolGlyph 基础用法')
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

        // ---- 1. 系统图标展示 ----
        Text('1. 系统图标 (sys.symbol)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 16 }) {
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(this.currentSize)
              .fontWeight(this.currentWeight)
            Text('WiFi').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_trash'))
              .fontSize(this.currentSize)
              .fontWeight(this.currentWeight)
            Text('Trash').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_folder_badge_plus'))
              .fontSize(this.currentSize)
              .fontWeight(this.currentWeight)
            Text('Folder+').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.checkmark_circle'))
              .fontSize(this.currentSize)
              .fontWeight(this.currentWeight)
            Text('Check').fontSize(11).fontColor('#666666')
          }
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 2. 字号控制 ----
        Text('2. fontSize 字号控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('24fp')
            .fontSize(12)
            .onClick(() => {
              this.currentSize = 24
              this.appendLog('fontSize → 24')
            })
          Button('48fp')
            .fontSize(12)
            .onClick(() => {
              this.currentSize = 48
              this.appendLog('fontSize → 48')
            })
          Button('72fp')
            .fontSize(12)
            .onClick(() => {
              this.currentSize = 72
              this.appendLog('fontSize → 72')
            })
          Button('96fp')
            .fontSize(12)
            .onClick(() => {
              this.currentSize = 96
              this.appendLog('fontSize → 96')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 3. fontWeight 粗细 ----
        Text('3. fontWeight 粗细对比')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_trash'))
              .fontSize(48)
              .fontWeight(FontWeight.Lighter)
            Text('Lighter').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_trash'))
              .fontSize(48)
              .fontWeight(FontWeight.Normal)
            Text('Normal').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_trash'))
              .fontSize(48)
              .fontWeight(FontWeight.Bold)
            Text('Bold').fontSize(11).fontColor('#666666')
          }
        }

        // ---- 4. fontColor 颜色 ----
        Text('4. fontColor 颜色设置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(48)
              .fontColor([Color.Black])
            Text('黑色').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(48)
              .fontColor(['#317AF7'])
            Text('蓝色').fontSize(11).fontColor('#666666')
          }
          Column() {
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(48)
              .fontColor(['#EE8443'])
            Text('橙色').fontSize(11).fontColor('#666666')
          }
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('SymbolGlyph (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  SymbolGlyph(value?: Resource)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fontColor(Array<ResourceColor>) — 颜色数组')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fontSize(number | string | Resource) — 图标大小 (fp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fontWeight(FontWeight | number | string)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  仅支持 sys.symbol 系统预置资源名')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  不支持子组件')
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
