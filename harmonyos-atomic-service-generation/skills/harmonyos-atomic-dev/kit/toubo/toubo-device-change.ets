/**
 * toubo-device-change — 投播设备连接状态监听
 * AVSession.on('outputDeviceChange') 监听设备切换，获取设备连接/断开状态
 * 元服务API: API 12+ 支持 outputDeviceChange 事件
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboDeviceChange {
  @Local resultText: string = '请先创建会话'
  @Local connectionState: string = '未初始化'
  @Local currentDeviceName: string = '--'
  @Local castCategory: string = '--'
  @Local supportedProtocols: string = '--'
  @Local supportedDrm: string = '--'
  @Local hasSession: boolean = false

  private session: avSession.AVSession | undefined = undefined
  private castController: avSession.AVCastController | undefined = undefined
  private outputDeviceChangeCallback: ((state: avSession.ConnectionState,
    device: avSession.OutputDeviceInfo) => void) | undefined = undefined

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('设备连接状态监听')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('on(\'outputDeviceChange\') — 监听投播设备连接/断开状态')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('设备状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.connectionState === '已连接' ? '#00B578' :
              (this.connectionState === '连接失败' ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('连接状态: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.connectionState)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.connectionState === '已连接' ? '#00B578' : '#333333')
          }
          .width('100%')
          Row() {
            Text('设备名称: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.currentDeviceName)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('设备类型: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.castCategory)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('支持协议: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.supportedProtocols)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('支持DRM: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.supportedDrm)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 操作按钮
        Button('创建会话并监听设备变化')
          .width('90%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .enabled(!this.hasSession)
          .onClick(() => this.createSession())

        Button('停止监听')
          .width('90%')
          .backgroundColor('#FF9800')
          .borderRadius(8)
          .enabled(this.hasSession)
          .onClick(() => this.stopListening())

        // 设备分类说明
        Column({ space: 4 }) {
          Text('设备分类说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Row() {
            Text('CATEGORY_LOCAL')
              .fontSize(12)
              .fontColor('#007DFF')
              .fontFamily('monospace')
            Text(': 本机设备')
              .fontSize(12)
              .fontColor('#999999')
          }
          .width('100%')
          Row() {
            Text('CATEGORY_REMOTE')
              .fontSize(12)
              .fontColor('#007DFF')
              .fontFamily('monospace')
            Text(': 远端投播设备')
              .fontSize(12)
              .fontColor('#999999')
          }
          .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F0F7FF')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // 协议类型说明
        Column({ space: 4 }) {
          Text('投播协议类型')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Row() {
            Text('TYPE_CAST_PLUS_STREAM')
              .fontSize(12)
              .fontColor('#007DFF')
              .fontFamily('monospace')
          }
          .width('100%')
          Row() {
            Text('TYPE_DLNA')
              .fontSize(12)
              .fontColor('#007DFF')
              .fontFamily('monospace')
          }
          .width('100%')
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
          Text('1. 元服务 API 12+ 支持 outputDeviceChange 事件')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 连接成功后可通过 getAVCastController 获取控制器')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 切换到远端时暂停本机播放')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 可通过 supportedProtocols 判断支持的协议类型')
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
          Text('// 注册设备变化监听')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('session.on(\'outputDeviceChange\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  (connectState: avSession.ConnectionState,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('   device: avSession.OutputDeviceInfo) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  const currentDevice = device.devices?.[0]')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 判断是否连接到远端设备')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  if (currentDevice.castCategory ===')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('      avSession.AVCastCategory.CATEGORY_REMOTE &&')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('      connectState === avSession.ConnectionState.STATE_CONNECTED) {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    // 设备连接成功，获取控制器')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    this.castController = await session.getAVCastController()')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('})')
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

      this.session = await avSession.createAVSession(context, 'device_change_session', 'video')

      // 设置必需的 extras
      try {
        await this.session.setExtras({
          requireAbilityList: ['url-cast']
        })
      } catch (e) {
        let err = e as BusinessError
        this.resultText = `setExtras 失败 [${err.code}]: ${err.message}`
        return
      }

      // 设置元数据
      const metadata: avSession.AVMetadata = {
        assetId: 'device_001',
        title: '设备变化监听演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA
      }
      await this.session.setAVMetadata(metadata)

      // 注册设备变化监听
      this.outputDeviceChangeCallback = (connectState: avSession.ConnectionState,
        device: avSession.OutputDeviceInfo) => {
        if (connectState === avSession.ConnectionState.STATE_CONNECTED) {
          this.connectionState = '已连接'
          const currentDevice = device.devices?.[0]
          if (currentDevice) {
            this.currentDeviceName = currentDevice.deviceName || '未知设备'
            this.castCategory = this.getCastCategoryName(currentDevice.castCategory)
            this.supportedProtocols = this.getProtocolNames(currentDevice.supportedProtocols)
            this.supportedDrm = currentDevice.supportedDrmCapabilities?.length ? '是' : '否'

            // 获取投播控制器
            this.getCastController()
          }
          this.resultText = '设备已连接'
        } else if (connectState === avSession.ConnectionState.STATE_DISCONNECTED) {
          this.connectionState = '已断开'
          this.currentDeviceName = '--'
          this.castCategory = '--'
          this.supportedProtocols = '--'
          this.supportedDrm = '--'
          this.castController = undefined
          this.resultText = '设备已断开'
        } else if (connectState === avSession.ConnectionState.STATE_CONNECTING) {
          this.connectionState = '连接中...'
          this.resultText = '正在连接设备'
        }
      }

      this.session.on('outputDeviceChange', this.outputDeviceChangeCallback)

      // 激活会话
      await this.session.activate()
      this.hasSession = true
      this.resultText = '会话已创建，设备变化监听已注册'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private async getCastController(): Promise<void> {
    try {
      if (!this.session) return
      this.castController = await this.session.getAVCastController()
      this.resultText += '，投播控制器已获取'
    } catch (error) {
      const err = error as BusinessError
      this.resultText += `，获取控制器失败: [${err.code}]`
    }
  }

  private stopListening(): void {
    if (this.session && this.outputDeviceChangeCallback) {
      try {
        this.session.off('outputDeviceChange', this.outputDeviceChangeCallback)
      } catch (e) {
        let err = e as BusinessError
        this.resultText = `停止监听失败 [${err.code}]: ${err.message}`
        return
      }
      this.outputDeviceChangeCallback = undefined
      this.hasSession = false
      this.connectionState = '未初始化'
      this.resultText = '监听已停止'
    }
  }

  private getCastCategoryName(category: avSession.AVCastCategory): string {
    switch (category) {
      case avSession.AVCastCategory.CATEGORY_LOCAL:
        return '本机'
      case avSession.AVCastCategory.CATEGORY_REMOTE:
        return '远端'
      default:
        return '未知'
    }
  }

  private getProtocolNames(protocols: number | undefined): string {
    if (!protocols) return '--'
    const names: string[] = []
    if ((protocols & avSession.ProtocolType.TYPE_CAST_PLUS_STREAM) === avSession.ProtocolType.TYPE_CAST_PLUS_STREAM) {
      names.push('Cast+')
    }
    if ((protocols & avSession.ProtocolType.TYPE_DLNA) === avSession.ProtocolType.TYPE_DLNA) {
      names.push('DLNA')
    }
    return names.length > 0 ? names.join(', ') : '--'
  }
}
