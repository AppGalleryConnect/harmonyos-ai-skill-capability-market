/**
 * text-shadow-effect — Text 文字阴影
 * 展示 textShadow 属性，单重/多重阴影效果
 * 元服务兼容性：textShadow 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextShadowEffect {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 文字阴影')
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

        // 1. 单色阴影
        Text('1. 单色阴影')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 12 }) {
          Text('红色偏移阴影')
            .fontSize(28)
            .fontColor('#333333')
            .textShadow({ radius: 5, color: '#FF0000', offsetX: 5, offsetY: 5 })

          Text('蓝色柔和阴影')
            .fontSize(28)
            .fontColor('#333333')
            .textShadow({ radius: 10, color: '#33007DFF', offsetX: 3, offsetY: 3 })

          Text('绿色发光效果')
            .fontSize(28)
            .fontColor('#333333')
            .textShadow({ radius: 15, color: '#6600B578', offsetX: 0, offsetY: 0 })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. 多重阴影
        Text('2. 多重阴影效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 12 }) {
          Text('三色渐变阴影')
            .fontSize(28)
            .fontColor('#333333')
            .textShadow([
              { radius: 10, color: Color.Red, offsetX: 10, offsetY: 0 },
              { radius: 10, color: Color.Black, offsetX: 20, offsetY: 0 },
              { radius: 10, color: Color.Brown, offsetX: 30, offsetY: 0 }
            ])

          Text('彩虹多层阴影')
            .fontSize(24)
            .fontColor('#FFFFFF')
            .textShadow([
              { radius: 8, color: '#FF0000', offsetX: 8, offsetY: 0 },
              { radius: 8, color: '#FF9800', offsetX: 16, offsetY: 0 },
              { radius: 8, color: '#FFFF00', offsetX: 24, offsetY: 0 },
              { radius: 8, color: '#00FF00', offsetX: 32, offsetY: 0 }
            ])
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. 阴影参数说明
        Text('3. 阴影参数对比')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('radius=2 (小模糊)')
            .fontSize(20)
            .fontColor('#333333')
            .textShadow({ radius: 2, color: '#99007DFF', offsetX: 2, offsetY: 2 })
          Text('radius=10 (中模糊)')
            .fontSize(20)
            .fontColor('#333333')
            .textShadow({ radius: 10, color: '#99007DFF', offsetX: 4, offsetY: 4 })
          Text('radius=20 (大模糊)')
            .fontSize(20)
            .fontColor('#333333')
            .textShadow({ radius: 20, color: '#99007DFF', offsetX: 6, offsetY: 6 })
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F8F8F8')
        .borderRadius(8)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('textShadow 属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  textShadow(ShadowOptions | Array<ShadowOptions>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  radius: number — 模糊半径')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  color: ResourceColor — 阴影颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetX: number — X轴偏移')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetY: number — Y轴偏移')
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
