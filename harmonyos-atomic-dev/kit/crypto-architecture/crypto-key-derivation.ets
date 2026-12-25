/**
 * crypto-key-derivation — 密钥派生场景
 * 使用 @kit.CryptoArchitectureKit 进行 PBKDF2/HKDF 密钥派生
 * 元服务API: createKdf/generateSecretSync API 12+ 支持
 */
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CryptoKeyDerivation {
  @Local resultText: string = '点击按钮派生密钥'
  @Local derivedKey: string = '--'
  @Local selectedAlgo: string = 'PBKDF2|SHA256'
  @Local isDeriving: boolean = false
  @Local derivationHistory: string[] = []

  // PBKDF2 参数
  @Local password: string = 'my-password-123'
  @Local iterations: string = '10000'
  @Local keySize: string = '32'

  // HKDF 参数
  @Local hkdfKey: string = 'master-secret-key'
  @Local salt: string = 'salt-value-123456'
  @Local info: string = 'app-key-derivation'

  // 支持的派生算法
  private algorithms: string[] = ['PBKDF2|SHA256', 'PBKDF2|SHA512', 'PBKDF2|SM3', 'HKDF|SHA256', 'HKDF|SHA512']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 密钥派生')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createKdf() / generateSecretSync()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('派生结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.isDeriving ? '派生中...' : this.resultText)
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
            Text('派生密钥(HEX): ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.derivedKey)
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

        // 算法选择
        Text('派生算法')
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

        // PBKDF2 参数配置
        if (this.selectedAlgo.startsWith('PBKDF2')) {
          Text('PBKDF2 参数')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          // 密码
          Text('密码')
            .fontSize(12)
            .fontColor('#999999')
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16 })
          TextInput({ text: this.password, placeholder: '输入密码' })
            .width('90%')
            .type(InputType.Password)
            .onChange((value: string) => {
              this.password = value
            })

          // 迭代次数和密钥长度
          Row({ space: 8 }) {
            Column() {
              Text('迭代次数')
                .fontSize(12)
                .fontColor('#999999')
              TextInput({ text: this.iterations, placeholder: '10000' })
                .type(InputType.Number)
                .onChange((value: string) => {
                  this.iterations = value
                })
            }
            .layoutWeight(1)

            Column() {
              Text('密钥长度(bytes)')
                .fontSize(12)
                .fontColor('#999999')
              TextInput({ text: this.keySize, placeholder: '32' })
                .type(InputType.Number)
                .onChange((value: string) => {
                  this.keySize = value
                })
            }
            .layoutWeight(1)
          }
          .width('90%')
        }

        // HKDF 参数配置
        if (this.selectedAlgo.startsWith('HKDF')) {
          Text('HKDF 参数')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Text('主密钥')
            .fontSize(12)
            .fontColor('#999999')
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16 })
          TextInput({ text: this.hkdfKey, placeholder: '输入主密钥' })
            .width('90%')
            .type(InputType.Password)
            .onChange((value: string) => {
              this.hkdfKey = value
            })

          Text('Salt')
            .fontSize(12)
            .fontColor('#999999')
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16 })
          TextInput({ text: this.salt, placeholder: '输入 Salt' })
            .width('90%')
            .onChange((value: string) => {
              this.salt = value
            })

          Text('Info')
            .fontSize(12)
            .fontColor('#999999')
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16 })
          TextInput({ text: this.info, placeholder: '输入上下文信息' })
            .width('90%')
            .onChange((value: string) => {
              this.info = value
            })
        }

        // 操作按钮
        Row({ space: 12 }) {
          Button('派生密钥')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isDeriving)
            .onClick(() => this.doDerivation())
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.derivationHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.derivationHistory.length > 0) {
          Text('派生历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.derivationHistory, (item: string) => {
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
          Text('1. 元服务使用 API 12+ 同步接口：generateSecretSync')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. PBKDF2 用于从密码派生密钥，迭代次数越高越安全')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. HKDF 用于从主密钥派生多个子密钥')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 迭代次数建议至少 10000 次')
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
          Text('// PBKDF2 派生')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let kdf = cryptoFramework.createKdf("PBKDF2|SHA256")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let spec: cryptoFramework.PBKDF2Spec = {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  algName: "PBKDF2", password: "...",')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  salt: new Uint8Array(16), iterations: 10000, keySize: 32')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let result = kdf.generateSecretSync(spec)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 12+ 支持 generateSecretSync')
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

  private doDerivation(): void {
    if (this.selectedAlgo.startsWith('PBKDF2') && !this.password) {
      this.resultText = '请输入密码'
      return
    }
    if (this.selectedAlgo.startsWith('HKDF') && !this.hkdfKey) {
      this.resultText = '请输入主密钥'
      return
    }

    this.isDeriving = true
    this.resultText = '派生中...'
    this.derivedKey = '--'

    try {
      let kdf = cryptoFramework.createKdf(this.selectedAlgo)
      let result: cryptoFramework.DataBlob

      if (this.selectedAlgo.startsWith('PBKDF2')) {
        let spec: cryptoFramework.PBKDF2Spec = {
          algName: 'PBKDF2',
          password: this.password,
          salt: this.stringToUint8Array(this.password.substring(0, 16).padEnd(16, '0')),
          iterations: parseInt(this.iterations) || 10000,
          keySize: parseInt(this.keySize) || 32
        }
        result = kdf.generateSecretSync(spec)
      } else {
        let spec: cryptoFramework.HKDFSpec = {
          algName: 'HKDF',
          key: this.hkdfKey,
          salt: this.stringToUint8Array(this.salt.padEnd(16, '0').substring(0, 16)),
          info: this.stringToUint8Array(this.info),
          keySize: 32
        }
        result = kdf.generateSecretSync(spec)
      }

      let hexResult = this.uint8ArrayToHex(result.data)
      this.derivedKey = hexResult
      this.resultText = `${this.selectedAlgo} 密钥派生成功`

      let timestamp = new Date().toLocaleTimeString()
      this.derivationHistory.unshift(`[${timestamp}] ${this.selectedAlgo}: ${hexResult.substring(0, 32)}...`)
      if (this.derivationHistory.length > 10) {
        this.derivationHistory.pop()
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `派生失败: [${err.code}] ${err.message}`
      this.derivedKey = '--'
    } finally {
      this.isDeriving = false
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

  private stringToUint8Array(str: string): Uint8Array {
    let bytes = new Uint8Array(str.length)
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i)
    }
    return bytes
  }
}