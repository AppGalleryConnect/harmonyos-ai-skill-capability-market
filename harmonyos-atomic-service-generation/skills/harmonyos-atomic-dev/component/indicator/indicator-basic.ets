/**
 * indicator-basic — IndicatorComponent 基础用法
 * 展示圆点导航 (DotIndicator) 和数字导航 (DigitIndicator)，独立使用和与 Swiper 绑定
 * 元服务兼容性：从 API 15+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct IndicatorBasic {
  @Local resultLog: string = '等待操作...'
  @Local currentIndex: number = 0

  private indicatorController: IndicatorComponentController = new IndicatorComponentController()
  private swiperController: SwiperController = new SwiperController()
  private pages: number[] = [1, 2, 3, 4, 5]

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Indicator 导航点组件')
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

        // ---- 1. 圆点导航 + Swiper 绑定 ----
        Text('1. 圆点导航 (DotIndicator) + Swiper')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Swiper(this.swiperController) {
            ForEach(this.pages, (item: number) => {
              Text(`页面 ${item}`)
                .width('100%')
                .height(120)
                .backgroundColor('#E3F2FD')
                .textAlign(TextAlign.Center)
                .fontSize(24)
                .borderRadius(8)
            }, (item: number) => item.toString())
          }
          .cachedCount(2)
          .index(0)
          .autoPlay(false)
          .indicator(this.indicatorController)
          .loop(true)
          .duration(500)
          .onChange((index: number) => {
            this.currentIndex = index
            this.appendLog(`Swiper onChange: index=${index}`)
          })

          // 圆点导航
          IndicatorComponent(this.indicatorController)
            .style(
              new DotIndicator()
                .itemWidth(8)
                .itemHeight(8)
                .selectedItemWidth(16)
                .selectedItemHeight(8)
                .color('#CCCCCC')
                .selectedColor('#007DFF')
            )
            .count(5)
            .loop(true)
            .onChange((index: number) => {
              this.appendLog(`DotIndicator onChange: index=${index}`)
            })
        }
        .width('90%')
        .backgroundColor(Color.White)
        .borderRadius(12)
        .padding(12)

        // 控制按钮
        Row({ space: 12 }) {
          Button('上一个')
            .fontSize(13)
            .onClick(() => {
              try {
                this.indicatorController.showPrevious()
                this.appendLog('操作: showPrevious')
              } catch (error) {
                this.appendLog(`错误: ${(error as BusinessError).message}`)
              }
            })
          Button('下一个')
            .fontSize(13)
            .onClick(() => {
              try {
                this.indicatorController.showNext()
                this.appendLog('操作: showNext')
              } catch (error) {
                this.appendLog(`错误: ${(error as BusinessError).message}`)
              }
            })
          Button('跳转第3页')
            .fontSize(13)
            .onClick(() => {
              try {
                this.indicatorController.changeIndex(2, true)
                this.appendLog('操作: changeIndex(2)')
              } catch (error) {
                this.appendLog(`错误: ${(error as BusinessError).message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 2. 数字导航 ----
        Text('2. 数字导航 (DigitIndicator) + Swiper')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          IndicatorComponent(this.indicatorController)
            .style(
              Indicator.digit()
                .fontColor(Color.Gray)
                .selectedFontColor('#007DFF')
                .digitFont({ size: 16, weight: FontWeight.Bold })
                .selectedDigitFont({ size: 20, weight: FontWeight.Bold })
            )
            .count(5)
            .loop(true)
            .onChange((index: number) => {
              this.appendLog(`DigitIndicator onChange: index=${index}`)
            })
        }
        .width('90%')
        .backgroundColor(Color.White)
        .borderRadius(12)
        .padding(12)
        .alignItems(HorizontalAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('IndicatorComponent (元服务 API 15+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  IndicatorComponent(controller?: IndicatorComponentController)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .style(DotIndicator | DigitIndicator)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .count(n) / .initialIndex(n) / .loop(bool) / .vertical(bool)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .onChange(callback: (index) => void)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Controller: .showNext() / .showPrevious() / .changeIndex(n)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('绑定 Swiper: Swiper.indicator(controller) 配对使用')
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
