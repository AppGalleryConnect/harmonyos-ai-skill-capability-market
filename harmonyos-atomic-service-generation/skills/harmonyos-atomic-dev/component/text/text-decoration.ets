/**
 * text-decoration — Text 装饰线
 * 展示 decoration 属性 (underline, overline, line-through) 及颜色、样式
 * 元服务兼容性：decoration 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextDecoration {
  @Local resultLog: string = '等待操作...'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Text 装饰线样式')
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

        // 1. 装饰线类型
        Text('1. 装饰线类型')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 12 }) {
          Text('下划线 (Underline)')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.Underline, color: '#007DFF' })

          Text('上划线 (Overline)')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.Overline, color: '#FF9800' })

          Text('删除线 (LineThrough)')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.LineThrough, color: '#FF4444' })

          Text('无装饰线 (None)')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.None })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 2. 装饰线颜色
        Text('2. 装饰线颜色 (下划线)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 10 }) {
          Text('蓝色下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.Underline, color: Color.Blue })
          Text('红色下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.Underline, color: '#FF4444' })
          Text('绿色下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({ type: TextDecorationType.Underline, color: '#00B578' })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 3. 装饰线样式
        Text('3. 装饰线样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 10 }) {
          Text('实线下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({
              type: TextDecorationType.Underline,
              color: '#007DFF',
              style: TextDecorationStyle.SOLID
            })
          Text('双线下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({
              type: TextDecorationType.Underline,
              color: '#007DFF',
              style: TextDecorationStyle.DOUBLE
            })
          Text('点线下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({
              type: TextDecorationType.Underline,
              color: '#007DFF',
              style: TextDecorationStyle.DOTTED
            })
          Text('虚线下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({
              type: TextDecorationType.Underline,
              color: '#007DFF',
              style: TextDecorationStyle.DASHED
            })
          Text('波浪线下划线')
            .fontSize(18)
            .fontColor('#333333')
            .decoration({
              type: TextDecorationType.Underline,
              color: '#007DFF',
              style: TextDecorationStyle.WAVY
            })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 4. 实际应用场景
        Text('4. 应用场景')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 10 }) {
          Row({ space: 8 }) {
            Text('原价: ¥99')
              .fontSize(16)
              .fontColor('#999999')
              .decoration({ type: TextDecorationType.LineThrough, color: '#999999' })
            Text('特价: ¥59')
              .fontSize(16)
              .fontColor('#FF4444')
              .fontWeight(FontWeight.Bold)
          }

          Text('点击查看详情')
            .fontSize(16)
            .fontColor('#007DFF')
            .decoration({ type: TextDecorationType.Underline, color: '#007DFF' })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('decoration 属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  decoration({ type, color, style })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  type: None / Underline / Overline / LineThrough')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  color: ResourceColor — 装饰线颜色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  style: SOLID / DOUBLE / DOTTED / DASHED / WAVY')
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
