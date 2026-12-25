/**
 * shape-mesh — Shape mesh 网格扭曲
 * 展示 Shape 传入 PixelMap 后使用 mesh 属性实现图像局部扭曲
 * 元服务兼容性：mesh 从 API 8+ 可用，元服务 API 11+
 * 注意：mesh 只对 Shape 传入 PixelMap 时生效
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ShapeMesh {
  @Local resultLog: string = '等待操作...'
  @Local meshArray: Array<number> = [0, 0, 50, 0, 100, 0, 0, 50, 50, 50, 100, 50, 0, 100, 50, 100, 100, 100]
  @Local meshMode: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Shape mesh 网格扭曲')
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

        // ---- 1. mesh 原理说明 ----
        Text('1. mesh 网格扭曲原理')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Text('mesh(value, column, row) 将图像分割为 (row+1)*(column+1) 的网格，')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('通过 value 数组重新定位网格顶点，实现局部扭曲。')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('注意：mesh 只对 Shape 传入 PixelMap 时生效。')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
        }
        .width('90%')
        .backgroundColor('#F0F0F0')
        .borderRadius(8)
        .padding(12)

        // ---- 2. 网格模式切换 ----
        Text('2. 网格扭曲模式 (2x2 网格)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        // 不带 PixelMap 的 Shape 展示网格坐标示意
        Shape() {
          // 绘制网格示意
          Path().width(300).height(300).commands(
            'M0 0 L300 0 L300 300 L0 300 Z M100 0 L100 300 M200 0 L200 300 M0 100 L300 100 M0 200 L300 200'
          )
        }
        .width(250)
        .height(250)
        .viewPort({ x: 0, y: 0, width: 300, height: 300 })
        .stroke('#CCCCCC')
        .strokeWidth(1)
        .fill(Color.Transparent)

        // 网格顶点坐标显示
        Text('当前 mesh 数组 (2x2=9个顶点 x 2坐标):')
          .fontSize(12)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Text(`  [${this.meshArray.join(', ')}]`)
          .fontSize(11)
          .fontColor('#317AF7')
          .fontFamily('monospace')
          .width('90%')

        Row({ space: 8 }) {
          Button('正常网格')
            .fontSize(12)
            .onClick(() => {
              this.meshArray = [0, 0, 50, 0, 100, 0, 0, 50, 50, 50, 100, 50, 0, 100, 50, 100, 100, 100]
              this.meshMode = 0
              this.appendLog('mesh → 正常网格')
            })
          Button('扭曲1')
            .fontSize(12)
            .onClick(() => {
              this.meshArray = [0, 0, 50, 10, 100, 0, 0, 50, 50, 40, 100, 50, 0, 100, 50, 90, 100, 100]
              this.meshMode = 1
              this.appendLog('mesh → 扭曲1')
            })
          Button('扭曲2')
            .fontSize(12)
            .onClick(() => {
              this.meshArray = [10, 10, 40, 10, 100, 10, 10, 50, 60, 50, 100, 50, 0, 100, 50, 100, 100, 100]
              this.meshMode = 2
              this.appendLog('mesh → 扭曲2')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('mesh (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .mesh(value: Array, column: number, row: number)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  value: 长度 (row+1)*(column+1)*2 的坐标数组')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  column/row: 网格的列数/行数')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('限制:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  mesh 只对 Shape(PixelMap) 时生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  建议使用 drawing.drawPixelMapMesh 替代')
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
