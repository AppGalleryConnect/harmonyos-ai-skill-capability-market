/**
 * shape-basic — Shape 基础绘制
 * 展示 Shape 作为父容器包含 Rect/Circle/Ellipse/Path 子组件的基础用法
 * 元服务兼容性：Shape 从 API 7+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ShapeBasic {
  @Local resultLog: string = '等待操作...'
  @Local fillColor: string = '#317AF7'
  @Local strokeColor: string = '#000000'
  @Local strokeWidth: number = 4

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Shape 基础绘制')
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

        // ---- 1. 多子组件绘制 ----
        Text('1. 矩形 + 椭圆 + 路径 (多子组件)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Shape() {
          Rect().width(300).height(50)
          Ellipse().width(300).height(50).offset({ x: 0, y: 60 })
          Path().width(300).height(10).commands('M0 0 L900 0').offset({ x: 0, y: 120 })
        }
        .width(350)
        .height(140)
        .viewPort({ x: -2, y: -2, width: 304, height: 130 })
        .fill(this.fillColor)
        .stroke(this.strokeColor)
        .strokeWidth(this.strokeWidth)

        // ---- 2. 单独矩形绘制 ----
        Text('2. 带边框的矩形')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Shape() {
          Rect().width(300).height(50)
        }
        .width(350)
        .height(80)
        .viewPort({ x: -5, y: -5, width: 320, height: 70 })
        .fill(this.fillColor)
        .stroke(this.strokeColor)
        .strokeWidth(10)

        // ---- 3. 封闭路径 ----
        Text('3. 封闭路径 (三角形)')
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
        .fill(this.fillColor)
        .stroke('#EE8443')
        .strokeWidth(3)

        // 参数控制区
        Text('参数控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Text('填充色:')
            .fontSize(13)
          Button('蓝色')
            .fontSize(12)
            .onClick(() => {
              this.fillColor = '#317AF7'
              this.appendLog('填充色 → #317AF7')
            })
          Button('橙色')
            .fontSize(12)
            .onClick(() => {
              this.fillColor = '#EE8443'
              this.appendLog('填充色 → #EE8443')
            })
          Button('绿色')
            .fontSize(12)
            .onClick(() => {
              this.fillColor = '#64BB5C'
              this.appendLog('填充色 → #64BB5C')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 8 }) {
          Text('边框宽:')
            .fontSize(13)
          Button('2')
            .fontSize(12)
            .onClick(() => {
              this.strokeWidth = 2
              this.appendLog(`边框宽 → 2`)
            })
          Button('4')
            .fontSize(12)
            .onClick(() => {
              this.strokeWidth = 4
              this.appendLog(`边框宽 → 4`)
            })
          Button('8')
            .fontSize(12)
            .onClick(() => {
              this.strokeWidth = 8
              this.appendLog(`边框宽 → 8`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Shape (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Shape(value?: PixelMap) { 子组件... }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .viewPort({ x?, y?, width?, height? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fill(ResourceColor) / .stroke(ResourceColor)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeWidth(Length)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('子组件:')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  Rect, Circle, Ellipse, Path, Polyline, Polygon')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  Image, Text, Column, Row, Shape')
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
