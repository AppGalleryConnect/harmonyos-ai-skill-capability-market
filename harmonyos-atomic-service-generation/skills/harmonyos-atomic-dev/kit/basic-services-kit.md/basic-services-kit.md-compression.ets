/**
 * basic-services-kit.md-compression — 文件压缩与解压
 * @kit.BasicServicesKit.zlib 模块的文件压缩与解压功能
 * 元服务API: API 11+ 支持
 */
import { fileIo as fs } from '@kit.CoreFileKit'
import { zlib, BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@ComponentV2
export struct BasicServicesKitCompression {
  @Local resultText: string = '选择测试文件后点击压缩或解压'
  @Local sourceFilePath: string = ''
  @Local destFilePath: string = ''
  @Local originalSize: number = 0
  @Local compressedSize: number = 0
  @Local compressionRatio: string = '--'

  private context = getContext(this) as common.UIAbilityContext

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('文件压缩与解压')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('zlib.compressFile() / decompressFile() / compress() / uncompress()')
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
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('原始大小: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.formatSize(this.originalSize)}`)
              .fontSize(12)
              .fontColor('#333333')
          }
          .width('100%')
          Row() {
            Text('压缩后: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.formatSize(this.compressedSize)}`)
              .fontSize(12)
              .fontColor('#333333')
          }
          .width('100%')
          Row() {
            Text('压缩比: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.compressionRatio)
              .fontSize(12)
              .fontColor(this.compressionRatio !== '--' ? '#00B578' : '#999999')
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 压缩解压控制按钮
        Text('压缩解压控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('创建测试文件')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .onClick(() => this.createTestFile())
          Button('压缩文件')
            .layoutWeight(1)
            .backgroundColor('#00B578')
            .borderRadius(8)
            .onClick(() => this.compressFile())
        }
        .width('90%')

        Row({ space: 12 }) {
          Button('解压文件')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => this.decompressFile())
        }
        .width('90%')

        // 注意事项
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务API从API 11开始支持')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 压缩文件路径需在应用沙箱内')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 压缩级别1最快但压缩率低，9最慢但压缩率高')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. API 13+ 路径不允许包含"../"')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('5. 支持zlib格式和gzip格式压缩')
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
          Text('import { zlib, BusinessError } from "@kit.BasicServicesKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('// 压缩文件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let options: zlib.Options = {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  level: zlib.CompressLevel.COMPRESS_LEVEL_DEFAULT')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('}')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('zlib.compressFile(inFile, outFile, options)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 解压文件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('zlib.decompressFile(inFile, outFile, options)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 缓冲区压缩')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let zip = zlib.createZipSync()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('zip.compress(destBuf, srcBuf, srcLen)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('zip.uncompress(destBuf, srcBuf, srcLen)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: API 11+ 支持')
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

  private async createTestFile(): Promise<void> {
    try {
      let filesDir = this.context.filesDir
      let testFilePath = `${filesDir}/test_data.txt`

      let file = fs.openSync(testFilePath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY)
      let testData = 'Hello HarmonyOS Atomic Service! '.repeat(100)

      let writeLen = fs.writeSync(file.fd, testData)
      fs.closeSync(file)

      let stat = fs.statSync(testFilePath)
      this.originalSize = stat.size
      this.sourceFilePath = testFilePath
      this.destFilePath = `${filesDir}/test_data.zip`
      this.resultText = `测试文件创建成功: ${testFilePath}, 大小: ${this.formatSize(this.originalSize)}`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `创建文件失败: [${err.code}] ${err.message}`
    }
  }

  private async compressFile(): Promise<void> {
    try {
      if (!this.sourceFilePath) {
        this.resultText = '请先创建测试文件'
        return
      }

      let options: zlib.Options = {
        level: zlib.CompressLevel.COMPRESS_LEVEL_DEFAULT_COMPRESSION,
        memLevel: zlib.MemLevel.MEM_LEVEL_DEFAULT,
        strategy: zlib.CompressStrategy.COMPRESS_STRATEGY_DEFAULT_STRATEGY
      }

      await zlib.compressFile(this.sourceFilePath, this.destFilePath, options)

      let srcStat = fs.statSync(this.sourceFilePath)
      let destStat = fs.statSync(this.destFilePath)

      this.originalSize = srcStat.size
      this.compressedSize = destStat.size
      this.compressionRatio = `${((1 - destStat.size / srcStat.size) * 100).toFixed(1)}%`

      this.resultText = `压缩成功: ${this.sourceFilePath} -> ${this.destFilePath}`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `压缩失败: [${err.code}] ${err.message}`
    }
  }

  private async decompressFile(): Promise<void> {
    try {
      if (!fs.accessSync(this.destFilePath)) {
        this.resultText = '压缩文件不存在，请先执行压缩'
        return
      }

      let filesDir = this.context.filesDir
      let decompressedDir = `${filesDir}/decompressed`

      // 创建解压目录
      if (!fs.accessSync(decompressedDir)) {
        fs.mkdirSync(decompressedDir)
      }

      let options: zlib.Options = {}
      await zlib.decompressFile(this.destFilePath, decompressedDir, options)

      this.resultText = `解压成功: ${this.destFilePath} -> ${decompressedDir}/`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `解压失败: [${err.code}] ${err.message}`
    }
  }

  private async compressBuffer(): Promise<void> {
    try {
      if (!this.sourceFilePath) {
        this.resultText = '请先创建测试文件'
        return
      }

      let file = fs.openSync(this.sourceFilePath, fs.OpenMode.READ_ONLY)
      let stat = fs.statSync(this.sourceFilePath)
      let srcBuf = new ArrayBuffer(stat.size)
      let readLen = fs.readSync(file.fd, srcBuf)
      fs.closeSync(file)

      this.originalSize = stat.size

      let zip = zlib.createZipSync()
      let maxDestLen = await zip.compressBound(stat.size)
      let destBuf = new ArrayBuffer(maxDestLen)

      let result = await zip.compress(destBuf, srcBuf, readLen)

      this.compressedSize = result.destLen
      this.compressionRatio = `${((1 - result.destLen / stat.size) * 100).toFixed(1)}%`

      let compressedFilePath = `${this.context.filesDir}/test_data_buffer.bin`
      let destFile = fs.openSync(compressedFilePath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY)
      fs.writeSync(destFile.fd, destBuf, { length: result.destLen })
      fs.closeSync(destFile)

      this.resultText = `缓冲区压缩成功: ${stat.size} -> ${result.destLen} bytes`
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `缓冲区压缩失败: [${err.code}] ${err.message}`
    }
  }

  private formatSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`
    } else if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(2)} KB`
    } else {
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    }
  }
}