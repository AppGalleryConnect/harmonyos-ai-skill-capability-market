import { Want, wantConstant } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

/**
 * Want 数据传递
 *
 * 场景：通过 Want 传递各种类型的数据（字符串、数字、布尔、对象、数组）
 *
 * 元服务支持情况：支持 (API 11+)
 * 注意：Want 字段中支持传递的最大数据为 100KB
 */

@Entry
@ComponentV2
struct AbilityKitWantDataTransfer {
  @Local bundleName: string = 'com.example.myapplication'
  @Local abilityName: string = 'EntryAbility'
  @Local moduleName: string = 'entry'
  @Local stringParam: string = 'Hello World'
  @Local numberParam: number = 100
  @Local doubleParam: number = 99.99
  @Local boolParam: boolean = true
  @Local result: string = ''
  @Local loading: boolean = false
  @Local showResult: boolean = false

  private DOMAIN: number = 0x0000
  private TAG: string = '[WantDataTransfer]'

  build() {
    Column() {
      this.TitleBar()

      Scroll() {
        Column({ space: 12 }) {
          this.DescriptionCard()

          this.TargetCard()

          this.DataTypeCards()

          this.ActionCard()

          if (this.showResult) {
            this.ResultCard()
          }

          this.ApiNoteCard()
        }
        .padding(16)
      }
      .scrollable(ScrollDirection.Vertical)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .layoutWeight(1)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F5F5F5')
  }

  @Builder
  TitleBar() {
    Row() {
      Text('Want 数据传递')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')

      if (this.loading) {
        LoadingProgress()
          .width(20)
          .height(20)
          .color('#007DFF')
          .margin({ left: 12 })
      }
    }
    .width('100%')
    .height(56)
    .padding({ left: 16, right: 16 })
    .backgroundColor('#FFFFFF')
    .border({ width: { bottom: 1 }, color: '#E5E5E5' })
  }

  @Builder
  DescriptionCard() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 8 })

      Text('Want 是对象间信息传递的载体，用于应用组件间的信息传递。支持传递字符串、数字、布尔、对象、数组等类型的数据。')
        .fontSize(13)
        .fontColor('#666666')
        .lineHeight(20)
        .width('100%')
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
    .margin({ top: 8 })
  }

  @Builder
  TargetCard() {
    Column() {
      Text('目标组件配置')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('bundleName')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: 'com.example.myapplication', text: this.bundleName })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.bundleName = value
          })
      }
      .width('100%')

      Row() {
        Text('abilityName')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: 'EntryAbility', text: this.abilityName })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.abilityName = value
          })
      }
      .width('100%')
      .margin({ top: 8 })

      Row() {
        Text('moduleName')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: 'entry (可选)', text: this.moduleName })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.moduleName = value
          })
      }
      .width('100%')
      .margin({ top: 8 })
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  DataTypeCards() {
    Column({ space: 12 }) {
      // 字符串参数
      Column() {
        Text('字符串参数')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
          .margin({ bottom: 8 })

        TextInput({ placeholder: '字符串值', text: this.stringParam })
          .width('100%')
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.stringParam = value
          })
      }
      .width('100%')
      .padding(16)
      .backgroundColor('#FFFFFF')
      .borderRadius(12)

      // 数字参数
      Column() {
        Text('数字参数')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
          .margin({ bottom: 8 })

        Row({ space: 12 }) {
          TextInput({ placeholder: '整数', text: this.numberParam.toString() })
            .layoutWeight(1)
            .height(40)
            .type(InputType.Number)
            .onChange((value: string) => {
              this.numberParam = parseInt(value) || 0
            })

          TextInput({ placeholder: '浮点数', text: this.doubleParam.toString() })
            .layoutWeight(1)
            .height(40)
            .type(InputType.Number)
            .onChange((value: string) => {
              this.doubleParam = parseFloat(value) || 0
            })
        }
        .width('100%')
      }
      .width('100%')
      .padding(16)
      .backgroundColor('#FFFFFF')
      .borderRadius(12)

      // 布尔参数
      Column() {
        Text('布尔参数')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
          .margin({ bottom: 8 })

        Row() {
          Toggle({ type: ToggleType.Switch, isOn: this.boolParam })
            .onChange((isOn: boolean) => {
              this.boolParam = isOn
            })

          Text(this.boolParam ? 'true' : 'false')
            .fontSize(14)
            .fontColor('#666666')
            .margin({ left: 12 })
        }
        .width('100%')
      }
      .width('100%')
      .padding(16)
      .backgroundColor('#FFFFFF')
      .borderRadius(12)

      // 对象和数组参数展示
      Column() {
        Text('对象/数组参数')
          .fontSize(14)
          .fontColor('#333333')
          .width('100%')
          .margin({ bottom: 8 })

        Text('Want 还支持传递对象和数组类型，详见 API 文档。')
          .fontSize(13)
          .fontColor('#999999')
          .width('100%')
      }
      .width('100%')
      .padding(16)
      .backgroundColor('#FFFFFF')
      .borderRadius(12)
    }
    .width('100%')
  }

  @Builder
  ActionCard() {
    Row({ space: 12 }) {
      Button('构建 Want')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#FFFFFF')
        .backgroundColor('#007DFF')
        .borderRadius(8)
        .onClick(() => {
          this.buildAndShowWant()
        })

      Button('清空结果')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#666666')
        .backgroundColor('#FFFFFF')
        .border({ width: 1, color: '#E5E5E5' })
        .borderRadius(8)
        .onClick(() => {
          this.result = ''
          this.showResult = false
        })
    }
    .width('100%')
    .padding({ top: 8 })
  }

  @Builder
  ResultCard() {
    Column() {
      Text('Want 结构')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 8 })

      Text(this.result)
        .fontSize(13)
        .fontColor('#333333')
        .lineHeight(20)
        .width('100%')
        .padding(12)
        .backgroundColor('#F5F5F5')
        .borderRadius(6)
        .maxLines(20)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  ApiNoteCard() {
    Column() {
      Text('注意事项')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 8 })

      Column({ space: 6 }) {
        this.NoteItem('Want 字段最大数据限制为 100KB')
        this.NoteItem('使用 parameters 字段传递自定义参数')
        this.NoteItem('可使用 wantConstant.Params 常量键')
        this.NoteItem('元服务不支持 startAbility 启动第三方应用')
      }
      .width('100%')
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFF8E1')
    .borderRadius(12)
  }

  @Builder
  NoteItem(text: string) {
    Text(text)
      .fontSize(12)
      .fontColor('#8B7355')
      .lineHeight(18)
      .width('100%')
  }

  private buildAndShowWant(): void {
    this.loading = true

    try {
      const want: Want = {
        deviceId: '',
        bundleName: this.bundleName,
        abilityName: this.abilityName,
        moduleName: this.moduleName || undefined,
        parameters: {
          'keyString': this.stringParam,
          'keyInt': this.numberParam,
          'keyDouble': this.doubleParam,
          'keyBool': this.boolParam,
          [wantConstant.Params.CONTENT_TITLE_KEY]: '通过 Want 传递数据',
          'keyArray': ['item1', 'item2', 'item3'],
          'keyObject': {
            'objKey': 'objValue',
            'objNumber': 42
          }
        }
      }

      this.result = JSON.stringify(want, null, 2)
      this.showResult = true

      hilog.info(this.DOMAIN, this.TAG, 'Want built: %{public}s', this.result)
    } catch (err) {
      const error = err as BusinessError
      this.result = `构建失败!\ncode: ${error.code}\nmessage: ${error.message}`
      this.showResult = true

      hilog.error(this.DOMAIN, this.TAG, 'Build Want failed: %{public}s', JSON.stringify(error))
    } finally {
      this.loading = false
    }
  }
}