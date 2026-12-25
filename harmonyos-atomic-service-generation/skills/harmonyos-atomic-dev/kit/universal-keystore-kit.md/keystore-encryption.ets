/**
 * 加密解密场景 - 演示使用 HUKS 进行 AES 和 RSA 加密解密
 * Universal Keystore Kit 支持 API 12+ 元服务
 */
import { huks } from '@kit.UniversalKeystoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';

@Entry
@ComponentV2
struct KeystoreEncryption {
  @Local cipherMode: string = 'AES_CBC'
  @Local plainTextInput: string = 'Hello HarmonyOS!'
  @Local cipherTextDisplay: string = ''
  @Local decryptTextDisplay: string = ''
  @Local resultMsg: string = ''
  @Local operationLog: string[] = []
  @Local isOperating: boolean = false
  @Local keyValid: boolean = false

  private keyAliasBase: string = 'atomic_enc_key'
  private currentHandle: number = 0
  private iv: Uint8Array = new Uint8Array(0)
  private savedIv: Uint8Array = new Uint8Array(0)
  private savedAeTag: Uint8Array = new Uint8Array(0)

  private cipherModes: string[] = ['AES_CBC', 'AES_GCM', 'RSA_OAEP']

  private getKeyAlias(): string {
    return `${this.keyAliasBase}_${this.cipherMode.toLowerCase()}`
  }

  private switchMode(mode: string) {
    this.cipherMode = mode
    this.cipherTextDisplay = ''
    this.decryptTextDisplay = ''
    this.resultMsg = ''
    this.keyValid = false
    this.savedIv = new Uint8Array(0)
    this.savedAeTag = new Uint8Array(0)
    this.iv = new Uint8Array(0)
    this.operationLog = []
    this.addLog('切换到 ' + mode)
  }

  build() {
    Column() {
      Column() {
        Text('加密解密')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
        Text('使用 HUKS 进行 AES/RSA 加密解密')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ top: 4 })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .alignItems(HorizontalAlign.Start)

      Divider().color('#F0F0F0')

      Column({ space: 8 }) {
        Text('算法模式')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        Row({ space: 8 }) {
          ForEach(this.cipherModes, (item: string) => {
            Text(item)
              .fontSize(13)
              .fontColor(this.cipherMode === item ? '#FFFFFF' : '#333333')
              .backgroundColor(this.cipherMode === item ? '#007DFF' : '#F5F5F5')
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(4)
              .onClick(() => {
                this.switchMode(item)
              })
          })
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      Column({ space: 12 }) {
        Column({ space: 6 }) {
          Text('明文内容')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          TextArea({ text: this.plainTextInput, placeholder: '输入要加密的内容' })
            .width('100%')
            .height(60)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
            .onChange((value: string) => {
              this.plainTextInput = value
            })
        }

        Column({ space: 6 }) {
          Text('密文 (Base64)')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.cipherTextDisplay || '等待加密...')
            .fontSize(12)
            .fontColor(this.cipherTextDisplay ? '#333333' : '#999999')
            .width('100%')
            .padding(12)
            .backgroundColor('#F9F9F9')
            .borderRadius(4)
            .maxLines(4)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }

        Column({ space: 6 }) {
          Text('解密结果')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.decryptTextDisplay || '等待解密...')
            .fontSize(13)
            .fontColor(this.decryptTextDisplay ? '#00C853' : '#999999')
            .width('100%')
            .padding(12)
            .backgroundColor('#E8F5E9')
            .borderRadius(4)
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      Row({ space: 12 }) {
        Button(this.isOperating ? '操作中...' : '生成密钥并加密')
          .layoutWeight(1)
          .height(44)
          .backgroundColor(this.isOperating ? '#CCCCCC' : '#007DFF')
          .fontSize(14)
          .fontColor('#FFFFFF')
          .borderRadius(8)
          .enabled(!this.isOperating)
          .onClick(() => {
            this.encryptData()
          })

        Button('解密')
          .layoutWeight(1)
          .height(44)
          .backgroundColor(this.isOperating ? '#CCCCCC' : '#FF9800')
          .fontSize(14)
          .fontColor('#FFFFFF')
          .borderRadius(8)
          .enabled(!this.isOperating && this.cipherTextDisplay !== '')
          .onClick(() => {
            this.decryptData()
          })
      }
      .width('calc(100% - 32px)')
      .margin({ left: 16, right: 16 })

      if (this.resultMsg) {
        Column() {
          Text(this.resultMsg)
            .fontSize(13)
            .fontColor(this.resultMsg.startsWith('成功') ? '#00C853' : '#D50000')
            .width('100%')
            .padding(12)
            .backgroundColor(this.resultMsg.startsWith('成功') ? '#E8F5E9' : '#FFEBEE')
            .borderRadius(4)
        }
        .padding(16)
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

      if (this.operationLog.length > 0) {
        Column() {
          Text('操作日志')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Column({ space: 6 }) {
            ForEach(this.operationLog, (log: string) => {
              Text(log)
                .fontSize(12)
                .fontColor('#666666')
                .width('100%')
            })
          }
          .width('100%')
          .padding(12)
          .backgroundColor('#F9F9F9')
          .borderRadius(4)
          .margin({ top: 8 })
          .constraintSize({ maxHeight: 150 })
        }
        .padding(16)
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

      Column({ space: 8 }) {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
          .width('100%')

        Column({ space: 6 }) {
          this.apiItem('huks.initSession()', '初始化加密会话')
          this.apiItem('huks.finishSession()', '完成加密/解密操作')
          this.apiItem('huks.generateKeyItem()', '生成加密密钥')
          this.apiItem('HuksKeyPadding', '指定填充模式 (PKCS7/OAEP/NONE)')
          this.apiItem('HUKS_TAG_BLOCK_MODE', '指定分组模式 (CBC/GCM)')
          this.apiItem('HUKS_TAG_IV', '指定初始化向量 (16字节)')
          this.apiItem('HUKS_TAG_AE_TAG', 'GCM 解密时传入认证标签')
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      Blank()
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }

  @Builder
  apiItem(name: string, desc: string) {
    Row({ space: 8 }) {
      Text(name)
        .fontSize(12)
        .fontColor('#007DFF')
        .fontFamily('monospace')
      Text(desc)
        .fontSize(12)
        .fontColor('#666666')
        .layoutWeight(1)
    }
    .width('100%')
  }

  private stringToUint8Array(str: string): Uint8Array {
    const arr: number[] = new Array()
    for (let i = 0, j = str.length; i < j; ++i) {
      arr.push(str.charCodeAt(i))
    }
    return new Uint8Array(arr)
  }

  private uint8ArrayToString(arr: Uint8Array): string {
    let str = ''
    for (let i = 0; i < arr.length; i++) {
      str += String.fromCharCode(arr[i])
    }
    return str
  }

  private uint8ArrayToBase64(arr: Uint8Array): string {
    const base64Chars: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let result = ''
    const len = arr.length

    for (let i = 0; i < len; i += 3) {
      const a = arr[i]
      const b = i + 1 < len ? arr[i + 1] : 0
      const c = i + 2 < len ? arr[i + 2] : 0

      const bitmap = (a << 16) | (b << 8) | c

      result += base64Chars.charAt((bitmap >> 18) & 63)
      result += base64Chars.charAt((bitmap >> 12) & 63)
      result += i + 1 < len ? base64Chars.charAt((bitmap >> 6) & 63) : '='
      result += i + 2 < len ? base64Chars.charAt(bitmap & 63) : '='
    }

    return result
  }

  private addLog(message: string) {
    const time = new Date().toLocaleTimeString()
    this.operationLog.push(`[${time}] ${message}`)
  }

  private async keyExists(): Promise<boolean> {
    try {
      await huks.getKeyItemProperties(this.getKeyAlias(), { properties: [] })
      return true
    } catch {
      return false
    }
  }

  private async deleteKey(): Promise<void> {
    try {
      await huks.deleteKeyItem(this.getKeyAlias(), { properties: [] })
      this.addLog('删除旧密钥')
    } catch {
      this.addLog('删除密钥失败（可能不存在）')
    }
  }

  // 生成密钥
  private async generateKey(): Promise<void> {
    const properties: huks.HuksParam[] = []

    if (this.cipherMode === 'AES_CBC') {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS7 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_CBC }
      )
    } else if (this.cipherMode === 'AES_GCM') {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_NONE },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_GCM }
      )
    } else if (this.cipherMode === 'RSA_OAEP') {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_RSA_KEY_SIZE_2048 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_OAEP },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_ECB }
      )
    }

    const options: huks.HuksOptions = {
      properties: properties,
      inData: new Uint8Array([])
    }

    await huks.generateKeyItem(this.getKeyAlias(), options)
    this.addLog(`✅ 生成 ${this.cipherMode} 密钥成功`)
  }

  // 加密数据
  private async encryptData() {
    if (!this.plainTextInput.trim()) {
      this.resultMsg = '请输入要加密的内容'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.operationLog = []
    this.keyValid = false
    this.savedIv = new Uint8Array(0)
    this.savedAeTag = new Uint8Array(0)

    try {
      this.addLog('删除旧密钥...')
      await this.deleteKey()

      this.addLog('生成加密密钥...')
      await this.generateKey()

      // 准备 IV/Nonce：CBC 使用 16 字节 IV，GCM 使用 12 字节 Nonce
      if (this.cipherMode.startsWith('AES')) {
        const ivLen = this.cipherMode === 'AES_GCM' ? 12 : 16
        this.iv = cryptoFramework.createRandom().generateRandomSync(ivLen).data
        this.savedIv = new Uint8Array(this.iv)
        this.addLog(`生成 ${this.cipherMode === 'AES_GCM' ? 'Nonce' : 'IV'} (${ivLen} bytes): ${this.uint8ArrayToBase64(this.iv)}`)
      }

      const properties = this.getEncryptProperties(this.iv)
      const inData = this.stringToUint8Array(this.plainTextInput)

      this.addLog('初始化加密会话...')
      const initOptions: huks.HuksOptions = {
        properties: properties,
        inData: new Uint8Array([])
      }

      const sessionInfo = await huks.initSession(this.getKeyAlias(), initOptions)
      this.currentHandle = sessionInfo.handle
      this.addLog(`会话句柄: ${this.currentHandle}`)

      this.addLog('执行加密...')
      const finishOptions: huks.HuksOptions = {
        inData: inData,
        properties: []
      }

      const result = await huks.finishSession(this.currentHandle, finishOptions)

      if (result.outData && result.outData.length > 0) {
        if (this.cipherMode === 'AES_GCM') {
          // GCM: HUKS 返回 outData = 密文 + AE_TAG(16字节)，需要分离
          const tagLen = 16
          if (result.outData.length > tagLen) {
            this.savedAeTag = result.outData.slice(result.outData.length - tagLen)
            const cipherOnly = result.outData.slice(0, result.outData.length - tagLen)
            this.cipherTextDisplay = this.uint8ArrayToBase64(cipherOnly)
            this.addLog(`GCM 密文: ${cipherOnly.length} bytes, AE_TAG: ${this.savedAeTag.length} bytes`)
          } else {
            this.cipherTextDisplay = this.uint8ArrayToBase64(result.outData)
            this.addLog('GCM 密文过短，无法提取 AE_TAG')
          }
        } else {
          this.cipherTextDisplay = this.uint8ArrayToBase64(result.outData)
        }

        this.decryptTextDisplay = ''
        this.keyValid = true
        this.resultMsg = '加密成功'
        this.addLog(`✅ 加密成功，密文长度: ${result.outData.length} bytes`)
      } else {
        this.addLog('❌ 加密成功但无输出数据')
        this.resultMsg = '加密失败：无输出数据'
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 加密失败: ${err.code} - ${err.message}`)
      this.resultMsg = `加密失败: ${err.code} - ${err.message}`
      this.keyValid = false
    } finally {
      this.isOperating = false
    }
  }

  // 解密数据
  private async decryptData() {
    if (!this.cipherTextDisplay) {
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.addLog('开始解密...')

    try {
      if (!this.keyValid) {
        this.resultMsg = '解密失败：密钥无效，请重新加密'
        return
      }

      if (this.savedIv.length === 0 && this.cipherMode.startsWith('AES')) {
        this.resultMsg = '解密失败：未找到加密数据'
        return
      }

      if (this.cipherMode === 'AES_GCM' && this.savedAeTag.length === 0) {
        this.resultMsg = '解密失败：GCM 需要 AE_TAG，请重新加密'
        return
      }

      const properties = this.getDecryptProperties(this.savedIv, this.savedAeTag)
      const cipherData = this.base64ToUint8Array(this.cipherTextDisplay)

      this.addLog('初始化解密会话...')
      this.addLog(`密钥别名: ${this.getKeyAlias()}`)
      this.addLog(`输入数据长度: ${cipherData.length} bytes`)

      const initOptions: huks.HuksOptions = {
        properties: properties,
        inData: new Uint8Array([])
      }

      const sessionInfo = await huks.initSession(this.getKeyAlias(), initOptions)
      this.currentHandle = sessionInfo.handle
      this.addLog(`会话句柄: ${this.currentHandle}`)

      this.addLog('执行解密...')
      // 所有模式统一使用 properties: []
      // GCM 的 AE_TAG 已在 initSession 中传递
      const finishOptions: huks.HuksOptions = {
        inData: cipherData,
        properties: []
      }

      const result = await huks.finishSession(this.currentHandle, finishOptions)

      if (result.outData && result.outData.length > 0) {
        this.decryptTextDisplay = this.uint8ArrayToString(result.outData)
        this.resultMsg = '解密成功'
        this.addLog(`✅ 解密成功: ${this.decryptTextDisplay}`)
      } else {
        this.addLog('❌ 解密成功但无输出数据')
        this.resultMsg = '解密失败：无输出数据'
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 解密失败: ${err.code} - ${err.message}`)
      this.resultMsg = `解密失败: ${err.code} - ${err.message}`
    } finally {
      this.isOperating = false
    }
  }

  // 修复：GCM 模式只使用 IV（不使用 NONCE），长度 16 字节
  private getEncryptProperties(iv: Uint8Array): Array<huks.HuksParam> {
    if (this.cipherMode === 'AES_CBC') {
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS7 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_CBC },
        { tag: huks.HuksTag.HUKS_TAG_IV, value: iv }
      ]
    } else if (this.cipherMode === 'AES_GCM') {
      // GCM 使用 HUKS_TAG_NONCE（12字节），不使用 HUKS_TAG_IV
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_NONE },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_GCM },
        { tag: huks.HuksTag.HUKS_TAG_NONCE, value: iv }
      ]
    } else if (this.cipherMode === 'RSA_OAEP') {
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_RSA_KEY_SIZE_2048 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_OAEP },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_ECB }
      ]
    }
    return []
  }

  // 修复：GCM 模式只使用 IV（不使用 NONCE）
  private getDecryptProperties(iv: Uint8Array, aeTag: Uint8Array): Array<huks.HuksParam> {
    if (this.cipherMode === 'AES_CBC') {
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS7 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_CBC },
        { tag: huks.HuksTag.HUKS_TAG_IV, value: iv }
      ]
    } else if (this.cipherMode === 'AES_GCM') {
      // GCM 解密：使用 HUKS_TAG_NONCE + HUKS_TAG_AE_TAG
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_128 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_NONE },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_GCM },
        { tag: huks.HuksTag.HUKS_TAG_NONCE, value: iv },
        { tag: huks.HuksTag.HUKS_TAG_AE_TAG, value: aeTag }
      ]
    } else if (this.cipherMode === 'RSA_OAEP') {
      return [
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_RSA_KEY_SIZE_2048 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_OAEP },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 },
        { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_ECB }
      ]
    }
    return []
  }

  private base64ToUint8Array(base64: string): Uint8Array {
    const base64Chars: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const bytes: number[] = []
    let decodeBuffer: number[] = []

    base64 = base64.replace(/\s/g, '')

    for (let i = 0; i < base64.length; i++) {
      const char = base64.charAt(i)
      const index = base64Chars.indexOf(char)
      if (index === -1) continue
      decodeBuffer.push(index)
    }

    for (let i = 0; i < decodeBuffer.length; i += 4) {
      const c1 = decodeBuffer[i]
      const c2 = decodeBuffer[i + 1]
      const c3 = decodeBuffer[i + 2]
      const c4 = decodeBuffer[i + 3]

      bytes.push((c1 << 2) | (c2 >> 4))

      if (c3 !== undefined) {
        bytes.push(((c2 & 15) << 4) | (c3 >> 2))
      }

      if (c4 !== undefined) {
        bytes.push(((c3 & 3) << 6) | c4)
      }
    }

    return new Uint8Array(bytes)
  }
}