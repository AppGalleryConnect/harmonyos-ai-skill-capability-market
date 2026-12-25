/**
 * shape-style — Shape 描边样式
 * 展示 strokeDashArray, strokeDashOffset, strokeLineCap, strokeLineJoin,
 *         strokeMiterLimit, strokeOpacity, fillOpacity, antiAlias
 * 元服务兼容性：所有属性从 API 7+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ShapeStyle {
  @Local resultLog: string = '等待操作...'
  @Local dashEnabled: boolean = false
  @Local lineCap: LineCapStyle = LineCapStyle.Butt
  @Local lineJoin: LineJoinStyle = LineJoinStyle.Miter
  @Local antiAliasEnabled: boolean = true

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Shape 描边样式')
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

        // ---- 1. 虚线对比 ----
        Text('1. 虚线 vs 实线')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          Column() {
            Text('实线').fontSize(12)
            Shape() {
              Path().width(300).height(10).commands('M0 0 L900 0')
            }
            .width(160)
            .height(20)
            .viewPort({ x: 0, y: -5, width: 300, height: 20 })
            .stroke('#EE8443')
            .strokeWidth(10)
          }
          Column() {
            Text('虚线').fontSize(12)
            Shape() {
              Path().width(300).height(10).commands('M0 0 L900 0')
            }
            .width(160)
            .height(20)
            .viewPort({ x: 0, y: -5, width: 300, height: 20 })
            .stroke('#EE8443')
            .strokeWidth(10)
            .strokeDashArray([20])
          }
        }

        // ---- 2. strokeLineCap 端点样式 ----
        Text('2. strokeLineCap 端点样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Shape() {
          Path().width(300).height(10).commands('M0 0 L900 0')
        }
        .width(350)
        .height(20)
        .viewPort({ x: 0, y: -5, width: 300, height: 20 })
        .stroke('#EE8443')
        .strokeWidth(10)
        .strokeDashArray([20])
        .strokeLineCap(this.lineCap)

        Row({ space: 8 }) {
          Button('Butt (默认)')
            .fontSize(12)
            .onClick(() => {
              this.lineCap = LineCapStyle.Butt
              this.appendLog('lineCap → Butt')
            })
          Button('Round')
            .fontSize(12)
            .onClick(() => {
              this.lineCap = LineCapStyle.Round
              this.appendLog('lineCap → Round')
            })
          Button('Square')
            .fontSize(12)
            .onClick(() => {
              this.lineCap = LineCapStyle.Square
              this.appendLog('lineCap → Square')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 3. strokeLineJoin 拐角样式 ----
        Text('3. strokeLineJoin 拐角样式 + strokeMiterLimit')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Shape() {
          Path().width(200).height(60).commands('M0 0 L400 0 L400 150 Z')
        }
        .width(300)
        .height(200)
        .viewPort({ x: -20, y: -5, width: 310, height: 90 })
        .fill(0x317AF7)
        .stroke('#EE8443')
        .strokeWidth(10)
        .strokeLineJoin(this.lineJoin)
        .strokeMiterLimit(5)

        Row({ space: 8 }) {
          Button('Miter (尖角)')
            .fontSize(12)
            .onClick(() => {
              this.lineJoin = LineJoinStyle.Miter
              this.appendLog('lineJoin → Miter')
            })
          Button('Round (圆角)')
            .fontSize(12)
            .onClick(() => {
              this.lineJoin = LineJoinStyle.Round
              this.appendLog('lineJoin → Round')
            })
          Button('Bevel (斜角)')
            .fontSize(12)
            .onClick(() => {
              this.lineJoin = LineJoinStyle.Bevel
              this.appendLog('lineJoin → Bevel')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 4. 透明度 ----
        Text('4. 透明度 (fillOpacity + strokeOpacity)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 10 }) {
          Column() {
            Text('fillOpacity 0.3').fontSize(12)
            Shape() {
              Rect().width(300).height(50)
            }
            .width(150)
            .height(60)
            .viewPort({ x: -2, y: -2, width: 304, height: 54 })
            .fill('#317AF7')
            .fillOpacity(0.3)
            .stroke(Color.Black)
            .strokeWidth(4)
          }
          Column() {
            Text('strokeOpacity 0.3').fontSize(12)
            Shape() {
              Rect().width(300).height(50)
            }
            .width(150)
            .height(60)
            .viewPort({ x: -2, y: -2, width: 304, height: 54 })
            .fill('#317AF7')
            .stroke(Color.Black)
            .strokeWidth(4)
            .strokeOpacity(0.3)
          }
        }

        // ---- 5. 抗锯齿 ----
        Text('5. 抗锯齿 (antiAlias)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 10 }) {
          Column() {
            Text('antiAlias: true').fontSize(12)
            Shape() {
              Circle().width(100).height(100)
            }
            .width(100)
            .height(100)
            .viewPort({ x: 0, y: 0, width: 100, height: 100 })
            .fill(Color.Transparent)
            .stroke(Color.Black)
            .strokeWidth(2)
            .antiAlias(true)
          }
          Column() {
            Text('antiAlias: false').fontSize(12)
            Shape() {
              Circle().width(100).height(100)
            }
            .width(100)
            .height(100)
            .viewPort({ x: 0, y: 0, width: 100, height: 100 })
            .fill(Color.Transparent)
            .stroke(Color.Black)
            .strokeWidth(2)
            .antiAlias(false)
          }
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('描边属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .strokeDashArray(Array) — 虚线模式 [段长, 间隙]')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeDashOffset(Length) — 虚线偏移量')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeLineCap(LineCapStyle) — Butt|Round|Square')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeLineJoin(LineJoinStyle) — Miter|Round|Bevel')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeMiterLimit(Length) — 斜接比极限 (默认4)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeOpacity(number) — [0.0, 1.0]')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fillOpacity(number) — [0.0, 1.0]')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .antiAlias(boolean) — 抗锯齿 (默认 true)')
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
