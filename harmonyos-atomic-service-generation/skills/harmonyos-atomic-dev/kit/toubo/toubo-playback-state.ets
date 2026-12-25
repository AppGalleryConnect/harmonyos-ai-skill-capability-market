/**
 * toubo-playback-state — 投播播放状态监听
 * AVCastController.on('playbackStateChange') 监听远端设备播放状态变化
 * 元服务API: API 12+ 支持 playbackStateChange 事件
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboPlaybackState {
  @Local resultText: string = '请先创建会话'
  @Local playState: string = '未连接'
  @Local playPosition: number = 0
  @Local bufferedTime: number = 0
  @Local speed: number = 1.0
  @Local volume: number = 1.0
  @Local loopMode: string = '未设置'
  @Local hasController: boolean = false

  private castController: avSession.AVCastController | undefined = undefined
  private session: avSession.AVSession | undefined = undefined
  private stateChangeCallback: ((state: avSession.AVPlaybackState) => void) | undefined = undefined

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('投播播放状态监听')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastController.on(\'playbackStateChange\') — 监听远端播放状态变化')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('播放状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.hasController ? '#00B578' : '#E84026')
            .width('100%')
          Row() {
            Text('状态: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.playState)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('进度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.playPosition}ms (${(this.playPosition / 1000).toFixed(1)}s)`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('缓冲: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.bufferedTime}ms`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('速度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.speed.toFixed(1)}x`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('音量: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.volume.toFixed(2)}`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('循环模式: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.loopMode)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 进度条
        Column({ space: 8 }) {
          Text('播放进度')
            .fontSize(14)
            .width('100%')
          Row() {
            Row()
              .width(`${Math.min(100, (this.playPosition / 300000) * 100)}%`)
              .height(8)
              .backgroundColor('#007DFF')
              .borderRadius(4)
            Row()
              .width(`${Math.max(0, 100 - (this.playPosition / 300000) * 100)}%`)
              .height(8)
              .backgroundColor('#E0E0E0')
              .borderRadius(4)
          }
          .width('100%')
          .height(8)
          .borderRadius(4)
          .backgroundColor('#E0E0E0')
        }
        .width('90%')

        // 初始化会话
        Button('创建会话并监听播放状态')
          .width('90%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .enabled(!this.hasController)
          .onClick(() => this.createSession())

        // 监听字段选择
        if (this.hasController) {
          Text('监听字段')
            .fontSize(14)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 12 }) {
            Button('全部')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#007DFF')
              .borderRadius(8)
            Button('仅状态')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#CCCCCC')
              .borderRadius(8)
            Button('仅进度')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#CCCCCC')
              .borderRadius(8)
          }
          .width('90%')
        }

        // 提示信息
        Column({ space: 4 }) {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务 API 12+ 支持 playbackStateChange 事件')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 可指定监听特定字段，减少不必要回调')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. position 包含 elapsedTime 和 updateTime')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 多个回调注册时，需先注销旧的监听')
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
          Text('// 注册播放状态变化监听')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('controller.on(\'playbackStateChange\', \'all\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  (state: avSession.AVPlaybackState) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 播放状态: PLAYBACK_STATE_PLAY/PAUSE/STOP')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  console.info(`State: ${state.state}`)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 播放位置: { elapsedTime, updateTime }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  console.info(`Position: ${state.position?.elapsedTime}`)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 播放速度: 0.5, 1.0, 1.5, 2.0 等')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  console.info(`Speed: ${state.speed}`)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 指定监听特定字段')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const filter: Array<keyof avSession.AVPlaybackState> = [')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  \'state\', \'position\'')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text(']')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('controller.on(\'playbackStateChange\', filter, callback)')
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

      this.session = await avSession.createAVSession(context, 'playback_state_session', 'video')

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
        assetId: 'state_001',
        title: '播放状态监听演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA
      }
      await this.session.setAVMetadata(metadata)

      // 激活会话
      await this.session.activate()

      // 获取投播控制器
      this.castController = await this.session.getAVCastController()
      this.hasController = true
      this.resultText = '会话已创建，投播控制器已获取'

      // 注册播放状态监听
      this.stateChangeCallback = (state: avSession.AVPlaybackState) => {
        // 播放状态变化
        if (state.state !== undefined) {
          this.playState = this.getStateName(state.state)
        }
        // 播放位置变化
        if (state.position) {
          this.playPosition = state.position.elapsedTime
        }
        // 缓冲时间
        if (state.bufferedTime !== undefined) {
          this.bufferedTime = state.bufferedTime
        }
        // 播放速度
        if (state.speed !== undefined) {
          this.speed = state.speed
        }
        // 播放音量
        if (state.volume !== undefined) {
          this.volume = state.volume
        }
        // 循环模式
        if (state.loopMode !== undefined) {
          this.loopMode = this.getLoopModeName(state.loopMode)
        }
      }

      this.castController.on('playbackStateChange', 'all', this.stateChangeCallback)
      this.resultText = '播放状态监听已注册'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private getStateName(state: avSession.PlaybackState): string {
    switch (state) {
      case avSession.PlaybackState.PLAYBACK_STATE_PLAY:
        return '播放中'
      case avSession.PlaybackState.PLAYBACK_STATE_PAUSE:
        return '已暂停'
      case avSession.PlaybackState.PLAYBACK_STATE_STOP:
        return '已停止'
      default:
        return '未知'
    }
  }

  private getLoopModeName(mode: avSession.LoopMode): string {
    switch (mode) {
      case avSession.LoopMode.LOOP_MODE_SEQUENCE:
        return '顺序播放'
      case avSession.LoopMode.LOOP_MODE_SINGLE:
        return '单曲循环'
      case avSession.LoopMode.LOOP_MODE_LIST:
        return '列表循环'
      case avSession.LoopMode.LOOP_MODE_SHUFFLE:
        return '随机播放'
      default:
        return '未设置'
    }
  }
}
