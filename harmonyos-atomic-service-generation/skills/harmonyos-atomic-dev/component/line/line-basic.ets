/**
 * line-basic — Line 直线绘制基础用法
 * 展示 startPoint, endPoint, stroke, strokeWidth, strokeLineCap, strokeDashArray 等
 * 元服务兼容性：Line 从 API 11+ 全部属性可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct LineBasic {
  @Local resultLog: string = '等待操作...'
  @Local lineStartX: number = 0
  @Local lineStartY: number = 0
  @Local lineEndX: number = 150
  @Local lineEndY: number = 150
  @Local lineColor: string = '#000000'
  @Local lineWidth: number = 3
  @Local lineCapStyle: LineCapStyle = LineCapStyle.Butt
  @Local dashArray: number[] = []

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Line 直线绘制组件')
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
            .maxLines(8)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 交互式直线 ----
        Text('交互式直线绘制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Line()
            .width(200)
            .height(200)
            .startPoint([this.lineStartX, this.lineStartY])
            .endPoint([this.lineEndX, this.lineEndY])
            .stroke(this.lineColor)
            .strokeWidth(this.lineWidth)
            .strokeLineCap(this.lineCapStyle)
            .strokeDashArray(this.dashArray)
            .antiAlias(true)
            .backgroundColor('#FFFFFF')
            .borderRadius(8)
        }
        .width('90%')
        .alignItems(HorizontalAlign.Center)
        .padding(12)
        .backgroundColor('#F0F0F0')
        .borderRadius(12)

        // 起点终点控制
        Text('起点/终点坐标')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('对角线')
            .fontSize(12)
            .onClick(() => {
              this.lineStartX = 0; this.lineStartY = 0
              this.lineEndX = 150; this.lineEndY = 150
              this.appendLog('对角线: (0,0)→(150,150)')
            })
          Button('水平线')
            .fontSize(12)
            .onClick(() => {
              this.lineStartX = 0; this.lineStartY = 75
              this.lineEndX = 150; this.lineEndY = 75
              this.appendLog('水平线: (0,75)→(150,75)')
            })
          Button('垂直线')
            .fontSize(12)
            .onClick(() => {
              this.lineStartX = 75; this.lineStartY = 0
              this.lineEndX = 75; this.lineEndY = 150
              this.appendLog('垂直线: (75,0)→(75,150)')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // 颜色和宽度
        Text('颜色与宽度')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('黑色')
            .fontSize(12)
            .onClick(() => { this.lineColor = '#000000' })
          Button('红色')
            .fontSize(12)
            .backgroundColor('#E84026')
            .onClick(() => { this.lineColor = '#E84026' })
          Button('蓝色')
            .fontSize(12)
            .backgroundColor('#007DFF')
            .onClick(() => { this.lineColor = '#007DFF' })
          Button('+宽')
            .fontSize(12)
            .onClick(() => {
              this.lineWidth = Math.min(20, this.lineWidth + 2)
              this.appendLog(`宽度: ${this.lineWidth}`)
            })
          Button('-宽')
            .fontSize(12)
            .onClick(() => {
              this.lineWidth = Math.max(1, this.lineWidth - 2)
              this.appendLog(`宽度: ${this.lineWidth}`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // 端点样式
        Text('端点样式 (strokeLineCap)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('Butt')
            .fontSize(12)
            .onClick(() => { this.lineCapStyle = LineCapStyle.Butt; this.appendLog('端点: Butt') })
          Button('Round')
            .fontSize(12)
            .onClick(() => { this.lineCapStyle = LineCapStyle.Round; this.appendLog('端点: Round') })
          Button('Square')
            .fontSize(12)
            .onClick(() => { this.lineCapStyle = LineCapStyle.Square; this.appendLog('端点: Square') })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // 虚线
        Text('虚线样式 (strokeDashArray)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('实线')
            .fontSize(12)
            .onClick(() => { this.dashArray = []; this.appendLog('实线') })
          Button('[10,5]')
            .fontSize(12)
            .onClick(() => { this.dashArray = [10, 5]; this.appendLog('虚线 [10,5]') })
          Button('[20,5,5,5]')
            .fontSize(12)
            .onClick(() => { this.dashArray = [20, 5, 5, 5]; this.appendLog('虚线 [20,5,5,5]') })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 预置示例 ----
        Text('预置示例')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        // 三种端点对比
        Row({ space: 12 }) {
          Column() {
            Line()
              .width(80).height(120)
              .startPoint([40, 20]).endPoint([40, 100])
              .stroke(Color.Black).strokeWidth(15)
              .strokeLineCap(LineCapStyle.Butt)
              .backgroundColor('#FFFFFF').borderRadius(4)
            Text('Butt').fontSize(11).margin({ top: 4 })
          }
          Column() {
            Line()
              .width(80).height(120)
              .startPoint([40, 20]).endPoint([40, 100])
              .stroke(Color.Black).strokeWidth(15)
              .strokeLineCap(LineCapStyle.Round)
              .backgroundColor('#FFFFFF').borderRadius(4)
            Text('Round').fontSize(11).margin({ top: 4 })
          }
          Column() {
            Line()
              .width(80).height(120)
              .startPoint([40, 20]).endPoint([40, 100])
              .stroke(Color.Black).strokeWidth(15)
              .strokeLineCap(LineCapStyle.Square)
              .backgroundColor('#FFFFFF').borderRadius(4)
            Text('Square').fontSize(11).margin({ top: 4 })
          }
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Line (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Line(options?: { width?, height? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .startPoint([x, y]) / .endPoint([x, y]) — 相对坐标(vp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .stroke(color) / .strokeWidth(n) / .strokeOpacity(0-1)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeLineCap(Butt | Round | Square)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeDashArray([len, gap, ...]) / .strokeDashOffset(n)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .antiAlias(bool) — 抗锯齿(默认 true)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: fill/fillOpacity 对 Line 无效(非闭合区域)')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
            .margin({ top: 4 })
          Text('注意: strokeLineJoin/strokeMiterLimit 对 Line 无效')
            .fontSize(12)
            .fontColor('#FF6B00')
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
