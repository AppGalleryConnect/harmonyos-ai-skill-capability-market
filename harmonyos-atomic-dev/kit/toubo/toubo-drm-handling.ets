/**
 * toubo-drm-handling — DRM 资源投播处理
 * AVCastController.on('keyRequest') / processMediaKeyResponse() 处理 DRM 许可证
 * 元服务API: API 12+ 支持 DRM 相关接口
 * 注意：真实 DRM 许可证需从服务器获取，此 demo 仅展示处理流程
 */
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct TouboDrmHandling {
  @Local resultText: string = '请先创建会话'
  @Local drmStatus: string = '未连接'
  @Local assetId: string = 'drm_video_001'
  @Local drmScheme: string = '3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c'
  @Local lastRequestTime: string = '--'
  @Local licenseStatus: string = '待获取'
  @Local hasController: boolean = false
  @Local keyRequestRegistered: boolean = false

  private castController: avSession.AVCastController | undefined = undefined
  private session: avSession.AVSession | undefined = undefined

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('DRM 资源投播处理')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastController.on(\'keyRequest\') / processMediaKeyResponse()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('DRM 状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.hasController ? '#00B578' : '#E84026')
            .width('100%')
          Row() {
            Text('DRM状态: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.drmStatus)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('密钥请求: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.keyRequestRegistered ? '已注册' : '未注册')
              .fontSize(12)
              .fontColor(this.keyRequestRegistered ? '#00B578' : '#333333')
          }
          .width('100%')
          Row() {
            Text('最近请求: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.lastRequestTime)
              .fontSize(12)
          }
          .width('100%')
          Row() {
            Text('许可证状态: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.licenseStatus)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 参数配置
        Text('DRM 配置')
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
            Text('DRM Scheme: ')
              .fontSize(12)
              .width('100')
            TextInput({ text: this.drmScheme })
              .layoutWeight(1)
              .fontSize(10)
              .onChange((value: string) => { this.drmScheme = value })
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
          Button('注册密钥请求监听')
            .width('90%')
            .backgroundColor('#6C63FF')
            .borderRadius(8)
            .enabled(!this.keyRequestRegistered)
            .onClick(() => this.registerKeyRequestListener())

          Button('模拟许可证请求')
            .width('90%')
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .enabled(this.keyRequestRegistered)
            .onClick(() => this.simulateKeyRequest())
        }

        // DRM Scheme 说明
        Column({ space: 4 }) {
          Text('常见 DRM Scheme UUID')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Row() {
            Text('ChinaDRM: ')
              .fontSize(12)
              .fontColor('#666666')
            Text('3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
          }
          .width('90%')
          Row() {
            Text('Widevine: ')
              .fontSize(12)
              .fontColor('#666666')
            Text('edef8ba9-79d6-4ace-a3c827dcd51d21')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
          }
          .width('90%')
          Row() {
            Text('PlayReady: ')
              .fontSize(12)
              .fontColor('#666666')
            Text('79f6748a-40b6-4fe2-a32f-755c6293c015')
              .fontSize(11)
              .fontColor('#007DFF')
              .fontFamily('monospace')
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
          Text('1. 元服务 API 12+ 支持 DRM 相关接口')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 需在 AVMetadata 中设置 drmSchemes')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 真实场景需从服务器获取许可证')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 许可证获取需处理网络请求')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('5. 此 demo 仅展示处理流程，不包含真实服务')
            .fontSize(12)
            .fontColor('#E84026')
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
          Text('// 设置 DRM 元数据')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const metadata: avSession.AVMetadata = {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  assetId: \'drm_001\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  title: \'DRM 视频标题\',')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 配置支持的 DRM UUID')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  drmSchemes: [\'3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c\']')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 注册密钥请求监听')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const keyRequestCallback: avSession.KeyRequestCallback =')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  async (assetId: string, requestData: Uint8Array) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 从服务器获取许可证')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  const licenseUrl = \'http://license.server.com/get\'')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  const licenseData = await fetchLicense(licenseUrl, requestData)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  // 处理许可证响应')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  await controller.processMediaKeyResponse(assetId, licenseData)')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('controller.on(\'keyRequest\', keyRequestCallback)')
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

      this.session = await avSession.createAVSession(context, 'drm_session', 'video')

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

      // 设置 DRM 元数据
      const metadata: avSession.AVMetadata = {
        assetId: this.assetId,
        title: 'DRM 资源演示',
        artist: 'Toubo Demo',
        filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA,
        // 配置支持的 DRM UUID
        drmSchemes: [this.drmScheme]
      }
      await this.session.setAVMetadata(metadata)

      // 激活会话
      await this.session.activate()

      // 获取投播控制器
      this.castController = await this.session.getAVCastController()
      this.hasController = true
      this.drmStatus = '已连接'
      this.resultText = '会话已创建，DRM 配置已设置'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建失败: [${err.code}] ${err.message}`
    }
  }

  private registerKeyRequestListener(): void {
    if (!this.castController) return

    try {
      this.castController.on('keyRequest', async (assetId: string, requestData: Uint8Array) => {
        this.lastRequestTime = new Date().toLocaleTimeString()
        this.licenseStatus = '获取中...'
        this.resultText = `收到密钥请求: ${assetId}, 数据长度: ${requestData.length}`

        // 模拟从服务器获取许可证（实际场景需要真实网络请求）
        await this.delay(1000)

        // 模拟许可证响应数据
        const mockLicenseData = new Uint8Array([0x01, 0x02, 0x03, 0x04])

        try {
          await this.castController?.processMediaKeyResponse(assetId, mockLicenseData)
          this.licenseStatus = '已处理'
          this.resultText = '许可证已处理并发送给远端'
        } catch (error) {
          const err = error as BusinessError
          this.licenseStatus = '失败'
          this.resultText = `许可证处理失败: [${err.code}] ${err.message}`
        }
      })
    } catch (e) {
      let err = e as BusinessError
      this.resultText = `注册监听失败 [${err.code}]: ${err.message}`
      return
    }

    this.keyRequestRegistered = true
    this.resultText = '密钥请求监听已注册'
  }

  private simulateKeyRequest(): void {
    // 此方法仅用于展示，实际请求由远端设备发起
    this.lastRequestTime = new Date().toLocaleTimeString()
    this.licenseStatus = '模拟中...'
    this.resultText = '模拟密钥请求（实际由远端发起）'
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}
