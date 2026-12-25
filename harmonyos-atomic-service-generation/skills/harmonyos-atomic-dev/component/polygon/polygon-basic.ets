/**
 * polygon-basic — Polygon 多边形绘制基础用法
 * 展示 points 顶点坐标, fill, stroke, strokeWidth 等属性
 * 元服务兼容性：从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct PolygonBasic {
  @Local resultLog: string = '展示不同多边形绘制'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Polygon 多边形绘制')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // ---- 1. 三角形 ----
        Text('1. 三角形')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Polygon()
            .width(100).height(100)
            .points([[50, 0], [0, 100], [100, 100]])
            .fill('#4CAF50')
            .stroke('#2E7D32')
            .strokeWidth(2)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)

          Polygon()
            .width(100).height(100)
            .points([[50, 0], [0, 100], [100, 100]])
            .fill(Color.Transparent)
            .stroke('#E84026')
            .strokeWidth(3)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)

          Polygon()
            .width(100).height(100)
            .points([[50, 10], [10, 90], [90, 90]])
            .fill('#FFEB3B')
            .stroke('#F57F17')
            .strokeWidth(4)
            .strokeLineJoin(LineJoinStyle.Round)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 四边形/菱形 ----
        Text('2. 四边形 / 菱形 / 矩形')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Polygon()
            .width(100).height(100)
            .points([[50, 0], [100, 50], [50, 100], [0, 50]])
            .fill('#2196F3')
            .stroke('#1565C0')
            .strokeWidth(2)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)

          Polygon()
            .width(100).height(100)
            .points([[10, 10], [90, 10], [90, 90], [10, 90]])
            .fill('#FF9800')
            .stroke('#E65100')
            .strokeWidth(3)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)

          Polygon()
            .width(100).height(100)
            .points([[20, 0], [80, 20], [80, 80], [20, 80]])
            .fill('#9C27B0')
            .fillOpacity(0.6)
            .stroke('#6A1B9A')
            .strokeWidth(2)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 五边形/六边形 ----
        Text('3. 五边形 / 六边形')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Column() {
            Polygon()
              .width(120).height(120)
              .points([[60, 5], [110, 40], [95, 95], [25, 95], [10, 40]])
              .fill('#E91E63')
              .stroke('#880E4F')
              .strokeWidth(2)
              .backgroundColor('#F5F5F5')
              .borderRadius(4)
            Text('五边形').fontSize(12).margin({ top: 4 })
          }
          Column() {
            Polygon()
              .width(120).height(120)
              .points([[60, 5], [110, 30], [110, 80], [60, 110], [10, 80], [10, 30]])
              .fill('#00BCD4')
              .stroke('#006064')
              .strokeWidth(2)
              .backgroundColor('#F5F5F5')
              .borderRadius(4)
            Text('六边形').fontSize(12).margin({ top: 4 })
          }
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 虚线边框 ----
        Text('4. 虚线边框多边形')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 16 }) {
          Polygon()
            .width(120).height(120)
            .points([[60, 5], [110, 30], [110, 80], [60, 110], [10, 80], [10, 30]])
            .fill(Color.Transparent)
            .stroke('#333333')
            .strokeWidth(3)
            .strokeDashArray([10, 5])
            .backgroundColor('#F5F5F5')
            .borderRadius(4)

          Polygon()
            .width(120).height(120)
            .points([[60, 5], [110, 30], [110, 80], [60, 110], [10, 80], [10, 30]])
            .fill('#E8F5E9')
            .stroke('#4CAF50')
            .strokeWidth(3)
            .strokeLineJoin(LineJoinStyle.Round)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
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
          Text('Polygon (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Polygon(options?: { width?, height? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .points(Array<[x, y]>) — 顶点坐标数组(vp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fill(color) / .fillOpacity(0-1)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .stroke(color) / .strokeWidth(n) / .strokeOpacity(0-1)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeLineJoin(Miter|Round|Bevel) / .strokeLineCap(...)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeDashArray([...]) / .antiAlias(bool)')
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
