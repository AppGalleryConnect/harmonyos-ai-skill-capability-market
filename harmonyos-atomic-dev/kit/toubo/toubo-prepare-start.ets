/**
 * toubo-prepare-start — 投播资源准备与播放
 * AVCastController.prepare() / start() 准备并播放媒体资源
 * 元服务API: API 12+ 支持 prepare() 和 start() Promise 接口
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboPrepareStart {
  @Local resultText: string = '请先创建会话'
  @Local prepareStatus: string = '未准备'
  @Local playStatus: string = '未播放'
  @Local assetId: string = 'demo_001'
  @Local mediaUri: string = 'https://example.com/video.mp4'
  @Local startPosition: number = 0
  @Local duration: number = 300000
  @Local hasController: boolean = false

  private castController: avSession.AVCastController | undefined = undefined
  private session: avSession.AVSession | undefined = undefined

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('投播资源准备与播放')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastController.prepare() / start() — 准备并启动媒体播放')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('操作状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.hasController ? '#00B578' : '#E84026')
            .width('100%')
          Row() {
            Text('准备: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.prepareStatus)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.prepareStatus === '已准备' ? '#00B578' : '#333333')
          }
          .width('100%')
          Row() {
            Text('播放: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.playStatus)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.playStatus === '已启动' ? '#00B578' : '#333333')
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 参数配置
        Text('播放参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 12 }) {
          Row() {
            Text('资源ID: ')
              .fontSize(12)
              .width('80')
            TextInput({ text: this.assetId })
              .layoutWeight(1)
              .fontSize(12)
              .onChange((value: string) => { this.assetId = value })
          }
          .width('90%')
          .alignItems(VerticalAlign.Center)

          Row() {
            Text('资源URI: ')
              .fontSize(12)
              .width('80')
            TextInput({ text: this.mediaUri })
              .layoutWeight(1)
              .fontSize(12)
              .onChange((value: string) => { this.mediaUri = value })
          }
          .width('90%')
          .alignItems(VerticalAlign.Center)

          Row() {
            Text('起始位置(ms): ')
              .fontSize(12)
              .width('100')
            TextInput({ text: this.startPosition.toString() })
              .layoutWeight(1)
              .type(InputType.Number)
              .fontSize(12)
              .onChange((value: string) => {
                const num = parseInt(value) || 0
                this.startPosition = Math.max(0, num)
              })
          }
          .width('90%')
          .alignItems(VerticalAlign.Center)

          Row() {
            Text('播放时长(ms): ')
              .fontSize(12)
              .width('100')
            TextInput({ text: this.duration.toString() })
              .layoutWeight(1)
              .type(InputType.Number)
              .fontSize(12)
              .onChange((value: string) => {
                const num = parseInt(value) || 0
                this.duration = Math.max(0, num)
              })
          }
          .width('90%')
          .alignItems(VerticalAlign.Center)
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FAFAFA')
        .borderRadius(8)

        // 初始化会话
        Button('创建会话')
          .width('90%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .enabled(!this.hasController)
          .onClick(() => this.createSession())

        // 操作按钮
        if (this.hasController) {
          Row({ space: 12 }) {
            Button('准备播放')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#6C63FF')
              .borderRadius(8)
              .onClick(() => this.prepareItem())
            Button('开始播放')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#00B578')
              .borderRadius(8)
              .onClick(() => this.startItem())
          }
          .width('90%')
        }

        // AVQueueItem 结构说明
        Column({ space: 4 }) {
          Text('AVQueueItem 结构')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('{')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  itemId: number,           // 播放项ID')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  description: {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    assetId: string,       // 媒体资源ID')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    mediaUri: string,      // 媒体URI或fdSrc')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    mediaType: \'AUDIO\'|\'VIDEO\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    startPosition: number,  // 起始位置')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    duration: number,       // 媒体时长')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    title: string,         // 标题')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    artist: string,        // 艺术家/创作者')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    albumTitle: string,   // 专辑名称')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    albumCoverUri: string  // 封面URI')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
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
          Text('1. 元服务 API 12+ 支持 prepare() 和 start()')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. prepare 仅进行资源加载和缓冲，不触发播放')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 建议 prepare 成功后再调用 start')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. assetId 不变时，start 可复用 prepare 的信息')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('5. 网络资源需申请 ohos.permission.INTERNET 权限')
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
          Text('// 构建播放项')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const playItem: avSession.AVQueueItem = {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  itemId: 0,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  description: {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    assetId: \'VIDEO-1\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    mediaUri: \'https://example.com/video.mp4\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    mediaType: \'VIDEO\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    startPosition: 0,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    duration: 100000,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    title: \'ExampleTitle\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    artist: \'ExampleArtist\'')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 准备播放（加载和缓冲）')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('await controller.prepare(playItem)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 启动播放')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('await controller.start(playItem)')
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

      this.session = await avSession.createAVSession(context, 'prepare_start_session', 'video')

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
        assetId: 'ps_001',
        title: '资源准备播放演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA
      }
      await this.session.setAVMetadata(metadata)

      // 激活会话
      await this.session.activate()

      // 获取投播控制器
      this.castController = await this.session.getAVCastController()
      this.hasController = true
      this.resultText = '会话已创建，可以准备播放'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private async prepareItem(): Promise<void> {
    if (!this.castController) return
    try {
      this.resultText = '正在准备播放...'
      const playItem: avSession.AVQueueItem = {
        itemId: 0,
        description: {
          assetId: this.assetId,
          mediaUri: this.mediaUri,
          mediaType: 'VIDEO',
          startPosition: this.startPosition,
          duration: this.duration,
          title: '演示视频',
          artist: 'Toubo Demo'
        }
      }
      await this.castController.prepare(playItem)
      this.prepareStatus = '已准备'
      this.resultText = '资源已准备完成'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `准备失败: [${err.code}] ${err.message}`
    }
  }

  private async startItem(): Promise<void> {
    if (!this.castController) return
    try {
      this.resultText = '正在启动播放...'
      const playItem: avSession.AVQueueItem = {
        itemId: 0,
        description: {
          assetId: this.assetId,
          mediaUri: this.mediaUri,
          mediaType: 'VIDEO',
          startPosition: this.startPosition,
          duration: this.duration,
          title: '演示视频',
          artist: 'Toubo Demo'
        }
      }
      await this.castController.start(playItem)
      this.playStatus = '已启动'
      this.resultText = '播放已启动'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `启动失败: [${err.code}] ${err.message}`
    }
  }
}
