/**
 * symbolglyph-rendering — SymbolGlyph 渲染策略与动效
 * 展示 renderingStrategy (SINGLE/MULTIPLE_COLOR/MULTIPLE_OPACITY)
 *       + effectStrategy (NONE/SCALE/HIERARCHICAL)
 *       + symbolEffect (ScaleSymbolEffect/HierarchicalSymbolEffect 等)
 * 元服务兼容性：API 11+ 可用，元服务 API 12+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct SymbolGlyphRendering {
  @Local resultLog: string = '等待操作...'
  @Local isActive: boolean = true
  @Local triggerValue: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('SymbolGlyph 渲染策略与动效')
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

        // ---- 1. 渲染策略 ----
        Text('1. renderingStrategy 渲染策略')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 16 }) {
          Column() {
            Text('单色 SINGLE').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_folder_badge_plus'))
              .fontSize(64)
              .renderingStrategy(SymbolRenderingStrategy.SINGLE)
              .fontColor([Color.Black, Color.Green, Color.White])
          }
          Column() {
            Text('多色 MULTIPLE_COLOR').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_folder_badge_plus'))
              .fontSize(64)
              .renderingStrategy(SymbolRenderingStrategy.MULTIPLE_COLOR)
              .fontColor([Color.Black, Color.Green, Color.White])
          }
          Column() {
            Text('分层 MULTIPLE_OPACITY').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_folder_badge_plus'))
              .fontSize(64)
              .renderingStrategy(SymbolRenderingStrategy.MULTIPLE_OPACITY)
              .fontColor([Color.Black, Color.Green, Color.White])
          }
        }

        // ---- 2. effectStrategy 自动动效 ----
        Text('2. effectStrategy 自动动效')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            Text('NONE').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .effectStrategy(SymbolEffectStrategy.NONE)
          }
          Column() {
            Text('SCALE').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .effectStrategy(SymbolEffectStrategy.SCALE)
          }
          Column() {
            Text('HIERARCHICAL').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .effectStrategy(SymbolEffectStrategy.HIERARCHICAL)
          }
        }

        // ---- 3. symbolEffect 可控动效 ----
        Text('3. symbolEffect 可控动效 (isActive)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            Text('缩放 ScaleSymbolEffect').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .fontColor(['#317AF7'])
              .symbolEffect(new ScaleSymbolEffect(EffectScope.LAYER, EffectDirection.DOWN), this.isActive)
          }
          Column() {
            Text('层级 HierarchicalSymbolEffect').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .fontColor(['#EE8443'])
              .symbolEffect(new HierarchicalSymbolEffect(EffectFillStyle.ITERATIVE), this.isActive)
          }
          Column() {
            Text('弹跳 BounceSymbolEffect').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_wifi'))
              .fontSize(64)
              .fontColor(['#64BB5C'])
              .symbolEffect(new BounceSymbolEffect(EffectScope.WHOLE, EffectDirection.UP), this.isActive)
          }
        }

        Button(this.isActive ? '暂停动效' : '播放动效')
          .fontSize(13)
          .onClick(() => {
            this.isActive = !this.isActive
            this.appendLog(`isActive → ${this.isActive}`)
          })

        // ---- 4. 替换动效 (triggerValue) ----
        Text('4. 替换动效 ReplaceSymbolEffect (triggerValue)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            Text('图标替换').fontSize(11).fontColor('#666666')
            SymbolGlyph(this.triggerValue % 2 === 0 ? $r('sys.symbol.checkmark_circle') : $r('sys.symbol.repeat_1'))
              .fontSize(64)
              .symbolEffect(new ReplaceSymbolEffect(EffectScope.WHOLE), this.triggerValue)
          }
          Column() {
            Text('出现/消失').fontSize(11).fontColor('#666666')
            SymbolGlyph($r('sys.symbol.ohos_trash'))
              .fontSize(64)
              .symbolEffect(new AppearSymbolEffect(EffectScope.LAYER), this.triggerValue)
          }
        }

        Button('触发替换动效')
          .fontSize(13)
          .onClick(() => {
            this.triggerValue += 1
            this.appendLog(`triggerValue → ${this.triggerValue}`)
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('渲染策略 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .renderingStrategy(SINGLE | MULTIPLE_COLOR | MULTIPLE_OPACITY)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('自动动效 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .effectStrategy(NONE | SCALE | HIERARCHICAL)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('可控动效 (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .symbolEffect(new XxxEffect(...), isActive?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .symbolEffect(new ReplaceSymbolEffect(), triggerValue?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Effect 类型:')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  ScaleSymbolEffect(scope?, direction?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  HierarchicalSymbolEffect(fillStyle?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  BounceSymbolEffect(scope?, direction?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ReplaceSymbolEffect(scope?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  AppearSymbolEffect(scope?) / DisappearSymbolEffect(scope?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  PulseSymbolEffect()')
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
