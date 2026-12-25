/**
 * PreferencesChangeListener — 元服务首选项：数据变更监听
 *
 * 演示 Preferences 的数据变更监听：
 * - on('change'): 监听任意键变更
 * - on('dataChange'): 精确订阅指定键变更
 * - off('change'): 取消变更监听
 * - off('dataChange'): 取消精确订阅
 */
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct PreferencesChangeListener {
  @Local resultMsg: string = ''
  @Local changeLog: string = ''
  @Local inputKey: string = 'config_key'
  @Local inputValue: string = 'test_value'
  @Local isListeningChange: boolean = false
  @Local isListeningDataChange: boolean = false
  @Local subscribeKeysInput: string = 'key1,key2'

  private preferencesName: string = 'listener_store'
  private changeObserver: ((key: string) => void) | null = null
  private dataChangeObserver: ((data: Record<string, preferences.ValueType>) => void) | null = null

  /**
   * 订阅所有数据变更
   */
  private subscribeChange(): void {
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      if (this.changeObserver) {
        store.off('change', this.changeObserver)
      }

      this.changeObserver = (key: string) => {
        this.changeLog += `[${new Date().toLocaleTimeString()}] 键 "${key}" 发生变更\n`
      }

      store.on('change', this.changeObserver)
      this.isListeningChange = true
      this.resultMsg = '已订阅所有数据变更\n修改任意键值后调用 flush 即可触发'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `订阅失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 取消订阅所有数据变更
   */
  private unsubscribeChange(): void {
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      if (this.changeObserver) {
        store.off('change', this.changeObserver)
        this.changeObserver = null
      }

      this.isListeningChange = false
      this.resultMsg = '已取消订阅所有数据变更'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `取消订阅失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 订阅指定键的变更
   */
  private subscribeDataChange(): void {
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let keys = this.subscribeKeysInput.split(',').map(k => k.trim()).filter(k => k.length > 0)

      if (keys.length === 0) {
        this.resultMsg = '请输入要订阅的键'
        return
      }

      if (this.dataChangeObserver) {
        store.off('dataChange', keys, this.dataChangeObserver)
      }

      this.dataChangeObserver = (data: Record<string, preferences.ValueType>) => {
        let logEntries: string[] = []
        let keys = Object.keys(data)
        for (let i = 0; i < keys.length; i++) {
          logEntries.push(`${keys[i]}: ${data[keys[i]]}`)
        }
        this.changeLog += `[${new Date().toLocaleTimeString()}] 精确订阅触发: ${logEntries.join(', ')}\n`
      }

      store.on('dataChange', keys, this.dataChangeObserver)
      this.isListeningDataChange = true
      this.resultMsg = `已订阅指定键变更: [${keys.join(', ')}]\n仅这些键变更时才会触发`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `订阅失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 取消订阅指定键的变更
   */
  private unsubscribeDataChange(): void {
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let keys = this.subscribeKeysInput.split(',').map(k => k.trim()).filter(k => k.length > 0)

      if (this.dataChangeObserver) {
        store.off('dataChange', keys, this.dataChangeObserver)
        this.dataChangeObserver = null
      }

      this.isListeningDataChange = false
      this.resultMsg = '已取消订阅指定键变更'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `取消订阅失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 修改数据触发监听
   */
  private async modifyAndFlush(): Promise<void> {
    this.resultMsg = '修改并落盘中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      let value = this.inputValue.trim()

      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      store.putSync(key, value)
      store.flushSync()

      this.resultMsg = `修改并落盘成功\n键: ${key}\n值: ${value}\n注意：监听器在 flush 后触发`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `修改失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 清空变更日志
   */
  private clearLog(): void {
    this.changeLog = ''
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Preferences — 数据变更监听')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('演示数据变更时的监听回调功能')
          .fontSize(13)
          .fontColor('#666666')

        // 监听器状态
        Column({ space: 8 }) {
          Text('监听器状态')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)

          Row({ space: 12 }) {
            Text(`on('change'):`)
              .fontSize(12)
              .fontColor('#666666')
            Text(this.isListeningChange ? '已订阅' : '未订阅')
              .fontSize(12)
              .fontColor(this.isListeningChange ? '#4CAF50' : '#999999')
              .fontWeight(FontWeight.Bold)
          }

          Row({ space: 12 }) {
            Text(`on('dataChange'):`)
              .fontSize(12)
              .fontColor('#666666')
            Text(this.isListeningDataChange ? '已订阅' : '未订阅')
              .fontSize(12)
              .fontColor(this.isListeningDataChange ? '#4CAF50' : '#999999')
              .fontWeight(FontWeight.Bold)
          }
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        // 监听器控制
        Column({ space: 10 }) {
          Text('监听器控制')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)

          // on('change') 控制按钮
          Row({ space: 8 }) {
            Button(this.isListeningChange ? '取消订阅 change' : '订阅所有变更')
              .onClick(() => this.isListeningChange ? this.unsubscribeChange() : this.subscribeChange())
          }
          .width('100%')

          // on('dataChange') 控制按钮
          Row({ space: 8 }) {
            Button(this.isListeningDataChange ? '取消订阅 dataChange' : '订阅指定键')
              .onClick(() => this.isListeningDataChange ? this.unsubscribeDataChange() : this.subscribeDataChange())
          }
          .width('100%')

          // 订阅键输入
          Column({ space: 6 }) {
            Text('要订阅的键（逗号分隔，用于 dataChange）')
              .fontSize(12)
              .fontColor('#666666')
            TextInput({ text: $$this.subscribeKeysInput, placeholder: 'key1,key2' })
              .width('100%')
              .height(48)
          }
          .alignItems(HorizontalAlign.Start)
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#FFF3E0')
        .borderRadius(8)

        // 数据修改区
        Column({ space: 12 }) {
          Text('数据修改')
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

          Button('修改并落盘（触发监听）')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.modifyAndFlush())
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#E3F2FD')
        .borderRadius(8)

        // 变更日志
        Column({ space: 8 }) {
          Row({ space: 8 }) {
            Text('变更日志')
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
            if (this.changeLog) {
              Text('清空')
                .fontSize(12)
                .fontColor('#007DFF')
                .onClick(() => this.clearLog())
            }
          }
          .width('100%')

          if (this.changeLog) {
            Scroll() {
              Text(this.changeLog)
                .fontSize(12)
                .fontFamily('monospace')
                .padding(12)
                .width('100%')
            }
            .scrollable(ScrollDirection.Vertical)
            .scrollBar(BarState.Auto)
            .width('100%')
            .height(120)
            .backgroundColor('#F5F5F5')
            .borderRadius(6)
          } else {
            Text('暂无变更记录')
              .fontSize(12)
              .fontColor('#999999')
              .padding(12)
              .width('100%')
              .textAlign(TextAlign.Center)
              .backgroundColor('#F5F5F5')
              .borderRadius(6)
          }
        }
        .width('100%')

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
          Text('• on("change"): 监听所有键的变更').fontSize(12).fontColor('#666666')
          Text('• on("dataChange", keys): 精确订阅指定键的变更').fontSize(12).fontColor('#666666')
          Text('• off("change"): 取消所有变更监听').fontSize(12).fontColor('#666666')
          Text('• off("dataChange", keys): 取消指定键的订阅').fontSize(12).fontColor('#666666')
          Text('• 监听器在 flush 执行后触发').fontSize(12).fontColor('#666666')
          Text('• 调用 deletePreferences/removePreferencesFromCache 会自动取消订阅').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .padding(20)
    }
  }
}

export { PreferencesChangeListener }
