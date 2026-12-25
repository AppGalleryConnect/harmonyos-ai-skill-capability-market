/**
 * toubo-cast-controller — 投播控制器操作
 * AVCastController 用于投播场景下，完成播放控制、远端播放状态监听等操作
 * 元服务API: API 12+ 支持 AVCastController 主要接口
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboCastController {
  @Local resultText: string = '请先创建会话'
  @Local playbackState: string = '未连接'
  @Local currentPosition: number = 0
  @Local currentVolume: number = 1.0
  @Local currentSpeed: number = 1.0
  @Local isPlaying: boolean = false
  @Local hasController: boolean = false

  private castController: avSession.AVCastController | undefined = undefined
  private session: avSession.AVSession | undefined = undefined

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('投播控制器操作')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastController — 投播场景的播放控制接口')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('投播状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.hasController ? '#00B578' : '#E84026')
            .width('100%')
          Row() {
            Text('播放: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.isPlaying ? '播放中' : '已暂停')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('进度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.currentPosition}ms`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('音量: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.currentVolume.toFixed(2)}`)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('倍速: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.currentSpeed.toFixed(1)}x`)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 初始化会话
        Button('创建会话并模拟投播连接')
          .width('90%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .enabled(!this.hasController)
          .onClick(() => this.createSession())

        // 播放控制
        if (this.hasController) {
          Text('播放控制')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 12 }) {
            Button('播放')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#00B578')
              .borderRadius(8)
              .onClick(() => this.sendPlayCommand())
            Button('暂停')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#FF9800')
              .borderRadius(8)
              .onClick(() => this.sendPauseCommand())
          }
          .width('90%')

          // 音量控制
          Text('音量控制')
            .fontSize(14)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 8 }) {
            Button('-')
              .width(40)
              .backgroundColor('#6C63FF')
              .onClick(() => this.adjustVolume(-0.1))
            Text(`${this.currentVolume.toFixed(1)}`)
              .width(40)
              .textAlign(TextAlign.Center)
            Button('+')
              .width(40)
              .backgroundColor('#6C63FF')
              .onClick(() => this.adjustVolume(0.1))
          }
          .width('90%')
          .justifyContent(FlexAlign.Center)

          // 进度控制
          Text('进度调节 (秒)')
            .fontSize(14)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 12 }) {
            Button('-10s')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#6C63FF')
              .borderRadius(8)
              .onClick(() => this.seek(-10000))
            Button('+10s')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor('#6C63FF')
              .borderRadius(8)
              .onClick(() => this.seek(10000))
          }
          .width('90%')

          // 倍速控制
          Text('倍速控制')
            .fontSize(14)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 12 }) {
            Button('0.5x')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor(this.currentSpeed === 0.5 ? '#007DFF' : '#CCCCCC')
              .borderRadius(8)
              .onClick(() => this.setSpeed(0.5))
            Button('1.0x')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor(this.currentSpeed === 1.0 ? '#007DFF' : '#CCCCCC')
              .borderRadius(8)
              .onClick(() => this.setSpeed(1.0))
            Button('1.5x')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor(this.currentSpeed === 1.5 ? '#007DFF' : '#CCCCCC')
              .borderRadius(8)
              .onClick(() => this.setSpeed(1.5))
            Button('2.0x')
              .layoutWeight(1)
              .fontSize(12)
              .backgroundColor(this.currentSpeed === 2.0 ? '#007DFF' : '#CCCCCC')
              .borderRadius(8)
              .onClick(() => this.setSpeed(2.0))
          }
          .width('90%')

          // 释放控制器
          Button('释放投播控制器')
            .width('90%')
            .backgroundColor('#E84026')
            .borderRadius(8)
            .margin({ top: 12 })
            .onClick(() => this.releaseController())
        }

        // 提示信息
        Column({ space: 4 }) {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务 API 12+ 支持 AVCastController')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 控制器需在设备连接成功后获取')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 断开后不能继续使用，否则抛出异常')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 使用前需要申请网络权限 ohos.permission.INTERNET')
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
          Text('// 获取投播控制器')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const controller = await session.getAVCastController()')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 发送控制命令')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const command: avSession.AVCastControlCommand = { command: \'play\' }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('await controller.sendControlCommand(command)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 调节音量')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const volumeCommand: avSession.AVCastControlCommand = {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  command: \'setVolume\', parameter: 0.5')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 进度跳转')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const seekCommand: avSession.AVCastControlCommand = {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  command: \'seek\', parameter: 30000')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('}')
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

      this.session = await avSession.createAVSession(context, 'cast_ctrl_session', 'video')

      // 设置必需的 extras，告知系统支持投播
      try {
        await this.session.setExtras({
          requireAbilityList: ['url-cast']
        })
      } catch (e) {
        let err = e as BusinessError
        this.resultText = `setExtras 失败 [${err.code}]: ${err.message}`
      }

      // 设置元数据
      const metadata: avSession.AVMetadata = {
        assetId: 'cast_001',
        title: '投播控制器演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA
      }
      await this.session.setAVMetadata(metadata)

      // 激活会话
      await this.session.activate()

      // 模拟获取控制器（真实场景通过 on('outputDeviceChange') 获取）
      this.castController = await this.session.getAVCastController()
      this.hasController = true
      this.playbackState = '已连接'
      this.resultText = '会话已创建，投播控制器已获取'

      // 注册播放状态监听
      this.castController.on('playbackStateChange', 'all', (state: avSession.AVPlaybackState) => {
        if (state.state === avSession.PlaybackState.PLAYBACK_STATE_PLAY) {
          this.isPlaying = true
        } else if (state.state === avSession.PlaybackState.PLAYBACK_STATE_PAUSE) {
          this.isPlaying = false
        }
        if (state.position) {
          this.currentPosition = state.position.elapsedTime
        }
      })
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private async sendPlayCommand(): Promise<void> {
    if (!this.castController) return
    try {
      const command: avSession.AVCastControlCommand = { command: 'play' }
      await this.castController.sendControlCommand(command)
      this.isPlaying = true
      this.resultText = '发送播放命令成功'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `播放失败: [${err.code}] ${err.message}`
    }
  }

  private async sendPauseCommand(): Promise<void> {
    if (!this.castController) return
    try {
      const command: avSession.AVCastControlCommand = { command: 'pause' }
      await this.castController.sendControlCommand(command)
      this.isPlaying = false
      this.resultText = '发送暂停命令成功'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `暂停失败: [${err.code}] ${err.message}`
    }
  }

  private async adjustVolume(delta: number): Promise<void> {
    if (!this.castController) return
    this.currentVolume = Math.max(0, Math.min(1, this.currentVolume + delta))
    try {
      const command: avSession.AVCastControlCommand = {
        command: 'setVolume',
        parameter: this.currentVolume
      }
      await this.castController.sendControlCommand(command)
      this.resultText = `音量已调整为 ${this.currentVolume.toFixed(2)}`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `音量调节失败: [${err.code}] ${err.message}`
    }
  }

  private async seek(deltaMs: number): Promise<void> {
    if (!this.castController) return
    this.currentPosition = Math.max(0, this.currentPosition + deltaMs)
    try {
      const command: avSession.AVCastControlCommand = {
        command: 'seek',
        parameter: this.currentPosition
      }
      await this.castController.sendControlCommand(command)
      this.resultText = `进度已跳转至 ${this.currentPosition}ms`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `进度跳转失败: [${err.code}] ${err.message}`
    }
  }

  private async setSpeed(speed: number): Promise<void> {
    if (!this.castController) return
    this.currentSpeed = speed
    try {
      const command: avSession.AVCastControlCommand = {
        command: 'setSpeed',
        parameter: speed
      }
      await this.castController.sendControlCommand(command)
      this.resultText = `倍速已设置为 ${speed.toFixed(1)}x`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `倍速设置失败: [${err.code}] ${err.message}`
    }
  }

  private async releaseController(): Promise<void> {
    try {
      if (this.castController) {
        await this.castController.release()
        this.castController = undefined
      }
      if (this.session) {
        await this.session.destroy()
        this.session = undefined
      }
      this.hasController = false
      this.playbackState = '未连接'
      this.resultText = '投播控制器已释放'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `释放失败: [${err.code}] ${err.message}`
    }
  }
}
