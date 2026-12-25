/**
 * 密钥管理场景 - 演示 HUKS 密钥的查询、导出、删除等管理操作
 * Universal Keystore Kit 支持 API 12+ 元服务
 */
import { huks } from '@kit.UniversalKeystoreKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Entry
@ComponentV2
struct KeystoreManagement {
  @Local aliasInput: string = 'atomic_key_001'
  @Local keyProperties: string[] = []
  @Local publicKeyDisplay: string = ''
  @Local resultMsg: string = ''
  @Local operationLog: string[] = []
  @Local isOperating: boolean = false

  build() {
    Column() {
      // 标题区域
      Column() {
        Text('密钥管理')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor('#333333')
        Text('查询密钥属性、导出公钥、删除密钥')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ top: 4 })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .alignItems(HorizontalAlign.Start)

      Divider().color('#F0F0F0')

      // 密钥别名输入
      Column({ space: 12 }) {
        Column({ space: 6 }) {
          Text('密钥别名')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          TextInput({ text: this.aliasInput, placeholder: '输入密钥别名' })
            .width('100%')
            .height(40)
            .backgroundColor('#F5F5F5')
            .borderRadius(4)
            .onChange((value: string) => {
              this.aliasInput = value
            })
        }

        // 操作按钮
        Row({ space: 8 }) {
          Button('查询属性')
            .layoutWeight(1)
            .height(40)
            .backgroundColor(this.isOperating ? '#CCCCCC' : '#007DFF')
            .fontSize(14)
            .fontColor('#FFFFFF')
            .borderRadius(6)
            .enabled(!this.isOperating)
            .onClick(() => {
              this.queryKeyProperties()
            })

          Button('导出公钥')
            .layoutWeight(1)
            .height(40)
            .backgroundColor(this.isOperating ? '#CCCCCC' : '#4CAF50')
            .fontSize(14)
            .fontColor('#FFFFFF')
            .borderRadius(6)
            .enabled(!this.isOperating)
            .onClick(() => {
              this.exportPublicKey()
            })

          Button('删除密钥')
            .layoutWeight(1)
            .height(40)
            .backgroundColor(this.isOperating ? '#CCCCCC' : '#F44336')
            .fontSize(14)
            .fontColor('#FFFFFF')
            .borderRadius(6)
            .enabled(!this.isOperating)
            .onClick(() => {
              this.deleteKey()
            })
        }
        .width('100%')
      }
      .padding(16)
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      // 密钥属性展示区
      if (this.keyProperties.length > 0) {
        Column({ space: 8 }) {
          Text('密钥属性')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor('#333333')
            .width('100%')

          ForEach(this.keyProperties, (prop: string) => {
            Text(prop)
              .fontSize(12)
              .fontColor('#333333')
              .width('100%')
              .padding(8)
              .backgroundColor('#F9F9F9')
              .borderRadius(4)
          })
        }
        .padding(16)
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

      // 公钥展示区
      if (this.publicKeyDisplay) {
        Column({ space: 8 }) {
          Text('公钥 (Base64)')
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
          Text(this.publicKeyDisplay)
            .fontSize(11)
            .fontColor('#333333')
            .fontFamily('monospace')
            .width('100%')
            .padding(12)
            .backgroundColor('#F9F9F9')
            .borderRadius(4)
            .maxLines(6)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .padding(16)
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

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
          this.apiItem('huks.getKeyItemProperties()', '查询密钥属性')
          this.apiItem('huks.exportKeyItem()', '导出公钥（私钥不可导出）')
          this.apiItem('huks.deleteKeyItem()', '删除密钥')
          this.apiItem('huks.generateKeyItem()', '生成密钥')
          this.apiItem('huks.finishSession()', '完成会话操作')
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

  // 添加日志
  private addLog(message: string) {
    const time = new Date().toLocaleTimeString()
    this.operationLog.push(`[${time}] ${message}`)
  }

  // Uint8Array 转 Base64
  private uint8ArrayToBase64(arr: Uint8Array): string {
    const base64Chars: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let result = '';
    let i = 0;

    while (i < arr.length) {
      const a = arr[i++];
      const b = i < arr.length ? arr[i++] : 0;
      const c = i < arr.length ? arr[i++] : 0;

      const bitmap = (a << 16) | (b << 8) | c;

      result += base64Chars.charAt((bitmap >> 18) & 63);
      result += base64Chars.charAt((bitmap >> 12) & 63);

      if (i > arr.length + 1) {
        result += '==';
      } else {
        result += base64Chars.charAt((bitmap >> 6) & 63);
      }

      if (i > arr.length) {
        result += '=';
      } else {
        result += base64Chars.charAt(bitmap & 63);
      }
    }

    return result;
  }

  // 转换算法值为可读字符串
  private algorithmToString(value: number): string {
    const algoMap: number[] = [0, 1, 20, 21, 100, 101, 102, 103];
    const algoNames: string[] = ['Unknown', 'RSA', 'AES', 'SM4', 'ECC', 'DH', 'ECDH', 'SM2'];
    const idx = algoMap.indexOf(value);
    return idx >= 0 ? algoNames[idx] : `Unknown(${value})`
  }

  // 转换密钥用途值为可读字符串
  private purposeToString(value: number): string {
    const purposes: string[] = []
    if (value & 1) purposes.push('ENCRYPT')
    if (value & 2) purposes.push('DECRYPT')
    if (value & 4) purposes.push('SIGN')
    if (value & 8) purposes.push('VERIFY')
    if (value & 16) purposes.push('DERIVE')
    if (value & 32) purposes.push('WRAP')
    if (value & 64) purposes.push('UNWRAP')
    if (value & 128) purposes.push('MAC')
    if (value & 256) purposes.push('AGREE')
    return purposes.join('|') || 'None'
  }

  // 查询密钥属性
  private async queryKeyProperties() {
    if (!this.aliasInput.trim()) {
      this.resultMsg = '请输入密钥别名'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.keyProperties = []
    this.publicKeyDisplay = ''

    try {
      const options: huks.HuksOptions = {
        properties: []
      }

      this.addLog(`查询密钥属性: ${this.aliasInput.trim()}`)
      const result = await huks.getKeyItemProperties(this.aliasInput.trim(), options)

      if (result.properties) {
        const properties: string[] = []

        for (const param of result.properties) {
          const tagName = this.getTagName(param.tag)
          const valueStr = this.getParamValueString(param.tag, param.value)
          properties.push(`${tagName}: ${valueStr}`)
        }

        this.keyProperties = properties
        this.addLog(`✅ 查询成功，共 ${properties.length} 个属性`)
        this.resultMsg = '查询密钥属性成功'
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 查询失败: ${err.code}`)
      this.resultMsg = `查询失败: ${err.code} - ${err.message}`
    } finally {
      this.isOperating = false
    }
  }

  // 导出公钥
  private async exportPublicKey() {
    if (!this.aliasInput.trim()) {
      this.resultMsg = '请输入密钥别名'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.keyProperties = []
    this.publicKeyDisplay = ''

    try {
      const options: huks.HuksOptions = {
        properties: []
      }

      this.addLog(`导出公钥: ${this.aliasInput.trim()}`)
      const result = await huks.exportKeyItem(this.aliasInput.trim(), options)

      if (result.outData) {
        this.publicKeyDisplay = this.uint8ArrayToBase64(result.outData)
        this.addLog(`✅ 导出成功，公钥长度: ${result.outData.length} bytes`)
        this.resultMsg = '导出公钥成功'
      }
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 导出失败: ${err.code}`)
      if (err.code === 120002) {
        this.resultMsg = '导出失败: 不支持导出私钥，仅支持导出公钥'
      } else {
        this.resultMsg = `导出失败: ${err.code} - ${err.message}`
      }
    } finally {
      this.isOperating = false
    }
  }

  // 删除密钥
  private async deleteKey() {
    if (!this.aliasInput.trim()) {
      this.resultMsg = '请输入密钥别名'
      return
    }

    this.isOperating = true
    this.resultMsg = ''
    this.keyProperties = []
    this.publicKeyDisplay = ''

    try {
      const options: huks.HuksOptions = {
        properties: []
      }

      this.addLog(`删除密钥: ${this.aliasInput.trim()}`)
      await huks.deleteKeyItem(this.aliasInput.trim(), options)

      this.addLog(`✅ 删除成功`)
      this.resultMsg = `删除密钥成功: ${this.aliasInput.trim()}`
    } catch (error) {
      const err = error as BusinessError
      this.addLog(`❌ 删除失败: ${err.code}`)
      this.resultMsg = `删除失败: ${err.code} - ${err.message}`
    } finally {
      this.isOperating = false
    }
  }

  // 获取标签名称
  private getTagName(tag: huks.HuksTag): string {
    const tagMap: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    const tagNames: string[] = ['ALGORITHM', 'PURPOSE', 'KEY_SIZE', 'DIGEST', 'PADDING',
      'BLOCK_MODE', 'KEY_TYPE', 'ASSOCIATED_DATA', 'NONCE', 'IV', 'IV_LEN', 'AAD_LEN',
      'SALT', 'PWD', 'INFO', 'ITERATION', 'KEY_AUTH_PURPOSE', 'KEY_AUTH_TYPE', 'IMPORT_KEY_TYPE',
      'IMPORT_KEY_MATERIAL', 'UNWRAP_ALGORITHM_SUITE'];
    const idx = tagMap.indexOf(tag);
    return idx >= 0 ? tagNames[idx] : `TAG_${tag}`
  }

  // 获取参数值字符串
  private getParamValueString(tag: huks.HuksTag, value: number | Uint8Array | bigint | boolean): string {
    if (tag === huks.HuksTag.HUKS_TAG_ALGORITHM) {
      return this.algorithmToString(Number(value))
    } else if (tag === huks.HuksTag.HUKS_TAG_PURPOSE) {
      return this.purposeToString(Number(value))
    } else if (tag === huks.HuksTag.HUKS_TAG_KEY_SIZE) {
      return `${value} bits`
    } else if (typeof value === 'boolean') {
      return value ? 'true' : 'false'
    } else if (typeof value === 'bigint') {
      return `${value}`
    } else if (typeof value === 'number') {
      return `${value}`
    } else if (value instanceof Uint8Array) {
      return `[Uint8Array ${value.length} bytes]`
    }
    return `${value}`
  }
}