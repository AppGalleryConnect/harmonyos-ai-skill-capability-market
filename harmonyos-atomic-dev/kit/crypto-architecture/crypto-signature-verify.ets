/**
 * crypto-signature-verify — 签名验签场景
 * 使用 @kit.CryptoArchitectureKit 进行数字签名和验签
 * 元服务API: createSign/createVerify/initSync/updateSync/signSync/verifySync API 12+ 支持
 */
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { buffer } from '@kit.ArkTS'

@Entry
@ComponentV2
struct CryptoSignatureVerify {
  @Local resultText: string = '点击按钮执行签名验签'
  @Local message: string = 'Hello HarmonyOS Atomic Service'
  @Local signature: string = '--'
  @Local verifyResult: string = '--'
  @Local selectedAlgo: string = 'RSA2048|PKCS1|SHA256'
  @Local isProcessing: boolean = false
  @Local signatureHistory: string[] = []

  // 支持的签名算法
  private algorithms: string[] = [
    'RSA2048|PKCS1|SHA256',
    'RSA2048|PKCS1|SHA512',
    'RSA3072|PKCS1|SHA256',
    'ECC256|SHA256',
    'ECC384|SHA384',
    'Ed25519'
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 签名验签')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createSign() / createVerify() / initSync() / signSync() / verifySync()')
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
            Text('签名(HEX): ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.signature)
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
            Text('验签结果: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.verifyResult)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.verifyResult === '通过' ? '#00B578' :
                (this.verifyResult === '失败' ? '#E84026' : '#333333'))
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 消息输入
        Text('待签名消息')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextInput({ text: this.message, placeholder: '输入待签名的消息' })
          .width('90%')
          .onChange((value: string) => {
            this.message = value
          })

        // 算法选择
        Text('签名算法')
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
          Button('签名并验签')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isProcessing)
            .onClick(() => this.doSignAndVerify())
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.signatureHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.signatureHistory.length > 0) {
          Text('操作历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.signatureHistory, (item: string) => {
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
          Text('1. 元服务使用 API 12+ 同步接口：initSync / signSync / verifySync')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 签名使用私钥，验签使用公钥')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. RSA2048 签名长度为 256 字节')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. PSS 模式需要设置 saltLength 参数')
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
          Text('// 生成密钥对')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let asyKeyGenerator = cryptoFramework.createAsyKeyGenerator("RSA2048")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let keyPair = asyKeyGenerator.generateKeyPairSync()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 签名')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let signer = cryptoFramework.createSign("RSA2048|PKCS1|SHA256")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('signer.initSync(keyPair.priKey)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let signResult = signer.signSync({ data: messageBlob })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 验签')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let verifyer = cryptoFramework.createVerify("RSA2048|PKCS1|SHA256")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('verifyer.initSync(keyPair.pubKey)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let isVerified = verifyer.verifySync({ data: messageBlob }, signResult)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 12+ 支持 initSync / signSync / verifySync')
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

  private doSignAndVerify(): void {
    if (!this.message) {
      this.resultText = '请输入待签名消息'
      return
    }
    this.isProcessing = true
    this.resultText = '处理中...'
    this.signature = '--'
    this.verifyResult = '--'

    try {
      // 解析算法参数
      let algoParts = this.selectedAlgo.split('|')
      let keyAlgo = algoParts[0]

      // 生成密钥对
      let asyKeyGenerator = cryptoFramework.createAsyKeyGenerator(keyAlgo)
      let keyPair = asyKeyGenerator.generateKeyPairSync()

      // 签名
      let signer = cryptoFramework.createSign(this.selectedAlgo)
      signer.initSync(keyPair.priKey)

      let messageBytes = new Uint8Array(buffer.from(this.message, 'utf-8').buffer)
      let signResult: cryptoFramework.DataBlob
      if (keyAlgo === 'Ed25519') {
        signResult = signer.signSync({ data: messageBytes })
      } else {
        signer.updateSync({ data: messageBytes })
        signResult = signer.signSync(null)
      }
      let hexSignature = this.uint8ArrayToHex(signResult.data)
      this.signature = hexSignature

      // 验签
      let verifyer = cryptoFramework.createVerify(this.selectedAlgo)
      verifyer.initSync(keyPair.pubKey)

      let isVerified: boolean
      if (keyAlgo === 'Ed25519') {
        isVerified = verifyer.verifySync({ data: messageBytes }, signResult)
      } else {
        verifyer.updateSync({ data: messageBytes })
        isVerified = verifyer.verifySync(null, signResult)
      }
      this.verifyResult = isVerified ? '通过' : '失败'

      this.resultText = '签名验签操作成功'

      let timestamp = new Date().toLocaleTimeString()
      this.signatureHistory.unshift(`[${timestamp}] ${this.selectedAlgo}: ${hexSignature.substring(0, 32)}...`)
      if (this.signatureHistory.length > 10) {
        this.signatureHistory.pop()
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `操作失败: [${err.code}] ${err.message}`
      this.signature = '--'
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
