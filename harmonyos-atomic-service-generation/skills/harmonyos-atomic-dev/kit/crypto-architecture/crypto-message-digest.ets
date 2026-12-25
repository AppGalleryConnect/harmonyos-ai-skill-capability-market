/**
 * crypto-message-digest — 消息摘要计算场景
 * 使用 @kit.CryptoArchitectureKit 进行消息摘要计算
 * 元服务API: createMd/update/digest 等 API 12+ 支持
 */
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { buffer } from '@kit.ArkTS'

@Entry
@ComponentV2
struct CryptoMessageDigest {
  @Local resultText: string = '点击按钮计算摘要值'
  @Local inputText: string = 'Hello HarmonyOS Atomic Service'
  @Local digestResult: string = '--'
  @Local selectedAlgo: string = 'SHA256'
  @Local isCalculating: boolean = false
  @Local digestHistory: string[] = []
  @Local digestLength: number = 0

  // 支持的摘要算法
  private algorithms: string[] = ['SHA256', 'SHA384', 'SHA512', 'SHA1', 'SHA224', 'SM3', 'MD5']

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('加密架构 - 消息摘要')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('cryptoFramework.createMd() / updateSync() / digestSync()')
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
            Text('摘要长度: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.digestLength} bytes`)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
          Row() {
            Text('摘要值: ')
              .fontSize(12)
              .fontColor('#999999')
            Scroll() {
              Text(this.digestResult)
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

        // 输入文本
        Text('输入文本')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        TextInput({ text: this.inputText, placeholder: '输入要计算摘要的文本' })
          .width('90%')
          .onChange((value: string) => {
            this.inputText = value
          })

        // 算法选择
        Text('摘要算法')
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
                .fontSize(12)
                .backgroundColor(this.selectedAlgo === algo ? '#007DFF' : '#E0E0E0')
                .fontColor(this.selectedAlgo === algo ? '#FFFFFF' : '#333333')
                .borderRadius(8)
                .onClick(() => {
                  this.selectedAlgo = algo
                })
            }
          })
        }
        .columnsTemplate('1fr 1fr 1fr')
        .rowsGap(8)
        .columnsGap(8)
        .width('90%')

        // 操作按钮
        Row({ space: 12 }) {
          Button('计算摘要')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isCalculating)
            .onClick(() => this.doDigest())
          Button('清空历史')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => {
              this.digestHistory = []
              this.resultText = '历史已清空'
            })
        }
        .width('90%')

        // 历史记录
        if (this.digestHistory.length > 0) {
          Text('计算历史')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Column({ space: 6 }) {
            ForEach(this.digestHistory, (item: string) => {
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
          Text('1. 元服务使用 API 12+ 同步接口：updateSync / digestSync')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 支持算法: SHA1/SHA224/SHA256/SHA384/SHA512/SM3/MD5')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. SHA1 和 MD5 仅用于兼容场景，不推荐用于安全场景')
            .fontSize(12)
            .fontColor('#E84026')
            .width('100%')
          Text('4. 大数据量建议分块 update，避免内存溢出')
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
          Text('// 创建摘要对象')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let md = cryptoFramework.createMd("SHA256")')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 同步更新数据（可多次调用）')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('md.updateSync({ data: new Uint8Array(...) })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('// 同步计算最终摘要')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let result = md.digestSync()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 12+ 支持 updateSync / digestSync')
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

  private doDigest(): void {
    if (!this.inputText) {
      this.resultText = '请输入要计算摘要的文本'
      return
    }
    this.isCalculating = true
    this.resultText = '计算中...'
    this.digestResult = '--'

    try {
      // 使用同步接口
      let md = cryptoFramework.createMd(this.selectedAlgo)
      let inputBytes = new Uint8Array(buffer.from(this.inputText, 'utf-8').buffer)

      // 同步更新数据
      md.updateSync({ data: inputBytes })

      // 同步计算摘要
      let digestResult = md.digestSync()
      this.digestLength = digestResult.data.length

      // 将结果转为十六进制字符串
      let hexResult = this.uint8ArrayToHex(digestResult.data)
      this.digestResult = hexResult
      this.resultText = `${this.selectedAlgo} 摘要计算成功`

      // 添加到历史
      let timestamp = new Date().toLocaleTimeString()
      this.digestHistory.unshift(`[${timestamp}] ${this.selectedAlgo}: ${hexResult.substring(0, 32)}...`)
      if (this.digestHistory.length > 10) {
        this.digestHistory.pop()
      }
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `计算失败: [${err.code}] ${err.message}`
      this.digestResult = '--'
    } finally {
      this.isCalculating = false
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