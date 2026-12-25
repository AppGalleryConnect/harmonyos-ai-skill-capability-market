/**
 * HMAC 和密钥派生场景 - 演示使用 HUKS 进行 HMAC 计算和使用 cryptoFramework 进行密钥派生
 * Universal Keystore Kit / CryptoArchitectureKit 支持 API 12+ 元服务
 */
import { huks } from '@kit.UniversalKeystoreKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG = '[KDF_DEBUG]'

@Entry
@ComponentV2
struct KeystoreHmac {
  @Local operationType: string = 'HMAC'
  @Local hmacAlgorithm: string = 'HMAC_SHA256'
  @Local deriveAlgorithm: string = 'PBKDF2'
  @Local inputData: string = 'Hello HarmonyOS - HMAC Data'
  @Local password: string = 'my_password'
  @Local salt: string = 'salt_value'
  @Local iterations: number = 1000
  @Local resultDisplay: string = ''
  @Local resultMsg: string = ''
  @Local operationLog: string[] = []
  @Local isOperating: boolean = false

  private keyAlias: string = 'atomic_hmac_key_001'
  private deriveKeyAlias: string = 'atomic_derive_key_001'
  private currentHandle: number = 0

  private operationTypes: string[] = ['HMAC', '密钥派生']
  private hmacAlgorithms: string[] = ['HMAC_SHA256', 'HMAC_SHA384', 'HMAC_SHA512']
  private deriveAlgorithms: string[] = ['PBKDF2', 'HKDF256']

  build() {
    Column() {
      // 标题区域
      Column() {
        Text('HMAC 和密钥派生')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
        Text('使用 HUKS 进行 HMAC 计算和密钥派生')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ top: 4 })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .alignItems(HorizontalAlign.Start)

      Divider().color('#F0F0F0')

      // 操作类型选择
      Column({ space: 8 }) {
        Text('操作类型')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        Row({ space: 8 }) {
          ForEach(this.operationTypes, (type: string) => {
            Text(type)
              .fontSize(13)
              .fontColor(this.operationType === type ? '#FFFFFF' : '#333333')
              .backgroundColor(this.operationType === type ? '#007DFF' : '#F5F5F5')
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(4)
              .onClick(() => {
                this.operationType = type
                this.clearResults()
              })
          })
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      if (this.operationType === 'HMAC') {
        // HMAC 配置
        this.hmacConfigSection()
      } else {
        // 密钥派生配置
        this.deriveConfigSection()
      }

      // 操作按钮
      Button(this.isOperating ? '操作中...' : '执行操作')
        .width('calc(100% - 32px)')
        .height(44)
        .backgroundColor(this.isOperating ? '#CCCCCC' : '#007DFF')
        .fontSize(16)
        .fontColor('#FFFFFF')
        .borderRadius(8)
        .margin({ left: 16, right: 16 })
        .enabled(!this.isOperating)
        .onClick(() => {
          if (this.operationType === 'HMAC') {
            this.computeHMAC()
          } else {
            this.deriveKey()
          }
        })

      // 结果展示区
      if (this.resultDisplay) {
        Column({ space: 8 }) {
          Text(this.operationType === 'HMAC' ? 'HMAC 结果' : '派生密钥')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.resultDisplay)
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
            .backgroundColor('#F9F9F9')
            .borderRadius(4)
            .maxLines(4)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .padding(16)
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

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

      // 操作日志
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

      // API 说明区
      Column({ space: 8 }) {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
          .width('100%')

        Column({ space: 6 }) {
          this.apiItem('cryptoFramework.createKdf()', '创建密钥派生对象')
          this.apiItem('Kdf.generateSecret()', '执行 PBKDF2/HKDF 密钥派生')
          this.apiItem('huks.finishSession()', '完成 HMAC 计算/密钥派生')
          this.apiItem('HUKS_KEY_PURPOSE_MAC', '指定密钥用于 HMAC')
          this.apiItem('HUKS_KEY_PURPOSE_DERIVE', '指定密钥用于派生')
          this.apiItem('HUKS_TAG_DIGEST', '指定摘要算法 (SHA256/SM3)')
          this.apiItem('HUKS_TAG_DERIVE_KEY_SIZE', '指定派生密钥大小')
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      // 底部留白
      Blank()
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }

  @Builder
  hmacConfigSection() {
    Column({ space: 12 }) {
      // 算法选择
      Column({ space: 6 }) {
        Text('HMAC 算法')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        Row({ space: 8 }) {
          ForEach(this.hmacAlgorithms, (algo: string) => {
            Text(algo.replace('HMAC_', ''))
              .fontSize(13)
              .fontColor(this.hmacAlgorithm === algo ? '#FFFFFF' : '#333333')
              .backgroundColor(this.hmacAlgorithm === algo ? '#007DFF' : '#F5F5F5')
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(4)
              .onClick(() => {
                this.hmacAlgorithm = algo
              })
          })
        }
      }

      // 数据输入
      Column({ space: 6 }) {
        Text('输入数据')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        TextArea({ text: this.inputData, placeholder: '输入要计算 HMAC 的数据' })
          .width('100%')
          .height(60)
          .backgroundColor('#F5F5F5')
          .borderRadius(4)
          .onChange((value: string) => {
            this.inputData = value
          })
      }
    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  deriveConfigSection() {
    Column({ space: 12 }) {
      // 派生算法选择
      Column({ space: 6 }) {
        Text('派生算法')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        Row({ space: 8 }) {
          ForEach(this.deriveAlgorithms, (algo: string) => {
            Text(algo)
              .fontSize(13)
              .fontColor(this.deriveAlgorithm === algo ? '#FFFFFF' : '#333333')
              .backgroundColor(this.deriveAlgorithm === algo ? '#007DFF' : '#F5F5F5')
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(4)
              .onClick(() => {
                this.deriveAlgorithm = algo
              })
          })
        }
      }

      // 密码输入
      Column({ space: 6 }) {
        Text('密码 (用于生成主密钥)')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        TextInput({ text: this.password, placeholder: '输入密码' })
          .width('100%')
          .height(40)
          .backgroundColor('#F5F5F5')
          .borderRadius(4)
          .type(InputType.Password)
          .onChange((value: string) => {
            this.password = value
          })
      }

      // 盐值输入
      Column({ space: 6 }) {
        Text('盐值 (Salt)')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        TextInput({ text: this.salt, placeholder: '输入盐值' })
          .width('100%')
          .height(40)
          .backgroundColor('#F5F5F5')
          .borderRadius(4)
          .onChange((value: string) => {
            this.salt = value
          })
      }

      // 迭代次数
      Column({ space: 6 }) {
        Row() {
          Text('迭代次数')
            .fontSize(14)
            .fontColor('#333333')
          Blank()
          Text(`${this.iterations}`)
            .fontSize(14)
            .fontColor('#007DFF')
        }
        .width('100%')
        Slider({
          value: this.iterations,
          min: 100,
          max: 10000,
          step: 100,
          style: SliderStyle.OutSet
        })
          .width('100%')
          .blockColor('#007DFF')
          .trackColor('#E0E0E0')
          .selectedColor('#007DFF')
          .onChange((value: number) => {
            this.iterations = Math.floor(value)
          })
      }
    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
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

  // 清空结果
  private clearResults() {
    this.resultDisplay = ''
    this.resultMsg = ''
    this.operationLog = []
  }

  // 字符串转 Uint8Array
  private stringToUint8Array(str: string): Uint8Array {
    const arr: number[] = new Array()
    for (let i = 0, j = str.length; i < j; ++i) {
      arr.push(str.charCodeAt(i))
    }
    return new Uint8Array(arr)
  }

  // Uint8Array 转 Hex 字符串
  private uint8ArrayToHex(arr: Uint8Array): string {
    let hex = ''
    for (let i = 0; i < arr.length; i++) {
      const byte = arr[i]
      hex += (byte >>> 4).toString(16).toUpperCase()
      hex += (byte & 0xF).toString(16).toUpperCase()
    }
    return hex
  }

  // 添加日志
  private addLog(message: string) {
    const time = new Date().toLocaleTimeString()
    this.operationLog.push(`[${time}] ${message}`)
  }

  // 生成 HMAC 密钥
  private async generateHmacKey(): Promise<void> {
    const properties: huks.HuksParam[] = [
      { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_HMAC },
      { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
      { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_MAC }
    ]

    if (this.hmacAlgorithm === 'HMAC_SHA256') {
      properties.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 })
    } else if (this.hmacAlgorithm === 'HMAC_SHA384') {
      properties.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA384 })
    } else if (this.hmacAlgorithm === 'HMAC_SHA512') {
      properties.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA512 })
    }

    const options: huks.HuksOptions = {
      properties: properties,
      inData: new Uint8Array([])
    }

    await huks.generateKeyItem(this.keyAlias, options)
    this.addLog(`✅ 生成 HMAC 密钥成功`)
  }

  // 获取 HMAC 属性
  private getHmacProperties(): Array<huks.HuksParam> {
    const props: Array<huks.HuksParam> = [
      { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_HMAC },
      { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_MAC }
    ]

    if (this.hmacAlgorithm === 'HMAC_SHA256') {
      props.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 })
    } else if (this.hmacAlgorithm === 'HMAC_SHA384') {
      props.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA384 })
    } else if (this.hmacAlgorithm === 'HMAC_SHA512') {
      props.push({ tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA512 })
    }

    return props
  }

  // 计算 HMAC
  private async computeHMAC() {
    if (!this.inputData.trim()) {
      this.resultMsg = '请输入要计算 HMAC 的数据'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.operationLog = []

    try {
      // 生成 HMAC 密钥
      this.addLog('生成 HMAC 密钥...')
      await this.generateHmacKey()

      // 获取 HMAC 属性
      const properties = this.getHmacProperties()
      const inData = this.stringToUint8Array(this.inputData)

      this.addLog('初始化 HMAC 会话...')
      const initOptions: huks.HuksOptions = {
        properties: properties,
        inData: new Uint8Array([])
      }

      const sessionInfo = await huks.initSession(this.keyAlias, initOptions)
      this.currentHandle = sessionInfo.handle

      this.addLog('计算 HMAC...')
      const finishOptions: huks.HuksOptions = {
        properties: properties,
        inData: inData
      }

      const result = await huks.finishSession(this.currentHandle, finishOptions)

      if (result.outData) {
        this.resultDisplay = this.uint8ArrayToHex(result.outData)
        this.resultMsg = 'HMAC 计算成功'

        this.addLog(`✅ HMAC 计算成功，结果长度: ${result.outData.length} bytes`)
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ HMAC 计算失败: ${err.code}`)
      this.resultMsg = `计算失败: ${err.code} - ${err.message}`
    } finally {
      this.isOperating = false
    }
  }

  // 密钥派生（使用 cryptoFramework）
  private async deriveKey() {
    if (!this.password.trim() || !this.salt.trim()) {
      this.resultMsg = '请输入密码和盐值'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.operationLog = []

    try {
      if (this.deriveAlgorithm === 'PBKDF2') {
        this.addLog('[步骤1] 创建 PBKDF2 派生对象...')
        const kdf = cryptoFramework.createKdf('PBKDF2|SHA256')

        this.addLog('[步骤2] 执行 PBKDF2 密钥派生...')
        const spec: cryptoFramework.PBKDF2Spec = {
          algName: 'PBKDF2',
          password: this.password,
          salt: this.stringToUint8Array(this.salt),
          iterations: this.iterations,
          keySize: 32
        }

        const result = kdf.generateSecretSync(spec)
        this.resultDisplay = this.uint8ArrayToHex(result.data)
        this.resultMsg = 'PBKDF2 密钥派生成功'
        this.addLog(`✅ PBKDF2 派生成功，派生密钥长度: ${result.data.length} bytes`)
      } else {
        this.addLog('[步骤1] 创建 HKDF 派生对象...')
        const kdf = cryptoFramework.createKdf('HKDF|SHA256')

        this.addLog('[步骤2] 执行 HKDF 密钥派生...')
        const spec: cryptoFramework.HKDFSpec = {
          algName: 'HKDF',
          key: this.password,
          salt: this.stringToUint8Array(this.salt),
          info: this.stringToUint8Array(''),
          keySize: 32
        }

        const result = kdf.generateSecretSync(spec)
        this.resultDisplay = this.uint8ArrayToHex(result.data)
        this.resultMsg = 'HKDF 密钥派生成功'
        this.addLog(`✅ HKDF 派生成功，派生密钥长度: ${result.data.length} bytes`)
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 密钥派生失败: ${err.code} - ${err.message}`)
      this.resultMsg = `派生失败: ${err.code} - ${err.message}`
    } finally {
      this.isOperating = false
    }
  }
}
