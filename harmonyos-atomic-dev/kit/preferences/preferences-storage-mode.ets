/**
 * PreferencesStorageMode — 元服务首选项：存储模式
 *
 * 演示 Preferences 的两种存储模式：
 * - XML 模式（默认）：需要 flush 落盘
 * - GSKV 模式：实时落盘，无需 flush
 *
 * 注意：GSKV 模式从 API 18 开始支持，isStorageTypeSupported 可检测支持性
 */
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct PreferencesStorageMode {
  @Local resultMsg: string = ''
  @Local inputKey: string = 'mode_key'
  @Local inputValue: string = 'test_value'
  @Local selectedMode: 'XML' | 'GSKV' | 'AUTO' = 'XML'
  @Local xmlStoreInfo: string = ''
  @Local gskvStoreInfo: string = ''

  /**
   * 检查存储模式支持
   */
  private async checkStorageSupport(): Promise<void> {
    this.resultMsg = '检查中...'
    try {
      let xmlSupported = preferences.isStorageTypeSupported(preferences.StorageType.XML)
      let gskvSupported = preferences.isStorageTypeSupported(preferences.StorageType.GSKV)

      this.resultMsg = `存储模式支持检测结果:\n` +
        `XML 模式: ${xmlSupported ? '支持' : '不支持'}\n` +
        `GSKV 模式: ${gskvSupported ? '支持' : '不支持'}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `检查失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * XML 模式写入（需 flush）
   */
  private async xmlModeWrite(): Promise<void> {
    this.resultMsg = '写入中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      let store = preferences.getPreferencesSync(context, {
        name: 'xml_mode_store',
        storageType: preferences.StorageType.XML
      })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      store.putSync(key, this.inputValue)
      store.flushSync()

      this.resultMsg = `XML 模式写入成功\n键: ${key}\n值: ${this.inputValue}\n\n注意：XML 模式必须调用 flush 才能落盘`
      this.updateXmlInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * GSKV 模式写入（自动落盘）
   */
  private async gskvModeWrite(): Promise<void> {
    this.resultMsg = '写入中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      let store = preferences.getPreferencesSync(context, {
        name: 'gskv_mode_store',
        storageType: preferences.StorageType.GSKV
      })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      store.putSync(key, this.inputValue)

      this.resultMsg = `GSKV 模式写入成功\n键: ${key}\n值: ${this.inputValue}\n\n注意：GSKV 模式实时落盘，无需 flush`
      this.updateGskvInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 验证 XML 模式持久化
   */
  private async verifyXmlPersistence(): Promise<void> {
    this.resultMsg = '验证中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      // 先移除缓存
      preferences.removePreferencesFromCacheSync(context, 'xml_mode_store')

      // 重新获取，从持久化文件读取
      let store = preferences.getPreferencesSync(context, {
        name: 'xml_mode_store',
        storageType: preferences.StorageType.XML
      })

      let key = this.inputKey.trim()
      let hasKey = store.hasSync(key)

      if (hasKey) {
        let value = store.getSync(key, '')
        this.resultMsg = `XML 模式数据持久化成功\n键: ${key}\n值: ${value}`
      } else {
        this.resultMsg = `XML 模式数据未持久化或键不存在\n请确保已执行 flush 操作`
      }
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `验证失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 验证 GSKV 模式持久化
   */
  private async verifyGskvPersistence(): Promise<void> {
    this.resultMsg = '验证中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      // 先移除缓存
      preferences.removePreferencesFromCacheSync(context, 'gskv_mode_store')

      // 重新获取，从持久化文件读取
      let store = preferences.getPreferencesSync(context, {
        name: 'gskv_mode_store',
        storageType: preferences.StorageType.GSKV
      })

      let key = this.inputKey.trim()
      let hasKey = store.hasSync(key)

      if (hasKey) {
        let value = store.getSync(key, '')
        this.resultMsg = `GSKV 模式数据持久化成功\n键: ${key}\n值: ${value}\n\nGSKV 模式实时落盘，无需手动 flush`
      } else {
        this.resultMsg = `GSKV 模式数据不存在\n请先执行写入操作`
      }
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `验证失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 删除 XML 模式存储
   */
  private async deleteXmlStore(): Promise<void> {
    this.resultMsg = '删除中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      await preferences.deletePreferences(context, 'xml_mode_store')
      this.resultMsg = 'XML 模式存储已删除'
      this.xmlStoreInfo = '已删除'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `删除失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 删除 GSKV 模式存储
   */
  private async deleteGskvStore(): Promise<void> {
    this.resultMsg = '删除中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      await preferences.deletePreferences(context, 'gskv_mode_store')
      this.resultMsg = 'GSKV 模式存储已删除'
      this.gskvStoreInfo = '已删除'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `删除失败 [${err.code}]: ${err.message}`
    }
  }

  private updateXmlInfo(): void {
    this.xmlStoreInfo = 'XML 模式存储已创建'
  }

  private updateGskvInfo(): void {
    this.gskvStoreInfo = 'GSKV 模式存储已创建'
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Preferences — 存储模式')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('演示 XML 和 GSKV 两种存储模式的差异')
          .fontSize(13)
          .fontColor('#666666')

        // 元服务 API 版本限制说明
        Column({ space: 8 }) {
          Row({ space: 6 }) {
            Text('⚠')
              .fontSize(16)
            Text('元服务限制说明')
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
              .fontColor('#F57C00')
          }
          Text('• GSKV 存储模式从 API 18 开始支持在元服务中使用')
            .fontSize(12)
            .fontColor('#666666')
          Text('• 请使用 isStorageTypeSupported 检测当前平台是否支持 GSKV 模式')
            .fontSize(12)
            .fontColor('#666666')
          Text('• 元服务环境中通常只支持 XML 模式，GSKV 支持取决于系统版本')
            .fontSize(12)
            .fontColor('#F57C00')
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#FFF8E1')
        .borderRadius(8)
        .border({ color: '#FFECB3', width: 1 })

        // 检测支持按钮
        Button('检测当前平台存储模式支持')
          .width('100%')
          .backgroundColor('#9C27B0')
          .onClick(() => this.checkStorageSupport())

        // 参数输入区
        Column({ space: 12 }) {
          Text('测试参数')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)

          Column({ space: 6 }) {
            Text('键名')
              .fontSize(12)
              .fontColor('#666666')
            TextInput({ text: $$this.inputKey, placeholder: '输入键名' })
              .width('100%')
              .height(48)
          }
          .alignItems(HorizontalAlign.Start)

          Column({ space: 6 }) {
            Text('值')
              .fontSize(12)
              .fontColor('#666666')
            TextInput({ text: $$this.inputValue, placeholder: '输入值' })
              .width('100%')
              .height(48)
          }
          .alignItems(HorizontalAlign.Start)
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        // XML 模式区
        Column({ space: 10 }) {
          Row({ space: 8 }) {
            Text('XML 模式（默认）')
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
            if (this.xmlStoreInfo) {
              Text(this.xmlStoreInfo)
                .fontSize(10)
                .fontColor('#007DFF')
            }
          }
          .width('100%')

          Text('特点：以 XML 格式存储，需手动 flush 落盘')
            .fontSize(12)
            .fontColor('#666666')

          Button('写入（需 flush 落盘）')
            .width('100%')
            .onClick(() => this.xmlModeWrite())

          Button('验证持久化状态')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.verifyXmlPersistence())

          Button('删除 XML 存储')
            .width('100%')
            .backgroundColor('#FF5252')
            .onClick(() => this.deleteXmlStore())
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#E8F5E9')
        .borderRadius(8)

        // GSKV 模式区
        Column({ space: 10 }) {
          Row({ space: 8 }) {
            Text('GSKV 模式')
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
            Text('API 18+')
              .fontSize(10)
              .fontColor('#9C27B0')
            if (this.gskvStoreInfo) {
              Text(this.gskvStoreInfo)
                .fontSize(10)
                .fontColor('#007DFF')
            }
          }
          .width('100%')

          Text('特点：GSKV 数据库存储，实时落盘，无需 flush')
            .fontSize(12)
            .fontColor('#666666')

          Button('写入（自动落盘）')
            .width('100%')
            .backgroundColor('#9C27B0')
            .onClick(() => this.gskvModeWrite())

          Button('验证持久化状态')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.verifyGskvPersistence())

          Button('删除 GSKV 存储')
            .width('100%')
            .backgroundColor('#FF5252')
            .onClick(() => this.deleteGskvStore())
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#F3E5F5')
        .borderRadius(8)

        // 结果展示
        if (this.resultMsg) {
          Column({ space: 8 }) {
            Text('操作结果')
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
            Text(this.resultMsg)
              .fontSize(13)
              .fontFamily('monospace')
              .padding(12)
              .width('100%')
              .backgroundColor('#E8F5E9')
              .borderRadius(6)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }

        // API 说明
        Column({ space: 8 }) {
          Text('API 说明').fontSize(14).fontWeight(FontWeight.Bold)
          Text('• isStorageTypeSupported: 检测存储模式是否支持').fontSize(12).fontColor('#666666')
          Text('• Options.storageType: 指定存储模式').fontSize(12).fontColor('#666666')
          Text('• XML 模式: 数据 XML 格式存储，需 flush 落盘').fontSize(12).fontColor('#666666')
          Text('• GSKV 模式: GSKV 数据库存储，实时落盘').fontSize(12).fontColor('#666666')
          Text('• 两种模式不支持中途切换，需删除后重新创建').fontSize(12).fontColor('#FF9800')
          Text('• GSKV 模式在进程退出时推荐调用 removePreferencesFromCache').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)

        // 模式对比
        Column({ space: 8 }) {
          Text('存储模式对比').fontSize(14).fontWeight(FontWeight.Bold)
          Text('XML 模式:').fontSize(12).fontColor('#007DFF').fontWeight(FontWeight.Bold)
          Text('  - 文件格式: XML').fontSize(12).fontColor('#666666')
          Text('  - 落盘方式: 需手动调用 flush').fontSize(12).fontColor('#666666')
          Text('  - 适用场景: 少量数据、简单配置').fontSize(12).fontColor('#666666')
          Text('').fontSize(8)
          Text('GSKV 模式:').fontSize(12).fontColor('#9C27B0').fontWeight(FontWeight.Bold)
          Text('  - 文件格式: GSKV 数据库').fontSize(12).fontColor('#666666')
          Text('  - 落盘方式: 实时落盘，无需 flush').fontSize(12).fontColor('#666666')
          Text('  - 适用场景: 频繁读写、大量数据').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .padding(20)
    }
  }
}

export { PreferencesStorageMode }
