/**
 * PreferencesBatchOperations — 元服务首选项：批量操作
 *
 * 演示 Preferences 的批量操作：
 * - getAllSync: 获取所有键值对
 * - clearSync: 清空所有数据
 * - 数组类型数据的读写
 */
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct PreferencesBatchOperations {
  @Local resultMsg: string = ''
  @Local allDataDisplay: string = ''
  @Local batchKeysInput: string = 'key1,key2,key3'
  @Local batchValuesInput: string = 'value1,value2,value3'
  @Local showArrayDemo: boolean = false
  @Local arrayInput: string = 'apple,banana,orange'

  private preferencesName: string = 'batch_store'

  /**
   * 批量写入数据
   */
  private async batchPut(): Promise<void> {
    this.resultMsg = '批量写入中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let keys = this.batchKeysInput.split(',').map(k => k.trim())
      let values = this.batchValuesInput.split(',').map(v => v.trim())

      if (keys.length !== values.length) {
        this.resultMsg = '键的数量必须与值的数量相同'
        return
      }

      for (let i = 0; i < keys.length; i++) {
        store.putSync(keys[i], values[i])
      }

      store.flushSync()
      this.resultMsg = `批量写入成功\n共写入 ${keys.length} 条数据`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `批量写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 获取所有数据
   */
  private async getAllData(): Promise<void> {
    this.resultMsg = '获取中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let allData = store.getAllSync()

      if (Object.keys(allData).length === 0) {
        this.resultMsg = '当前 Preferences 为空'
        this.allDataDisplay = '暂无数据'
        return
      }

      let displayLines: string[] = []
      let keys = Object.keys(allData)
      for (let i = 0; i < keys.length; i++) {
        let value = store.getSync(keys[i], '') as string
        displayLines.push(`${keys[i]}: ${value}`)
      }
      this.allDataDisplay = displayLines.join('\n')
      this.resultMsg = `获取成功\n共 ${keys.length} 条数据`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `获取失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 清空所有数据
   */
  private async clearAll(): Promise<void> {
    this.resultMsg = '清空中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      store.clearSync()
      store.flushSync()

      this.allDataDisplay = '已清空'
      this.resultMsg = '清空所有数据成功'
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `清空失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 写入数组类型数据
   */
  private async putArray(): Promise<void> {
    this.resultMsg = '写入数组中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let arrayValue = this.arrayInput.split(',').map(s => s.trim())

      store.putSync('fruits', arrayValue)
      store.flushSync()

      this.resultMsg = `数组写入成功\n键: fruits\n值: [${arrayValue.join(', ')}]`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `数组写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 读取数组类型数据
   */
  private async getArray(): Promise<void> {
    this.resultMsg = '读取数组中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      if (!store.hasSync('fruits')) {
        this.resultMsg = '数组键 "fruits" 不存在，请先写入'
        return
      }

      let arrayValue = store.getSync('fruits', []) as string[]
      this.resultMsg = `数组读取成功\n键: fruits\n值: [${arrayValue.join(', ')}]`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `数组读取失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 演示数字数组读写
   */
  private async putNumberArray(): Promise<void> {
    this.resultMsg = '写入数字数组中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let numArray: number[] = [1, 2, 3, 4, 5]
      store.putSync('numbers', numArray)
      store.flushSync()

      this.resultMsg = `数字数组写入成功\n键: numbers\n值: [${numArray.join(', ')}]`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `数字数组写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 演示布尔数组读写
   */
  private async putBooleanArray(): Promise<void> {
    this.resultMsg = '写入布尔数组中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let boolArray: boolean[] = [true, false, true]
      store.putSync('flags', boolArray)
      store.flushSync()

      this.resultMsg = `布尔数组写入成功\n键: flags\n值: [${boolArray.join(', ')}]`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `布尔数组写入失败 [${err.code}]: ${err.message}`
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Preferences — 批量操作')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('演示 getAll、clear 和数组类型数据的批量操作')
          .fontSize(13)
          .fontColor('#666666')

        // 数组类型切换
        Row({ space: 12 }) {
          Text('显示数组示例:')
            .fontSize(14)
          Toggle({ type: ToggleType.Switch, isOn: this.showArrayDemo })
            .onChange((isOn: boolean) => {
              this.showArrayDemo = isOn
              this.resultMsg = ''
            })
        }

        // 普通批量操作区
        if (!this.showArrayDemo) {
          Column({ space: 12 }) {
            Text('批量键值操作').fontSize(14).fontWeight(FontWeight.Bold)

            // 键输入
            Column({ space: 6 }) {
              Text('批量键（逗号分隔）')
                .fontSize(12)
                .fontColor('#666666')
              TextInput({ text: $$this.batchKeysInput, placeholder: 'key1,key2,key3' })
                .width('100%')
                .height(48)
            }
            .alignItems(HorizontalAlign.Start)

            // 值输入
            Column({ space: 6 }) {
              Text('批量值（逗号分隔）')
                .fontSize(12)
                .fontColor('#666666')
              TextInput({ text: $$this.batchValuesInput, placeholder: 'value1,value2,value3' })
                .width('100%')
                .height(48)
            }
            .alignItems(HorizontalAlign.Start)

            // 批量操作按钮
            Button('批量写入')
              .width('100%')
              .onClick(() => this.batchPut())

            Button('获取所有数据')
              .width('100%')
              .backgroundColor('#007DFF')
              .onClick(() => this.getAllData())

            Button('清空所有数据')
              .width('100%')
              .backgroundColor('#FF5252')
              .onClick(() => this.clearAll())

            // 所有数据展示
            if (this.allDataDisplay) {
              Column({ space: 6 }) {
                Text('所有数据')
                  .fontSize(14)
                  .fontWeight(FontWeight.Bold)
                Text(this.allDataDisplay)
                  .fontSize(12)
                  .fontFamily('monospace')
                  .width('100%')
                  .padding(12)
                  .backgroundColor('#F5F5F5')
                  .borderRadius(6)
              }
              .width('100%')
              .alignItems(HorizontalAlign.Start)
            }
          }
          .width('100%')
          .padding(16)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
        }

        // 数组类型操作区
        if (this.showArrayDemo) {
          Column({ space: 12 }) {
            Text('数组类型操作').fontSize(14).fontWeight(FontWeight.Bold)

            // 字符串数组输入
            Column({ space: 6 }) {
              Text('字符串数组（逗号分隔）')
                .fontSize(12)
                .fontColor('#666666')
              TextInput({ text: $$this.arrayInput, placeholder: 'apple,banana,orange' })
                .width('100%')
                .height(48)
            }
            .alignItems(HorizontalAlign.Start)

            // 数组操作按钮
            Button('写入字符串数组')
              .width('100%')
              .onClick(() => this.putArray())

            Button('读取字符串数组')
              .width('100%')
              .backgroundColor('#007DFF')
              .onClick(() => this.getArray())

            Button('写入数字数组 [1,2,3,4,5]')
              .width('100%')
              .backgroundColor('#00D4AA')
              .onClick(() => this.putNumberArray())

            Button('写入布尔数组 [true,false,true]')
              .width('100%')
              .backgroundColor('#FF9800')
              .onClick(() => this.putBooleanArray())
          }
          .width('100%')
          .padding(16)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
        }

        // 结果展示区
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
          Text('• getAllSync: 获取所有键值对').fontSize(12).fontColor('#666666')
          Text('• clearSync: 清空所有数据').fontSize(12).fontColor('#666666')
          Text('• 支持的数组类型: string[], number[], boolean[]').fontSize(12).fontColor('#666666')
          Text('• 支持的其他类型: number, string, boolean, Uint8Array, object, bigint').fontSize(12).fontColor('#666666')
          Text('• Key 最大长度: 1024 字节').fontSize(12).fontColor('#666666')
          Text('• Value 最大长度: 16MB').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .padding(20)
    }
  }
}

export { PreferencesBatchOperations }
