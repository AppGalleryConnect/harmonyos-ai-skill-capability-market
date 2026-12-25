/**
 * crypto-random-generator — 安全随机数生成场景
 * 使用 @kit.CryptoArchitectureKit 生成安全随机数
 * 元服务API: createRandom/generateRandomSync API 11+ 支持
 */
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CryptoRandomGenerator {
  @Local resultText: string = '点击按钮生成随机数'
  @Local randomBytes: string = '--'
  @Local randomInt: string = '--'
  @Local selectedLength: number = 16
  @Local isGenerating: boolean = false
  @Local randomHistory: string[] = []
  @Local seedValue: string = ''
  @Local hasSetSeed: boolean = false

  // 常用长度选项
  private lengthOptions: number[] = [8, 16, 24, 32, 64, 128]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 安全随机数生成')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createRandom() / generateRandomSync() / setSeed()')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('生成结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.isGenerating ? '生成中...' : this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('字节长度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.selectedLength} bytes`)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          if (this.hasSetSeed) {
            Row() {
              Text('种子: ')
                .fontSize(12)
                .fontColor('#00B578')
              Text('已设置')
                .fontSize(12)
                .fontColor('#00B578')
                .fontWeight(FontWeight.Medium)
            }
            .width('100%')
          }
          Row() {
            Text('随机字节(HEX): ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.randomBytes)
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
            Text('随机整数: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.randomInt)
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

        // 长度选择
        Text('随机数长度')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Grid() {
          ForEach(this.lengthOptions, (length: number) => {
            GridItem() {
              Button(`${length} bytes`)
                .width('100%')
                .height(40)
                .fontSize(12)
                .backgroundColor(this.selectedLength === length ? '#007DFF' : '#E0E0E0')
                .fontColor(this.selectedLength === length ? '#FFFFFF' : '#333333')
                .borderRadius(8)
                .onClick(() => {
                  this.selectedLength = length
                })
            }
          })
        }
        .columnsTemplate('1fr 1fr 1fr')
        .rowsGap(8)
        .columnsGap(8)
        .width('90%')

        // 种子设置
        Text('随机数种子（可选）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          TextInput({ text: this.seedValue, placeholder: '输入种子值（十六进制）' })
            .layoutWeight(1)
            .type(InputType.Normal)
            .onChange((value: string) => {
              this.seedValue = value
            })
          Button('设置')
            .height(40)
            .backgroundColor('#9C27B0')
            .borderRadius(8)
            .onClick(() => this.setSeed())
          Button('清除')
            .height(40)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => this.clearSeed())
        }
        .width('90%')

        // 操作按钮
        Row({ space: 12 }) {
          Button('生成随机数')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isGenerating)
            .onClick(() => this.generateRandom())
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.randomHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.randomHistory.length > 0) {
          Text('生成历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.randomHistory, (item: string) => {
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
          Text('1. 元服务使用 API 11+ 接口：createRandom / generateRandomSync')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 使用硬件安全随机源，适用于密钥生成、IV 生成等')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 设置种子可用于调试，生产环境不建议使用固定种子')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 不要使用 Math.random() 生成密钥或安全相关的数据')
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
          Text('import { cryptoFramework } from "@kit.CryptoArchitectureKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('// 创建随机数生成器')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let rand = cryptoFramework.createRandom()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 同步生成指定长度的随机字节')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let randomBlob = rand.generateRandomSync(16)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 设置种子（可选，仅用于调试）')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('rand.setSeed(new Uint8Array([0x01, 0x02, ...]))')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 11+ 支持 createRandom / generateRandomSync')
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

  private generateRandom(): void {
    this.isGenerating = true
    this.resultText = '生成中...'
    this.randomBytes = '--'
    this.randomInt = '--'

    try {
      // 创建随机数生成器
      let rand = cryptoFramework.createRandom()

      // 同步生成随机字节
      let randomBlob = rand.generateRandomSync(this.selectedLength)

      // 将结果转为十六进制字符串
      let hexResult = this.uint8ArrayToHex(randomBlob.data)
      this.randomBytes = hexResult

      // 计算随机整数（取前4字节）
      if (randomBlob.data.length >= 4) {
        let intBytes = randomBlob.data.slice(0, 4)
        let intValue = 0
        for (let i = 0; i < intBytes.length; i++) {
          intValue = (intValue << 8) | intBytes[i]
        }
        this.randomInt = Math.abs(intValue).toString()
      }

      this.resultText = '随机数生成成功'

      // 添加到历史
      let timestamp = new Date().toLocaleTimeString()
      this.randomHistory.unshift(`[${timestamp}] ${this.selectedLength}B: ${hexResult.substring(0, 32)}...`)
      if (this.randomHistory.length > 10) {
        this.randomHistory.pop()
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `生成失败: [${err.code}] ${err.message}`
      this.randomBytes = '--'
    } finally {
      this.isGenerating = false
    }
  }

  private setSeed(): void {
    if (!this.seedValue) {
      this.resultText = '请输入种子值'
      return
    }

    try {
      let rand = cryptoFramework.createRandom()
      let seedBytes = this.hexStringToUint8Array(this.seedValue)
      rand.setSeed({ data: seedBytes })
      this.hasSetSeed = true
      this.resultText = '种子设置成功'
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `设置失败: [${err.code}] ${err.message}`
    }
  }

  private clearSeed(): void {
    this.seedValue = ''
    this.hasSetSeed = false
    this.resultText = '种子已清除'
  }

  private uint8ArrayToHex(arr: Uint8Array): string {
    let hex = ''
    for (let i = 0; i < arr.length; i++) {
      let byte = arr[i].toString(16)
      hex += byte.length === 1 ? '0' + byte : byte
    }
    return hex.toUpperCase()
  }

  private hexStringToUint8Array(hex: string): Uint8Array {
    let cleanHex = hex.replace(/\s/g, '')
    if (cleanHex.length % 2 !== 0) {
      cleanHex = '0' + cleanHex
    }
    let length = cleanHex.length / 2
    let bytes = new Uint8Array(length)
    for (let i = 0; i < length; i++) {
      bytes[i] = parseInt(cleanHex.substring(i * 2, i * 2 + 2), 16)
    }
    return bytes
  }
}