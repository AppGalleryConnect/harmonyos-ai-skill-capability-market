/**
 * PreferencesCacheManage — 元服务首选项：缓存管理
 *
 * 演示 Preferences 的缓存管理：
 * - removePreferencesFromCacheSync: 从缓存移除实例
 * - flushSync/flush: 将缓存数据落盘
 * - removePreferencesFromCache 和 deletePreferences 的区别
 */
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct PreferencesCacheManage {
  @Local resultMsg: string = ''
  @Local inputKey: string = 'cache_key'
  @Local inputValue: string = 'cache_value'
  @Local currentCacheInfo: string = ''
  @Local useAsyncFlush: boolean = false

  private preferencesName: string = 'cache_store'

  /**
   * 写入数据到缓存（不落盘）
   */
  private async writeToCache(): Promise<void> {
    this.resultMsg = '写入中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      store.putSync(key, this.inputValue)
      this.resultMsg = `写入缓存成功（未落盘）\n键: ${key}\n值: ${this.inputValue}\n注意: 数据仅在内存中，需 flush 后才持久化`
      this.updateCacheInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 执行落盘操作
   */
  private async doFlush(): Promise<void> {
    this.resultMsg = '落盘中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      if (this.useAsyncFlush) {
        store.flush().then(() => {
          this.resultMsg = '异步落盘成功\n数据已从内存写入持久化文件'
          this.updateCacheInfo()
        }).catch((err: BusinessError) => {
          this.resultMsg = `异步落盘失败 [${err.code}]: ${err.message}`
        })
      } else {
        store.flushSync()
        this.resultMsg = '同步落盘成功\n数据已从内存写入持久化文件'
        this.updateCacheInfo()
      }
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `落盘失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 从缓存中移除 Preferences 实例
   */
  private async removeFromCache(): Promise<void> {
    this.resultMsg = '移除缓存中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      preferences.removePreferencesFromCacheSync(context, this.preferencesName)
      this.resultMsg = `已从缓存移除 Preferences 实例: ${this.preferencesName}\n\n下次 getPreferences 会重新读取持久化文件`
      this.updateCacheInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `移除缓存失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 使用 Options 参数从缓存移除
   */
  private async removeFromCacheWithOptions(): Promise<void> {
    this.resultMsg = '移除缓存中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      let options: preferences.Options = { name: this.preferencesName }
      preferences.removePreferencesFromCacheSync(context, options)
      this.resultMsg = `已从缓存移除 Preferences 实例: ${this.preferencesName}\n使用 Options 参数方式`
      this.updateCacheInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `移除缓存失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 删除 Preferences 实例（包括持久化文件）
   */
  private async deleteStore(): Promise<void> {
    this.resultMsg = '删除中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      await preferences.deletePreferences(context, this.preferencesName)
      this.resultMsg = `已删除 Preferences 实例及其持久化文件: ${this.preferencesName}\n\n注意: 数据永久删除，无法恢复`
      this.updateCacheInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `删除失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 验证数据是否持久化
   */
  private async verifyPersistence(): Promise<void> {
    this.resultMsg = '验证中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext

      // 先移除缓存，确保从持久化文件读取
      preferences.removePreferencesFromCacheSync(context, this.preferencesName)

      // 重新获取实例（从持久化文件）
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      let hasKey = store.hasSync(key)

      if (hasKey) {
        let value = store.getSync(key, '')
        this.resultMsg = `数据已持久化\n键: ${key}\n值: ${value}\n\n重新从缓存获取后仍能读取到数据`
      } else {
        this.resultMsg = `数据未持久化或键 "${key}" 不存在\n请确保已执行 flush 落盘操作`
      }

      this.updateCacheInfo()
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `验证失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 更新缓存信息显示
   */
  private updateCacheInfo(): void {
    this.currentCacheInfo = `Preferences 实例名: ${this.preferencesName}\n` +
      `注意: removePreferencesFromCache 后需要重新 getPreferences 获取新实例`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Preferences — 缓存管理')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('演示缓存移除、数据落盘等缓存管理操作')
          .fontSize(13)
          .fontColor('#666666')

        // 缓存信息
        Column({ space: 6 }) {
          Text('当前操作')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
          Text(this.currentCacheInfo || '暂无操作')
            .fontSize(12)
            .fontFamily('monospace')
            .fontColor('#666666')
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        // 数据操作区
        Column({ space: 12 }) {
          Text('数据写入与落盘')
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

          // 落盘模式选择
          Row({ space: 12 }) {
            Text('落盘方式:')
              .fontSize(12)
              .fontColor('#666666')
            Select([
              { value: '同步 flushSync' },
              { value: '异步 flush' }
            ])
              .selected(this.useAsyncFlush ? 1 : 0)
              .onSelect((index: number) => {
                this.useAsyncFlush = index === 1
              })
          }

          Button('写入缓存（不落盘）')
            .width('100%')
            .onClick(() => this.writeToCache())

          Button(this.useAsyncFlush ? '异步落盘 flush()' : '同步落盘 flushSync()')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.doFlush())
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#E3F2FD')
        .borderRadius(8)

        // 缓存管理操作区
        Column({ space: 10 }) {
          Text('缓存与实例管理')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)

          Button('从缓存移除实例（保留文件）')
            .width('100%')
            .onClick(() => this.removeFromCache())

          Button('从缓存移除（Options 方式）')
            .width('100%')
            .backgroundColor('#00D4AA')
            .onClick(() => this.removeFromCacheWithOptions())

          Button('删除实例（包括持久化文件）')
            .width('100%')
            .backgroundColor('#FF5252')
            .onClick(() => this.deleteStore())
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#FFF3E0')
        .borderRadius(8)

        // 验证操作
        Button('验证数据持久化状态')
          .width('100%')
          .backgroundColor('#FF9800')
          .onClick(() => this.verifyPersistence())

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
          Text('• flushSync/flush: 将缓存数据落盘到持久化文件').fontSize(12).fontColor('#666666')
          Text('• removePreferencesFromCacheSync: 从内存缓存移除实例').fontSize(12).fontColor('#666666')
          Text('• deletePreferences: 删除实例和持久化文件').fontSize(12).fontColor('#666666')
          Text('• putSync 写入到内存，需 flush 才持久化').fontSize(12).fontColor('#666666')
          Text('• removePreferencesFromCache 后，数据已修改但未 flush 的部分会丢失').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)

        // 区别说明
        Column({ space: 8 }) {
          Text('removePreferencesFromCache vs deletePreferences')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
          Text('• removePreferencesFromCache: 仅从内存移除，文件保留').fontSize(12).fontColor('#666666')
          Text('• deletePreferences: 从内存移除且删除持久化文件').fontSize(12).fontColor('#666666')
          Text('• 推荐在进程退出时调用 removePreferencesFromCache 减少下次启动耗时').fontSize(12).fontColor('#FF9800')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .padding(20)
    }
  }
}

export { PreferencesCacheManage }
