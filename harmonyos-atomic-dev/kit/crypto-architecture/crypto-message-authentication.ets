/**
 * crypto-message-authentication — 消息认证码计算场景
 * 元服务中 cryptoFramework.createMac 不可用，改用 HUKS 进行 HMAC 计算
 * Universal Keystore Kit API 12+ 支持
 */
import { huks } from '@kit.UniversalKeystoreKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CryptoMessageAuthentication {
  @Local resultText: string = '点击按钮计算 MAC 值'
  @Local inputText: string = 'Hello HarmonyOS Atomic Service'
  @Local keyText: string = 'my-secret-key-12345678'
  @Local macResult: string = '--'
  @Local selectedAlgo: string = 'HMAC|SHA256'
  @Local isCalculating: boolean = false
  @Local macHistory: string[] = []
  @Local macLength: number = 0

  // 支持的 MAC 算法
  private algorithms: string[] = ['HMAC|SHA256', 'HMAC|SHA384', 'HMAC|SHA512', 'HMAC|SHA1', 'HMAC|SM3']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 消息认证码 (HMAC)')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createMac() / initSync() / updateSync() / doFinalSync()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('计算结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.isCalculating ? '计算中...' : this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('算法: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.selectedAlgo)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('MAC 长度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.macLength} bytes`)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('MAC 值: ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.macResult)
                .fontSize(10)
                .fontFamily('monospace')
                .copyOption(CopyOptions.LocalDevice)
            }
            .layoutWeight(1)
            .align(Alignment.Start)
          }
          .width('100%')
          .alignItems(VerticalAlign.Top)
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 密钥输入
        Text('密钥输入')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextInput({ text: this.keyText, placeholder: '输入 HMAC 密钥' })
          .width('90%')
          .type(InputType.Password)
          .onChange((value: string) => {
            this.keyText = value
          })

        // 消息输入
        Text('消息内容')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextInput({ text: this.inputText, placeholder: '输入要计算 MAC 的消息' })
          .width('90%')
          .onChange((value: string) => {
            this.inputText = value
          })

        // 算法选择
        Text('MAC 算法')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Grid() {
          ForEach(this.algorithms, (algo: string) => {
            GridItem() {
              Button(algo)
                .width('100%')
                .height(40)
                .fontSize(11)
                .backgroundColor(this.selectedAlgo === algo ? '#007DFF' : '#E0E0E0')
                .fontColor(this.selectedAlgo === algo ? '#FFFFFF' : '#333333')
                .borderRadius(8)
                .onClick(() => {
                  this.selectedAlgo = algo
                })
            }
          })
        }
        .columnsTemplate('1fr 1fr')
        .rowsGap(8)
        .columnsGap(8)
        .width('90%')

        // 操作按钮
        Row({ space: 12 }) {
          Button('计算 MAC')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isCalculating)
            .onClick(() => { this.doMac() })
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.macHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.macHistory.length > 0) {
          Text('计算历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.macHistory, (item: string) => {
              Text(item)
                .fontSize(11)
                .fontFamily('monospace')
                .fontColor('#333333')
                .width('100%')
                .padding(6)
                .backgroundColor('#FFFFFF')
                .borderRadius(4)
                .copyOption(CopyOptions.LocalDevice)
            }, (item: string, index: number) => `${index}`)
          }
          .width('90%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .alignItems(HorizontalAlign.Start)
        }

        // 提示信息
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务使用 API 12+ 同步接口：initSync / updateSync / doFinalSync')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 支持算法: HMAC-SHA1/SHA224/SHA256/SHA384/SHA512/SM3/MD5')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. HMAC 用于消息完整性验证和身份认证')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 密钥应足够长且随机，避免弱密钥')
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
          Text('import { cryptoFramework } from "@kit.CryptoArchitectureKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('// 创建 Mac 对象')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let mac = cryptoFramework.createMac("HMAC|SHA256")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 创建密钥生成器并生成密钥')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let symKeyGenerator = cryptoFramework.createSymKeyGenerator("AES128")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let symKey = symKeyGenerator.generateSymKeySync(keyBlob)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 同步初始化、更新、结束')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('mac.initSync(symKey)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('mac.updateSync({ data: messageBlob })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let result = mac.doFinalSync()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 12+ 支持 initSync / updateSync / doFinalSync')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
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

  private keyAlias: string = 'mac_page_hmac_key_001'

  private getHuksDigest(algo: string): number {
    if (algo === 'HMAC|SHA256') {
      return huks.HuksKeyDigest.HUKS_DIGEST_SHA256
    } else if (algo === 'HMAC|SHA384') {
      return huks.HuksKeyDigest.HUKS_DIGEST_SHA384
    } else if (algo === 'HMAC|SHA512') {
      return huks.HuksKeyDigest.HUKS_DIGEST_SHA512
    } else if (algo === 'HMAC|SHA1') {
      return huks.HuksKeyDigest.HUKS_DIGEST_SHA1
    } else if (algo === 'HMAC|SM3') {
      return huks.HuksKeyDigest.HUKS_DIGEST_SM3
    }
    return huks.HuksKeyDigest.HUKS_DIGEST_MD5
  }

  private async doMac(): Promise<void> {
    if (!this.inputText || !this.keyText) {
      this.resultText = '请输入密钥和消息内容'
      return
    }
    this.isCalculating = true
    this.resultText = '计算中...'
    this.macResult = '--'

    let step = 0
    try {
      let digest = this.getHuksDigest(this.selectedAlgo)

      // 步骤1: 准备密钥数据（补齐到32字节以匹配256位密钥）
      step = 1
      let rawKeyBytes = this.stringToUint8Array(this.keyText)
      let keyBytes = new Uint8Array(32)
      for (let i = 0; i < rawKeyBytes.length && i < 32; i++) {
        keyBytes[i] = rawKeyBytes[i]
      }

      // 步骤2: 构造密钥属性
      step = 2
      let keyProperties: huks.HuksParam[] = [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_HMAC },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_MAC },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: digest }
      ]

      // 步骤3: 先删除旧密钥（忽略错误）
      step = 3
      try {
        await huks.deleteKeyItem(this.keyAlias, { properties: [] })
      } catch (_) {
        // 密钥不存在，忽略
      }

      // 步骤4: 导入用户密钥
      step = 4
      let importOptions: huks.HuksOptions = {
        properties: keyProperties,
        inData: keyBytes
      }
      await huks.importKeyItem(this.keyAlias, importOptions)

      // 步骤5: 初始化 HMAC 会话
      step = 5
      let initOptions: huks.HuksOptions = {
        properties: keyProperties,
        inData: new Uint8Array([])
      }
      let sessionInfo = await huks.initSession(this.keyAlias, initOptions)
      let handle = sessionInfo.handle

      // 步骤6: 计算 HMAC
      step = 6
      let messageBytes = this.stringToUint8Array(this.inputText)
      let finishOptions: huks.HuksOptions = {
        properties: keyProperties,
        inData: messageBytes
      }
      let result = await huks.finishSession(handle, finishOptions)

      // 步骤7: 处理结果
      step = 7
      if (result.outData) {
        this.macLength = result.outData.length
        let hexResult = this.uint8ArrayToHex(result.outData)
        this.macResult = hexResult
        this.resultText = `${this.selectedAlgo} MAC 计算成功`

        let timestamp = new Date().toLocaleTimeString()
        this.macHistory.unshift(`[${timestamp}] ${this.selectedAlgo}: ${hexResult.substring(0, 32)}...`)
        if (this.macHistory.length > 10) {
          this.macHistory.pop()
        }
      }

      // 清理: 删除导入的密钥
      try {
        await huks.deleteKeyItem(this.keyAlias, { properties: [] })
      } catch (_) {
        // 忽略清理错误
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `步骤${step}失败: [${err.code}] ${err.message}`
      this.macResult = '--'
      // 清理: 尝试删除密钥
      try {
        await huks.deleteKeyItem(this.keyAlias, { properties: [] })
      } catch (_) {
      }
    } finally {
      this.isCalculating = false
    }
  }

  private stringToUint8Array(str: string): Uint8Array {
    let bytes = new Uint8Array(str.length)
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i)
    }
    return bytes
  }

  private uint8ArrayToHex(arr: Uint8Array): string {
    let hex = ''
    for (let i = 0; i < arr.length; i++) {
      let byte = arr[i].toString(16)
      hex += byte.length === 1 ? '0' + byte : byte
    }
    return hex.toUpperCase()
  }
}