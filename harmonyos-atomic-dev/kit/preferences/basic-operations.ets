/**
 * PreferencesBasicOperations — 元服务首选项：基础读写操作
 *
 * 演示 Preferences 的核心功能：
 * - getPreferencesSync 创建实例
 * - putSync 写入数据
 * - getSync 读取数据
 * - deleteSync 删除指定键
 * - hasSync 检查键是否存在
 */
import { preferences } from '@kit.ArkData'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct PreferencesBasicOperations {
  @Local inputKey: string = 'user_name'
  @Local inputValue: string = '张三'
  @Local inputNumber: number = 25
  @Local inputBoolean: boolean = true
  @Local resultMsg: string = ''
  @Local valueType: 'string' | 'number' | 'boolean' = 'string'

  private preferencesName: string = 'user_store'

  /**
   * 写入数据到 Preferences
   */
  private async putData(): Promise<void> {
    this.resultMsg = '写入中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      switch (this.valueType) {
        case 'string':
          store.putSync(key, this.inputValue)
          break
        case 'number':
          store.putSync(key, this.inputNumber)
          break
        case 'boolean':
          store.putSync(key, this.inputBoolean)
          break
      }

      store.flushSync()
      this.resultMsg = `写入成功\n键: ${key}\n值: ${this.getValueDisplay()}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `写入失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 从 Preferences 读取数据
   */
  private async getData(): Promise<void> {
    this.resultMsg = '读取中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      let hasKey = store.hasSync(key)
      if (!hasKey) {
        this.resultMsg = `键 "${key}" 不存在`
        return
      }

      let value: preferences.ValueType = store.getSync(key, '')
      this.resultMsg = `读取成功\n键: ${key}\n值: ${value}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `读取失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 删除指定键的数据
   */
  private async deleteData(): Promise<void> {
    this.resultMsg = '删除中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      store.deleteSync(key)
      store.flushSync()
      this.resultMsg = `删除成功，键: ${key}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `删除失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 检查键是否存在
   */
  private async checkKey(): Promise<void> {
    this.resultMsg = '检查中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      let store = preferences.getPreferencesSync(context, { name: this.preferencesName })

      let key = this.inputKey.trim()
      if (!key) {
        this.resultMsg = '请输入键名'
        return
      }

      let hasKey = store.hasSync(key)
      this.resultMsg = `键 "${key}" ${hasKey ? '存在' : '不存在'}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `检查失败 [${err.code}]: ${err.message}`
    }
  }

  /**
   * 删除整个 Preferences 实例
   */
  private async deleteStore(): Promise<void> {
    this.resultMsg = '删除中...'
    try {
      let context = this.getUIContext().getHostContext() as common.UIAbilityContext
      await preferences.deletePreferences(context, this.preferencesName)
      this.resultMsg = `已删除 Preferences 实例: ${this.preferencesName}`
    } catch (error) {
      let err = error as BusinessError
      this.resultMsg = `删除失败 [${err.code}]: ${err.message}`
    }
  }

  private getValueDisplay(): string {
    switch (this.valueType) {
      case 'string':
        return this.inputValue
      case 'number':
        return this.inputNumber.toString()
      case 'boolean':
        return this.inputBoolean.toString()
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Preferences — 基础读写操作')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)

        Text('演示首选项的增删改查核心功能')
          .fontSize(13)
          .fontColor('#666666')

        // 参数控制区
        Column({ space: 12 }) {
          Text('参数设置').fontSize(14).fontWeight(FontWeight.Bold)

          // 键名输入
          Column({ space: 6 }) {
            Text('键名')
              .fontSize(12)
              .fontColor('#666666')
            TextInput({ text: $$this.inputKey, placeholder: '输入键名' })
              .width('100%')
              .height(48)
          }
          .alignItems(HorizontalAlign.Start)

          // 值类型选择
          Row({ space: 12 }) {
            Text('值类型:').fontSize(12).fontColor('#666666')
            Select([
              { value: 'string' },
              { value: 'number' },
              { value: 'boolean' }
            ])
              .selected(this.valueType === 'string' ? 0 : this.valueType === 'number' ? 1 : 2)
              .onSelect((index: number) => {
                this.valueType = index === 0 ? 'string' : index === 1 ? 'number' : 'boolean'
              })
          }

          // 值输入（根据类型显示）
          if (this.valueType === 'string') {
            Column({ space: 6 }) {
              Text('字符串值')
                .fontSize(12)
                .fontColor('#666666')
              TextInput({ text: $$this.inputValue, placeholder: '输入字符串值' })
                .width('100%')
                .height(48)
            }
            .alignItems(HorizontalAlign.Start)
          } else if (this.valueType === 'number') {
            Column({ space: 6 }) {
              Text('数字值')
                .fontSize(12)
                .fontColor('#666666')
              TextInput({ text: this.inputNumber.toString(), placeholder: '输入数字值' })
                .type(InputType.Number)
                .width('100%')
                .height(48)
                .onChange((value: string) => {
                  let num = Number(value)
                  if (!isNaN(num)) {
                    this.inputNumber = num
                  }
                })
            }
            .alignItems(HorizontalAlign.Start)
          } else if (this.valueType === 'boolean') {
            Row({ space: 12 }) {
              Text('布尔值:')
                .fontSize(12)
                .fontColor('#666666')
              Toggle({ type: ToggleType.Switch, isOn: this.inputBoolean })
                .onChange((isOn: boolean) => {
                  this.inputBoolean = isOn
                })
            }
          }
        }
        .width('100%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        // 操作按钮
        Column({ space: 10 }) {
          Button('写入数据')
            .width('100%')
            .onClick(() => this.putData())

          Button('读取数据')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.getData())

          Button('检查键是否存在')
            .width('100%')
            .backgroundColor('#00D4AA')
            .onClick(() => this.checkKey())

          Button('删除指定键')
            .width('100%')
            .backgroundColor('#FF9800')
            .onClick(() => this.deleteData())

          Button('删除整个 Preferences')
            .width('100%')
            .backgroundColor('#FF5252')
            .onClick(() => this.deleteStore())
        }
        .width('100%')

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
          Text('• getPreferencesSync: 同步获取 Preferences 实例').fontSize(12).fontColor('#666666')
          Text('• putSync: 写入键值对到缓存').fontSize(12).fontColor('#666666')
          Text('• getSync: 读取指定键的值').fontSize(12).fontColor('#666666')
          Text('• deleteSync: 删除指定键').fontSize(12).fontColor('#666666')
          Text('• hasSync: 检查键是否存在').fontSize(12).fontColor('#666666')
          Text('• flushSync: 将缓存数据落盘').fontSize(12).fontColor('#666666')
          Text('• deletePreferences: 删除整个 Preferences 实例').fontSize(12).fontColor('#666666')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .padding(20)
    }
  }
}

export { PreferencesBasicOperations }
