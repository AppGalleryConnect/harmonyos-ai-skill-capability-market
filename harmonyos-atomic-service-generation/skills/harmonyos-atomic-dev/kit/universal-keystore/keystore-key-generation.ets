/**
 * 密钥生成场景 - 演示如何使用 HUKS 生成 AES、RSA、SM2 密钥
 * Universal Keystore Kit 支持 API 12+ 元服务
 */
import { huks } from '@kit.UniversalKeystoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';

interface KeySizesType {
  AES: number[];
  RSA: number[];
  SM2: number[];
  ECC: number[];
}

@Entry
@ComponentV2
struct KeystoreKeyGeneration {
  @Local keyType: string = 'AES'
  @Local keySize: number = 128
  @Local aliasInput: string = 'atomic_key_001'
  @Local resultMsg: string = ''
  @Local operationLog: string[] = []
  @Local isGenerating: boolean = false

  private keyTypes: string[] = ['AES', 'RSA', 'SM2', 'ECC']
  private keySizes: KeySizesType = {
    'AES': [128, 192, 256],
    'RSA': [2048, 3072, 4096],
    'SM2': [256],
    'ECC': [224, 256, 384, 521]
  }

  // 获取密钥生成属性
  private getGenerateProperties(): Array<huks.HuksParam> {
    const props: Array<huks.HuksParam> = []

    if (this.keyType === 'AES') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: this.keySize },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT
        }
      )
    } else if (this.keyType === 'RSA') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_RSA },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: this.keySize },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_PKCS1_V1_5 },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
    } else if (this.keyType === 'SM2') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_SM2 },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: this.keySize },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SM3 }
      )
    } else if (this.keyType === 'ECC') {
      props.push(
        { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_ECC },
        { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: this.keySize },
        {
          tag: huks.HuksTag.HUKS_TAG_PURPOSE,
          value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_SIGN | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_VERIFY
        },
        { tag: huks.HuksTag.HUKS_TAG_DIGEST, value: huks.HuksKeyDigest.HUKS_DIGEST_SHA256 }
      )
    }

    return props
  }

  // 生成密钥
  private async generateKey() {
    if (!this.aliasInput.trim()) {
      this.resultMsg = '请输入密钥别名'
      return
    }

    this.isGenerating = true
    this.resultMsg = ''
    this.operationLog = []

    const startTime = Date.now()
    const keyAlias = this.aliasInput.trim()

    this.addLog(`开始生成 ${this.keyType}-${this.keySize} 密钥...`)

    try {
      // 注意：isKeyItemExist 在元服务中可能不支持，直接尝试生成
      const properties = this.getGenerateProperties()
      const options: huks.HuksOptions = {
        properties: properties,
        inData: new Uint8Array([])
      }

      await huks.generateKeyItem(keyAlias, options)
      const elapsedTime = Date.now() - startTime

      this.addLog(`✅ 密钥生成成功`)
      this.addLog(`别名: ${keyAlias}`)
      this.addLog(`算法: ${this.keyType}, 大小: ${this.keySize} bits`)
      this.addLog(`耗时: ${elapsedTime} ms`)

      this.resultMsg = `成功生成密钥: ${keyAlias} (${this.keyType}-${this.keySize})`
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 密钥生成失败`)
      this.addLog(`错误码: ${err.code}`)
      this.addLog(`错误信息: ${err.message}`)
      this.resultMsg = `生成失败: ${err.code} - ${err.message}`
    } finally {
      this.isGenerating = false
    }
  }

  // 添加日志
  private addLog(message: string) {
    const time = new Date().toLocaleTimeString()
    this.operationLog.push(`[${time}] ${message}`)
  }

  build() {
    Column() {
      // 标题区域
      Column() {
        Text('密钥生成')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
        Text('使用 HUKS 生成 AES/RSA/SM2/ECC 密钥')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ top: 4 })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .alignItems(HorizontalAlign.Start)

      Divider().color('#F0F0F0')

      // 参数控制区
      Column({ space: 12 }) {
        // 密钥类型选择
        Column({ space: 6 }) {
          Text('密钥类型')
            .fontSize(14)
            .fontColor('#333333')
          Row({ space: 8 }) {
            ForEach(this.keyTypes, (type: string) => {
              Text(type)
                .fontSize(14)
                .fontColor(this.keyType === type ? '#FFFFFF' : '#333333')
                .backgroundColor(this.keyType === type ? '#007DFF' : '#F5F5F5')
                .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                .borderRadius(4)
                .onClick(() => {
                  this.keyType = type
                  if (type === 'AES') {
                    this.keySize = 128
                  } else if (type === 'RSA') {
                    this.keySize = 2048
                  } else if (type === 'SM2') {
                    this.keySize = 256
                  } else if (type === 'ECC') {
                    this.keySize = 256
                  }
                })
            })
          }
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')

        // 密钥大小选择
        Column({ space: 6 }) {
          Text('密钥大小 (bits)')
            .fontSize(14)
            .fontColor('#333333')
          Row({ space: 8 }) {
            if (this.keyType === 'AES') {
              ForEach([128, 192, 256], (size: number) => {
                Text(`${size}`)
                  .fontSize(14)
                  .fontColor(this.keySize === size ? '#FFFFFF' : '#333333')
                  .backgroundColor(this.keySize === size ? '#007DFF' : '#F5F5F5')
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(4)
                  .onClick(() => {
                    this.keySize = size
                  })
              })
            } else if (this.keyType === 'RSA') {
              ForEach([2048, 3072, 4096], (size: number) => {
                Text(`${size}`)
                  .fontSize(14)
                  .fontColor(this.keySize === size ? '#FFFFFF' : '#333333')
                  .backgroundColor(this.keySize === size ? '#007DFF' : '#F5F5F5')
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(4)
                  .onClick(() => {
                    this.keySize = size
                  })
              })
            } else if (this.keyType === 'SM2') {
              ForEach([256], (size: number) => {
                Text(`${size}`)
                  .fontSize(14)
                  .fontColor(this.keySize === size ? '#FFFFFF' : '#333333')
                  .backgroundColor(this.keySize === size ? '#007DFF' : '#F5F5F5')
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(4)
                  .onClick(() => {
                    this.keySize = size
                  })
              })
            } else if (this.keyType === 'ECC') {
              ForEach([224, 256, 384, 521], (size: number) => {
                Text(`${size}`)
                  .fontSize(14)
                  .fontColor(this.keySize === size ? '#FFFFFF' : '#333333')
                  .backgroundColor(this.keySize === size ? '#007DFF' : '#F5F5F5')
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(4)
                  .onClick(() => {
                    this.keySize = size
                  })
              })
            }
          }
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')

        // 密钥别名输入
        Column({ space: 6 }) {
          Text('密钥别名')
            .fontSize(14)
            .fontColor('#333333')
          TextInput({ text: this.aliasInput, placeholder: '输入密钥别名' })
            .width('100%')
            .height(40)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
            .onChange((value: string) => {
              this.aliasInput = value
            })
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')
      }
      .padding(16)
      .alignItems(HorizontalAlign.Start)

      // 操作按钮
      Button(this.isGenerating ? '生成中...' : '生成密钥')
        .width('calc(100% - 32px)')
        .height(44)
        .backgroundColor(this.isGenerating ? '#CCCCCC' : '#007DFF')
        .fontSize(16)
        .fontColor('#FFFFFF')
        .borderRadius(8)
        .margin({ left: 16, right: 16 })
        .enabled(!this.isGenerating)
        .onClick(() => {
          this.generateKey()
        })

      // 结果展示区
      if (this.resultMsg) {
        Column() {
          Text('操作结果')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.resultMsg)
            .fontSize(13)
            .fontColor(this.resultMsg.startsWith('成功') ? '#00C853' : '#D50000')
            .width('100%')
            .padding(12)
            .backgroundColor(this.resultMsg.startsWith('成功') ? '#E8F5E9' : '#FFEBEE')
            .borderRadius(4)
            .margin({ top: 8 })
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
          .constraintSize({ maxHeight: 200 })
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
          this.apiItem('huks.generateKeyItem()', '生成密钥，支持 AES/RSA/SM2/ECC')
          this.apiItem('HUKS_TAG_ALGORITHM', '指定密钥算法类型')
          this.apiItem('HUKS_TAG_KEY_SIZE', '指定密钥大小')
          this.apiItem('HUKS_TAG_PURPOSE', '指定密钥用途')
          this.apiItem('HuksKeyPadding', '指定填充模式')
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
}