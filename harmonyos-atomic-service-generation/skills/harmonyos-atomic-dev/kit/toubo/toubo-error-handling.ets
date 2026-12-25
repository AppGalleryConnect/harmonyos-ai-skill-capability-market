/**
 * toubo-error-handling — 投播错误处理
 * AVCastController.on('error') / on('castControlGenericError') / on('castControlIoError') 等
 * 元服务API: API 12+ 支持基础错误监听，API 13+ 支持细分错误监听
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboErrorHandling {
  @Local resultText: string = '请先创建会话'
  @Local errorLog: string[] = []
  @Local selectedErrorType: string = 'all'
  @Local hasController: boolean = false

  private castController: avSession.AVCastController | undefined = undefined
  private session: avSession.AVSession | undefined = undefined
  private errorCallbacks: Map<string, ((error: BusinessError) => void)> = new Map()

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('投播错误处理')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastController 错误事件监听 — 捕获投播过程中的各类错误')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 错误日志展示
        Column({ space: 8 }) {
          Text('错误日志')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          if (this.errorLog.length === 0) {
            Text('暂无错误记录')
              .fontSize(13)
              .fontColor('#999999')
              .width('100%')
          } else {
            ForEach(this.errorLog.slice().reverse(), (log: string, index: number) => {
              Row() {
                Text(`[${index}] `)
                  .fontSize(11)
                  .fontColor('#999999')
                Text(log)
                  .fontSize(11)
                  .fontColor('#E84026')
                  .layoutWeight(1)
              }
              .width('100%')
              .padding({ top: 4, bottom: 4 })
              .backgroundColor('#FFF5F5')
              .borderRadius(4)
            }, (log: string) => log)
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 初始化会话
        Button('创建会话')
          .width('90%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .enabled(!this.hasController)
          .onClick(() => this.createSession())

        // 错误类型选择
        if (this.hasController) {
          Text('错误监听类型')
            .fontSize(14)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 8 }) {
            Row({ space: 8 }) {
              Button('通用错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'error' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'error' })
              Button('控制错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'control' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'control' })
            }
            .width('90%')
            Row({ space: 8 }) {
              Button('IO错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'io' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'io' })
              Button('解析错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'parsing' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'parsing' })
            }
            .width('90%')
            Row({ space: 8 }) {
              Button('解码错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'decoding' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'decoding' })
              Button('渲染错误')
                .layoutWeight(1)
                .fontSize(11)
                .backgroundColor(this.selectedErrorType === 'renderer' ? '#007DFF' : '#CCCCCC')
                .borderRadius(8)
                .onClick(() => { this.selectedErrorType = 'renderer' })
            }
            .width('90%')
            Button('全部监听')
              .width('90%')
              .fontSize(12)
              .backgroundColor(this.selectedErrorType === 'all' ? '#6C63FF' : '#CCCCCC')
              .borderRadius(8)
              .onClick(() => { this.selectedErrorType = 'all' })
          }
          .width('90%')
        }

        // 清除按钮
        Row({ space: 12 }) {
          Button('清除日志')
            .layoutWeight(1)
            .fontSize(12)
            .backgroundColor('#999999')
            .borderRadius(8)
            .onClick(() => { this.errorLog = [] })
          Button('停止监听')
            .layoutWeight(1)
            .fontSize(12)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => this.stopErrorListening())
        }
        .width('90%')

        // 错误码说明
        Column({ space: 4 }) {
          Text('常见错误码')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Row() {
            Text('6600101')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
            Text(': Session service exception')
              .fontSize(11)
              .fontColor('#666666')
          }
          .width('90%')
          Row() {
            Text('6600105')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
            Text(': Invalid session command')
              .fontSize(11)
              .fontColor('#666666')
          }
          .width('90%')
          Row() {
            Text('6600109')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
            Text(': Remote connection not established')
              .fontSize(11)
              .fontColor('#666666')
          }
          .width('90%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F0F7FF')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // 提示信息
        Column({ space: 4 }) {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务 API 12+ 支持基础错误监听')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. API 13+ 支持细分错误类型监听')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 不同错误类型提供更详细的错误信息')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 建议注册所有错误类型，全面捕获异常')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('// 注册通用错误监听')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('controller.on(\'error\', (error: BusinessError) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  console.error(`Error: [${error.code}] ${error.message}`)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 注册控制错误监听 (API 13+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('controller.on(\'castControlGenericError\', (error: BusinessError) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 6611000: 未指定错误')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  // 6611002: 播放位置超出直播窗口')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  // 6611106: 参数无效（如URL非法）')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 取消错误监听')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('controller.off(\'error\', callback)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
        }
        .alignItems(HorizontalAlign.Start)
        .margin({ left: 16, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }

  private async createSession(): Promise<void> {
    try {
      this.resultText = '正在创建会话...'
      const context = getContext(this) as common.Context

      this.session = await avSession.createAVSession(context, 'error_handling_session', 'video')

      // 设置必需的 extras
      try {
        await this.session.setExtras({
          requireAbilityList: ['url-cast']
        })
      } catch (e) {
        const err = e as BusinessError
        this.resultText = `setExtras 失败 [${err.code}]: ${err.message}`
        return
      }

      // 设置元数据
      const metadata: avSession.AVMetadata = {
        assetId: 'error_001',
        title: '错误处理演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA
      }
      await this.session.setAVMetadata(metadata)

      // 激活会话
      await this.session.activate()

      // 获取投播控制器
      this.castController = await this.session.getAVCastController()
      this.hasController = true
      this.resultText = '会话已创建，可以注册错误监听'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private stopErrorListening(): void {
    if (!this.castController) return

    try {
      // 取消所有错误监听
      let errorCallback = this.errorCallbacks.get('error')
      if (errorCallback) {
        this.castController.off('error')
      }
      let controlCallback = this.errorCallbacks.get('control')
      if (controlCallback) {
        this.castController.off('castControlGenericError', controlCallback)
      }
      let ioCallback = this.errorCallbacks.get('io')
      if (ioCallback) {
        this.castController.off('castControlIoError', ioCallback)
      }
      let parsingCallback = this.errorCallbacks.get('parsing')
      if (parsingCallback) {
        this.castController.off('castControlParsingError', parsingCallback)
      }
      let decodingCallback = this.errorCallbacks.get('decoding')
      if (decodingCallback) {
        this.castController.off('castControlDecodingError', decodingCallback)
      }
      let rendererCallback = this.errorCallbacks.get('renderer')
      if (rendererCallback) {
        this.castController.off('castControlAudioRendererError', rendererCallback)
      }

      this.errorCallbacks.clear()
      this.resultText = '错误监听已停止'
    } catch (e) {
      const err = e as BusinessError
      this.resultText = `停止监听失败 [${err.code}]: ${err.message}`
    }
  }
}
