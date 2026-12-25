/**
 * crypto-symmetric-encryption — 对称加解密场景
 * 使用 @kit.CryptoArchitectureKit 进行对称加解密
 * 元服务API: createCipher/initSync/updateSync/doFinalSync API 12+ 支持
 */
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { buffer } from '@kit.ArkTS'

@Entry
@ComponentV2
struct CryptoSymmetricEncryption {
  @Local resultText: string = '点击按钮执行加解密'
  @Local plaintext: string = 'Hello HarmonyOS Atomic Service'
  @Local ciphertext: string = '--'
  @Local decryptedText: string = '--'
  @Local selectedAlgo: string = 'AES128|GCM|NoPadding'
  @Local isProcessing: boolean = false
  @Local encryptionHistory: string[] = []

  // 支持的对称加密算法
  private algorithms: string[] = [
    'AES128|GCM|NoPadding',
    'AES128|CBC|PKCS7',
    'AES256|GCM|NoPadding',
    'AES256|CBC|PKCS7',
    '3DES192|CBC|PKCS7',
    'SM4_128|CBC|PKCS7'
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 对称加解密')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createCipher() / initSync() / updateSync() / doFinalSync()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('操作结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.isProcessing ? '处理中...' : this.resultText)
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
            Text('密文(HEX): ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.ciphertext)
                .fontSize(10)
                .fontFamily('monospace')
                .copyOption(CopyOptions.LocalDevice)
            }
            .layoutWeight(1)
            .align(Alignment.Start)
          }
          .width('100%')
          .alignItems(VerticalAlign.Top)
          Row() {
            Text('解密结果: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.decryptedText)
              .fontSize(12)
              .fontFamily('monospace')
              .copyOption(CopyOptions.LocalDevice)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 明文输入
        Text('明文内容')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextInput({ text: this.plaintext, placeholder: '输入要加密的明文' })
          .width('90%')
          .onChange((value: string) => {
            this.plaintext = value
          })

        // 算法选择
        Text('加密算法')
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
          Button('加密并解密')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isProcessing)
            .onClick(() => this.doEncryptDecrypt())
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.encryptionHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.encryptionHistory.length > 0) {
          Text('操作历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.encryptionHistory, (item: string) => {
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
          Text('2. GCM 模式需要保存 IV 和 authTag 用于解密')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. CBC 模式需要保存 IV，且必须使用不同的 IV')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 建议使用 AES-256-GCM 获得更好的安全性和性能')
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
          Text('// 创建密钥生成器并生成密钥')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let symKeyGenerator = cryptoFramework.createSymKeyGenerator("AES128")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let symKey = symKeyGenerator.generateSymKeySync()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 创建 Cipher 对象')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let cipher = cryptoFramework.createCipher("AES128|GCM|NoPadding")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 初始化并加密')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('cipher.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, gcmParams)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let result = cipher.doFinalSync({ data: plaintextBlob })')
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

  private doEncryptDecrypt(): void {
    if (!this.plaintext) {
      this.resultText = '请输入明文内容'
      return
    }
    this.isProcessing = true
    this.resultText = '处理中...'
    this.ciphertext = '--'
    this.decryptedText = '--'

    try {
      // 解析算法参数
      let algoParts = this.selectedAlgo.split('|')
      let keyAlgo = algoParts[0]
      let mode = algoParts[1]
      let padding = algoParts[2]

      // 生成密钥
      let symKeyGenerator = cryptoFramework.createSymKeyGenerator(keyAlgo)
      let symKey = symKeyGenerator.generateSymKeySync()

      // 创建随机数生成器生成 IV
      let rand = cryptoFramework.createRandom()
      let ivLen = mode === 'GCM' ? 12 : 16
      let ivBlob = rand.generateRandomSync(ivLen)

      // 加密
      let cipherEncrypt = cryptoFramework.createCipher(this.selectedAlgo)
      let plainBytes = new Uint8Array(buffer.from(this.plaintext, 'utf-8').buffer)

      if (mode === 'GCM') {
        let encryptParams: cryptoFramework.GcmParamsSpec = {
          algName: 'GcmParamsSpec',
          iv: ivBlob,
          aad: { data: new Uint8Array([0x01, 0x02, 0x03]) },
          authTag: { data: new Uint8Array(16) }
        }
        cipherEncrypt.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, encryptParams)
        let encryptResult = cipherEncrypt.doFinalSync({ data: plainBytes })

        let hexCiphertext = this.uint8ArrayToHex(encryptResult.data)
        this.ciphertext = hexCiphertext

        // 解密
        let authTagLen = 16
        let authTag = encryptResult.data.slice(encryptResult.data.length - authTagLen)
        let ciphertextOnly = encryptResult.data.slice(0, encryptResult.data.length - authTagLen)

        let cipherDecrypt = cryptoFramework.createCipher(this.selectedAlgo)
        let decryptParams: cryptoFramework.GcmParamsSpec = {
          algName: 'GcmParamsSpec',
          iv: ivBlob,
          aad: { data: new Uint8Array([0x01, 0x02, 0x03]) },
          authTag: { data: authTag }
        }
        cipherDecrypt.initSync(cryptoFramework.CryptoMode.DECRYPT_MODE, symKey, decryptParams)
        let decryptResult = cipherDecrypt.doFinalSync({ data: ciphertextOnly })
        this.decryptedText = buffer.from(decryptResult.data.buffer).toString('utf-8')
      } else {
        let encryptParams: cryptoFramework.IvParamsSpec = {
          algName: 'IvParamsSpec',
          iv: ivBlob
        }
        cipherEncrypt.initSync(cryptoFramework.CryptoMode.ENCRYPT_MODE, symKey, encryptParams)
        let encryptResult = cipherEncrypt.doFinalSync({ data: plainBytes })

        let hexCiphertext = this.uint8ArrayToHex(encryptResult.data)
        this.ciphertext = hexCiphertext

        // 解密
        let cipherDecrypt = cryptoFramework.createCipher(this.selectedAlgo)
        let decryptParams: cryptoFramework.IvParamsSpec = {
          algName: 'IvParamsSpec',
          iv: ivBlob
        }
        cipherDecrypt.initSync(cryptoFramework.CryptoMode.DECRYPT_MODE, symKey, decryptParams)
        let decryptResult = cipherDecrypt.doFinalSync(encryptResult)
        this.decryptedText = buffer.from(decryptResult.data.buffer).toString('utf-8')
      }

      this.resultText = '加解密操作成功'

      let timestamp = new Date().toLocaleTimeString()
      this.encryptionHistory.unshift(`[${timestamp}] ${this.selectedAlgo}: ${this.ciphertext.substring(0, 32)}...`)
      if (this.encryptionHistory.length > 10) {
        this.encryptionHistory.pop()
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `操作失败: [${err.code}] ${err.message}`
      this.ciphertext = '--'
    } finally {
      this.isProcessing = false
    }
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