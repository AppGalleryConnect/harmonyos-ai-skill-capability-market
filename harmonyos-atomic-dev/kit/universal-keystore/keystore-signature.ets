/**
 * 签名验签场景 - 演示使用 HUKS 进行 RSA 和 ECDSA 签名验签
 * Universal Keystore Kit 支持 API 12+ 元服务
 */
import { huks } from '@kit.UniversalKeystoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { util } from '@kit.ArkTS';

@Entry
@ComponentV2
struct KeystoreSignature {
  @Local signAlgorithm: string = 'RSA_PKCS1'
  @Local dataToSign: string = 'Hello HarmonyOS - Signed Message'
  @Local signatureDisplay: string = ''
  @Local verifyResult: string = ''
  @Local resultMsg: string = ''
  @Local operationLog: string[] = []
  @Local isSigning: boolean = false

  private keyAlias: string = 'atomic_sign_key_001'
  private currentHandle: number = 0

  private signAlgorithms: string[] = ['RSA_PKCS1', 'RSA_PSS', 'ECDSA', 'SM2']

  build() {
    Column() {
      // 标题区域
      Column() {
        Text('签名验签')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
        Text('使用 HUKS 进行 RSA/ECDSA 签名验签')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ top: 4 })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .alignItems(HorizontalAlign.Start)

      Divider().color('#F0F0F0')

      // 算法选择
      Column({ space: 8 }) {
        Text('签名算法')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
        Row({ space: 8 }) {
          ForEach(this.signAlgorithms, (algo: string) => {
            Text(algo)
              .fontSize(13)
              .fontColor(this.signAlgorithm === algo ? '#FFFFFF' : '#333333')
              .backgroundColor(this.signAlgorithm === algo ? '#007DFF' : '#F5F5F5')
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(4)
              .onClick(() => {
                this.signAlgorithm = algo
              })
          })
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      // 输入区域
      Column({ space: 12 }) {
        // 待签名数据
        Column({ space: 6 }) {
          Text('待签名数据')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          TextArea({ text: this.dataToSign, placeholder: '输入要签名的数据' })
            .width('100%')
            .height(60)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
            .onChange((value: string) => {
              this.dataToSign = value
            })
        }

        // 签名结果显示
        Column({ space: 6 }) {
          Text('签名结果 (Base64)')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.signatureDisplay || '等待签名...')
            .fontSize(12)
            .fontColor(this.signatureDisplay ? '#333333' : '#999999')
            .width('100%')
            .padding(12)
            .backgroundColor('#F9F9F9')
            .borderRadius(4)
            .maxLines(4)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }

        // 验签结果显示
        Column({ space: 6 }) {
          Text('验签结果')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.verifyResult || '等待验签...')
            .fontSize(13)
            .fontColor(this.verifyResult === '验签通过 ✓' ? '#00C853' :
              this.verifyResult === '验签失败 ✗' ? '#D50000' : '#999999')
            .width('100%')
            .padding(12)
            .backgroundColor(this.verifyResult === '验签通过 ✓' ? '#E8F5E9' :
              this.verifyResult === '验签失败 ✗' ? '#FFEBEE' : '#F9F9F9')
            .borderRadius(4)
        }
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      // 操作按钮
      Row({ space: 12 }) {
        Button(this.isSigning ? '操作中...' : '生成密钥并签名')
          .layoutWeight(1)
          .height(44)
          .backgroundColor(this.isSigning ? '#CCCCCC' : '#007DFF')
          .fontSize(14)
          .fontColor('#FFFFFF')
          .borderRadius(8)
          .enabled(!this.isSigning)
          .onClick(() => {
            this.signData()
          })

        Button('验签')
          .layoutWeight(1)
          .height(44)
          .backgroundColor(this.isSigning ? '#CCCCCC' : '#FF9800')
          .fontSize(14)
          .fontColor('#FFFFFF')
          .borderRadius(8)
          .enabled(!this.isSigning && this.signatureDisplay !== '')
          .onClick(() => {
            this.verifySignature()
          })
      }
      .width('calc(100% - 32px)')
      .margin({ left: 16, right: 16 })

      // 结果展示区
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
          this.apiItem('huks.initSession()', '初始化签名/验签会话')
          this.apiItem('huks.finishSession()', '完成签名/验签操作')
          this.apiItem('HUKS_KEY_PURPOSE_SIGN', '指定密钥用于签名')
          this.apiItem('HUKS_KEY_PURPOSE_VERIFY', '指定密钥用于验签')
          this.apiItem('HUKS_TAG_DIGEST', '指定摘要算法 (SHA256/SM3)')
          this.apiItem('HuksKeyPadding', '指定填充模式 (PKCS1_V1_5/PSS)')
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

  // 字符串转 Uint8Array
  private stringToUint8Array(str: string): Uint8Array {
    const arr: number[] = new Array()
    for (let i = 0, j = str.length; i < j; ++i) {
      arr.push(str.charCodeAt(i))
    }
    return new Uint8Array(arr)
  }

  // Uint8Array 转 Base64
  private uint8ArrayToBase64(arr: Uint8Array): string {
    const base64Helper = new util.Base64Helper()
    return base64Helper.encodeToStringSync(arr)
  }

  // Base64 转 Uint8Array
  private base64ToUint8Array(base64: string): Uint8Array {
    const base64Helper = new util.Base64Helper()
    return base64Helper.decodeSync(base64)
  }

  // 添加日志
  private addLog(message: string) {
    const time = new Date().toLocaleTimeString()
    this.operationLog.push(`[${time}] ${message}`)
  }

  // 删除已存在的密钥
  private async deleteExistingKey(): Promise<void> {
    try {
      const emptyOptions: huks.HuksOptions = {
        properties: []
      }
      await huks.deleteKeyItem(this.keyAlias, emptyOptions)
      this.addLog('已删除旧密钥')
    } catch (e) {
      // 密钥不存在时忽略
    }
  }

  // 生成签名密钥
  private async generateSignKey(): Promise<void> {
    await this.deleteExistingKey()

    const properties: huks.HuksParam[] = []

    if (this.signAlgorithm.startsWith('RSA')) {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_RSA_KEY_SIZE_2048 },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )

      if (this.signAlgorithm === 'RSA_PKCS1') {
        properties.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS1_V1_5 })
      } else if (this.signAlgorithm === 'RSA_PSS') {
        properties.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PSS })
      }
    } else if (this.signAlgorithm === 'ECDSA') {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_ECC },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_ECC_KEY_SIZE_256 },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
    } else if (this.signAlgorithm === 'SM2') {
      properties.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_SM2 },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_SM2_KEY_SIZE_256 },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SM3 }
      )
    }

    const options: huks.HuksOptions = {
      properties: properties
    }

    await huks.generateKeyItem(this.keyAlias, options)
    this.addLog(`✅ 生成 ${this.signAlgorithm} 密钥成功`)
  }

  // 获取签名属性
  private getSignProperties(): Array<huks.HuksParam> {
    const props: Array<huks.HuksParam> = []

    if (this.signAlgorithm.startsWith('RSA')) {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
      if (this.signAlgorithm === 'RSA_PKCS1') {
        props.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS1_V1_5 })
      } else if (this.signAlgorithm === 'RSA_PSS') {
        props.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PSS })
      }
    } else if (this.signAlgorithm === 'ECDSA') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_ECC },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
    } else if (this.signAlgorithm === 'SM2') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_SM2 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SM3 }
      )
    }

    return props
  }

  // 获取验签属性
  private getVerifyProperties(): Array<huks.HuksParam> {
    const props: Array<huks.HuksParam> = []

    if (this.signAlgorithm.startsWith('RSA')) {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
      if (this.signAlgorithm === 'RSA_PKCS1') {
        props.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS1_V1_5 })
      } else if (this.signAlgorithm === 'RSA_PSS') {
        props.push({ tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PSS })
      }
    } else if (this.signAlgorithm === 'ECDSA') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_ECC },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
    } else if (this.signAlgorithm === 'SM2') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_SM2 },
        { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SM3 }
      )
    }

    return props
  }

  // 签名数据
  private async signData() {
    if (!this.dataToSign.trim()) {
      this.resultMsg = '请输入要签名的数据'
      return
    }

    this.isSigning = true
    this.resultMsg = ''
    this.operationLog = []
    this.verifyResult = ''

    try {
      // 生成密钥
      this.addLog('生成签名密钥...')
      await this.generateSignKey()

      // 获取签名属性
      const properties = this.getSignProperties()
      const inData = this.stringToUint8Array(this.dataToSign)

      this.addLog('初始化签名会话...')
      const signOptions: huks.HuksOptions = {
        properties: properties,
        inData: inData
      }

      const sessionInfo = await huks.initSession(this.keyAlias, signOptions)
      this.currentHandle = sessionInfo.handle

      this.addLog('执行签名...')
      const result = await huks.finishSession(this.currentHandle, signOptions)

      if (result.outData) {
        this.signatureDisplay = this.uint8ArrayToBase64(result.outData)
        this.resultMsg = '签名成功'

        this.addLog(`✅ 签名成功，签名长度: ${result.outData.length} bytes`)
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 签名失败: ${err.code} - ${err.message}`)
      this.resultMsg = `签名失败: ${err.code} - ${err.message}`
    } finally {
      this.isSigning = false
    }
  }

  // 验证签名
  private async verifySignature() {
    if (!this.signatureDisplay) {
      return
    }

    this.isSigning = true
    this.resultMsg = ''
    this.addLog('开始验签...')

    try {
      // 获取验签属性
      const properties = this.getVerifyProperties()

      // 准备数据
      const data = this.stringToUint8Array(this.dataToSign)
      const signature = this.base64ToUint8Array(this.signatureDisplay)

      this.addLog('初始化验签会话...')
      const verifyOptions: huks.HuksOptions = {
        properties: properties,
        inData: data
      }

      const sessionInfo = await huks.initSession(this.keyAlias, verifyOptions)
      this.currentHandle = sessionInfo.handle

      this.addLog('传入待验签数据...')
      await huks.updateSession(this.currentHandle, verifyOptions)

      this.addLog('执行验签...')
      verifyOptions.inData = signature
      const result = await huks.finishSession(this.currentHandle, verifyOptions)

      // HUKS 验签成功时返回空结果，失败会抛出异常
      this.verifyResult = '验签通过 ✓'
      this.resultMsg = '验签成功'

      this.addLog(`✅ 验签通过`)
    } catch (error) {
      const err = error as BusinessError
      this.verifyResult = '验签失败 ✗'
      this.resultMsg = `验签失败: ${err.code}`
      this.addLog(`❌ 验签失败: ${err.code}`)
    } finally {
      this.isSigning = false
    }
  }
}