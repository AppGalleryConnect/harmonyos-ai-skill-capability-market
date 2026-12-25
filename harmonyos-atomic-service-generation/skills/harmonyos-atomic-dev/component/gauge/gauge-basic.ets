/**
 * gauge-basic — Gauge 数据量规图基础用法
 * 展示 value/min/max, colors, startAngle/endAngle, strokeWidth, 子组件
 * 元服务兼容性：Gauge 从 API 8+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct GaugeBasic {
  @Local resultLog: string = '等待操作...'
  @Local gaugeValue: number = 50
  @Local gaugeMin: number = 0
  @Local gaugeMax: number = 100

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Gauge 数据量规图')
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

        // ---- 1. 基本量规图 ----
        Text('1. 基本量规图 (多色渐变)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Gauge({ value: this.gaugeValue, min: this.gaugeMin, max: this.gaugeMax }) {
            Column() {
              Text(`${this.gaugeValue}`)
                .fontWeight(FontWeight.Medium)
                .width('62%')
                .fontColor('#ff182431')
                .maxFontSize('60.0vp')
                .minFontSize('30.0vp')
                .textAlign(TextAlign.Center)
                .margin({ top: '35%' })
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .maxLines(1)
              Text('辅助文本')
                .maxFontSize('16.0fp')
                .minFontSize('10.0vp')
                .fontColor($r('sys.color.ohos_id_color_text_secondary'))
                .fontWeight(FontWeight.Regular)
                .width('67.4%')
                .height('9.5%')
                .textAlign(TextAlign.Center)
            }.width('100%').height('100%')
          }
          .startAngle(210)
          .endAngle(150)
          .colors([[new LinearGradient([{ color: '#deb6fb', offset: 0 }, { color: '#ac49f5', offset: 1 }]), 9],
            [new LinearGradient([{ color: '#bbb7fc', offset: 0 }, { color: '#564af7', offset: 1 }]), 8],
            [new LinearGradient([{ color: '#f5b5c2', offset: 0 }, { color: '#e64566', offset: 1 }]), 7],
            [new LinearGradient([{ color: '#f8c5a6', offset: 0 }, { color: '#ed6f21', offset: 1 }]), 6],
            [new LinearGradient([{ color: '#fceb99', offset: 0 }, { color: '#f7ce00', offset: 1 }]), 5],
            [new LinearGradient([{ color: '#dbefa5', offset: 0 }, { color: '#a5d61d', offset: 1 }]), 4],
            [new LinearGradient([{ color: '#c1e4be', offset: 0 }, { color: '#64bb5c', offset: 1 }]), 3],
            [new LinearGradient([{ color: '#c0ece5', offset: 0 }, { color: '#61cfbe', offset: 1 }]), 2],
            [new LinearGradient([{ color: '#b5e0f4', offset: 0 }, { color: '#46b1e3', offset: 1 }]), 1]])
          .strokeWidth(18)
          .trackShadow({ radius: 7, offsetX: 7, offsetY: 7 })
        }
        .width('80%')
        .aspectRatio(1)
        .alignItems(HorizontalAlign.Center)
        .justifyContent(FlexAlign.Center)

        // 数值控制按钮
        Row({ space: 12 }) {
          Button('-10')
            .fontSize(13)
            .onClick(() => {
              this.gaugeValue = Math.max(this.gaugeMin, this.gaugeValue - 10)
              this.appendLog(`值: ${this.gaugeValue}`)
            })
          Button('+10')
            .fontSize(13)
            .onClick(() => {
              this.gaugeValue = Math.min(this.gaugeMax, this.gaugeValue + 10)
              this.appendLog(`值: ${this.gaugeValue}`)
            })
        }
        .width('60%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 2. 单色量规图 ----
        Text('2. 单色量规图')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Gauge({ value: 75, min: 0, max: 100 }) {
            Column() {
              Text('75')
                .fontWeight(FontWeight.Medium)
                .width('62%')
                .fontColor('#ff182431')
                .maxFontSize('60.0vp')
                .minFontSize('30.0vp')
                .textAlign(TextAlign.Center)
                .margin({ top: '35%' })
            }.width('100%').height('100%')
          }
          .startAngle(210)
          .endAngle(150)
          .colors('#cca5d61d')
          .strokeWidth(18)
        }
        .width('60%')
        .aspectRatio(1)
        .alignItems(HorizontalAlign.Center)
        .justifyContent(FlexAlign.Center)

        // ---- 3. 渐变色量规图 ----
        Text('3. 渐变色量规图 (LinearGradient)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          Gauge({ value: 60, min: 0, max: 100 })
            .startAngle(225)
            .endAngle(135)
            .colors(new LinearGradient([{ color: '#e84026', offset: 0 },
              { color: '#f7ce00', offset: 0.6 },
              { color: '#64bb5c', offset: 1 }]))
            .strokeWidth(18)
            .trackShadow({ radius: 7, offsetX: 7, offsetY: 7 })
        }
        .width('60%')
        .aspectRatio(1)
        .alignItems(HorizontalAlign.Center)
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('Gauge (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Gauge({ value, min?, max? }) { 子组件? }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .value(n) / .startAngle(n) / .endAngle(n)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .colors(color | LinearGradient | Array)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .strokeWidth(length) / .trackShadow({ radius, offsetX, offsetY })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .indicator({ icon?, space? }) / .description(builder)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  子组件: 支持单个子组件 (if/else 可用, ForEach 不可用)')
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
