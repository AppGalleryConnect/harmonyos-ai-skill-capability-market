/**
 * text_timer-format — TextTimer 格式自定义
 * 展示 format 属性的不同配置: HH/mm/ss/SS 组合
 * 元服务兼容性：format 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TextTimerFormat {
  @Local resultLog: string = '等待操作...'
  @Local currentFormat: string = 'HH:mm:ss.SS'
  @Local formats: string[] = [
    'HH:mm:ss.SS',
    'mm:ss.SS',
    'HH:mm:ss',
    'mm:ss',
    'ss.SS',
    'ss'
  ]
  private textTimerController: TextTimerController = new TextTimerController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('TextTimer 格式自定义')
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

        // 当前格式计时器
        Column() {
          Text(`当前格式: ${this.currentFormat}`)
            .fontSize(13)
            .fontColor('#666666')
            .margin({ bottom: 8 })

          TextTimer({ isCountDown: true, count: 60000, controller: this.textTimerController })
            .format(this.currentFormat)
            .fontColor('#333333')
            .fontSize(40)
            .onTimer((utc: number, elapsedTime: number) => {
              this.appendLog(`[${this.currentFormat}] utc=${utc}, elapsed=${elapsedTime}`)
            })
        }
        .width('90%')
        .height(130)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1F000000', offsetX: 0, offsetY: 2 })

        // 控制按钮
        Row({ space: 12 }) {
          Button('开始')
            .fontSize(14)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.textTimerController.start()
                this.appendLog('计时器已开始')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
          Button('重置')
            .fontSize(14)
            .backgroundColor('#FF4444')
            .onClick(() => {
              try {
                this.textTimerController.reset()
                this.appendLog('已重置')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 格式选择列表
        Text('可选格式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          ForEach(this.formats, (fmt: string) => {
            Row() {
              Text(fmt)
                .fontSize(14)
                .fontFamily('monospace')
                .fontColor(this.currentFormat === fmt ? '#007DFF' : '#333333')
                .fontWeight(this.currentFormat === fmt ? FontWeight.Bold : FontWeight.Normal)
              Blank()
              if (this.currentFormat === fmt) {
                Text('当前')
                  .fontSize(12)
                  .fontColor('#007DFF')
              }
            }
            .width('100%')
            .padding({ left: 12, right: 12, top: 8, bottom: 8 })
            .borderRadius(8)
            .backgroundColor(this.currentFormat === fmt ? '#E8F0FE' : '#F5F5F5')
            .onClick(() => {
              this.textTimerController.reset()
              this.currentFormat = fmt
              this.appendLog(`格式切换: ${fmt}`)
            })
          }, (fmt: string) => fmt)
        }
        .width('90%')

        // 多格式同时预览
        Text('多格式对比 (同时运行)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          TextTimer({ controller: this.textTimerController })
            .format('HH:mm:ss.SS')
            .fontSize(20)
            .fontColor('#333333')
          TextTimer({ controller: this.textTimerController })
            .format('mm:ss.SS')
            .fontSize(20)
            .fontColor('#666666')
          TextTimer({ controller: this.textTimerController })
            .format('ss')
            .fontSize(20)
            .fontColor('#999999')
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
          Text('format 属性 (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  format(value: string) — 设置自定义格式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  默认值: "HH:mm:ss.SS"')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('格式关键字:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  HH — 小时, mm — 分钟, ss — 秒, SS — 百分秒')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  需至少包含 HH/mm/ss/SS 中一个关键字')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  更新频率 = format最小单位 (如mm:ss按分钟更新)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  使用yy/MM/dd等日期格式时使用默认值')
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
