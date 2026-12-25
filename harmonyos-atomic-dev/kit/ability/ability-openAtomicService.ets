import { BusinessError } from '@kit.BasicServicesKit'
import { AtomicServiceOptions, common, wantConstant } from '@kit.AbilityKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

/**
 * OpenAtomicService 拉起元服务
 *
 * 场景：通过 appId 拉起指定的元服务，支持传递参数和获取返回结果
 *
 * 元服务支持情况：支持 (API 12+)
 */

@Entry
@ComponentV2
struct AbilityKitOpenAtomicService {
  @Local appId: string = '123456' // 目标元服务的appId，需要替换为实际值
  @Local displayId: number = 0
  @Local flags: number = wantConstant.Flags.FLAG_INSTALL_ON_DEMAND
  @Local paramKey: string = 'demo.key'
  @Local paramValue: string = 'demo.value'
  @Local result: string = ''
  @Local loading: boolean = false
  @Local showResult: boolean = false

  private DOMAIN: number = 0x0000
  private TAG: string = '[OpenAtomicService]'

  build() {
    Column() {
      this.TitleBar()

      Scroll() {
        Column({ space: 12 }) {
          this.DescriptionCard()

          this.InputCard()

          this.OptionsCard()

          this.ActionCard()

          if (this.showResult) {
            this.ResultCard()
          }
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
      Text('openAtomicService')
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

      Text('openAtomicService() 用于启动一个独立窗口的元服务。通过 appId 唯一标识目标元服务，支持传递参数并接收返回结果。')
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
  InputCard() {
    Column() {
      Text('目标元服务配置')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('appId')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: '请输入目标元服务appId', text: this.appId })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.appId = value
          })
      }
      .width('100%')

      Row() {
        Text('参数键')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: '参数键', text: this.paramKey })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.paramKey = value
          })
      }
      .width('100%')
      .margin({ top: 8 })

      Row() {
        Text('参数值')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: '参数值', text: this.paramValue })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.paramValue = value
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
  OptionsCard() {
    Column() {
      Text('启动选项')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('displayId')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        TextInput({ placeholder: '0', text: this.displayId.toString() })
          .layoutWeight(1)
          .height(40)
          .type(InputType.Number)
          .onChange((value: string) => {
            this.displayId = parseInt(value) || 0
          })
      }
      .width('100%')

      Row() {
        Text('flags')
          .fontSize(14)
          .fontColor('#333333')
          .width(80)

        Select([
          { value: 'FLAG_INSTALL_ON_DEMAND', icon: '' }
        ])
          .selected(0)
          .layoutWeight(1)
          .height(40)
          .onSelect((index: number) => {
            this.flags = wantConstant.Flags.FLAG_INSTALL_ON_DEMAND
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
  ActionCard() {
    Row({ space: 12 }) {
      Button('拉起元服务')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#FFFFFF')
        .backgroundColor('#007DFF')
        .borderRadius(8)
        .enabled(!this.loading)
        .onClick(() => {
          this.callOpenAtomicService()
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
      Text('调用结果')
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
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  private async callOpenAtomicService() {
    if (!this.appId) {
      this.result = '错误: appId 不能为空'
      this.showResult = true
      return
    }

    this.loading = true
    this.showResult = false

    try {
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext

      const options: AtomicServiceOptions = {
        displayId: this.displayId,
        flags: this.flags,
        parameters: {}
      }

      if (this.paramKey && this.paramValue) {
        options.parameters![this.paramKey] = this.paramValue
      }

      hilog.info(this.DOMAIN, this.TAG, 'Calling openAtomicService with appId: %{public}s', this.appId)

      const result = await context.openAtomicService(this.appId, options)

      this.result = `拉起成功!\n` +
        `resultCode: ${result.resultCode}\n` +
        `want: ${JSON.stringify(result.want)}`
      this.showResult = true

      hilog.info(this.DOMAIN, this.TAG, 'openAtomicService succeed: %{public}s', JSON.stringify(result))
    } catch (err) {
      const error = err as BusinessError
      this.result = `拉起失败!\n` +
        `code: ${error.code}\n` +
        `message: ${error.message}`
      this.showResult = true

      hilog.error(this.DOMAIN, this.TAG, 'openAtomicService failed: %{public}s', JSON.stringify(error))
    } finally {
      this.loading = false
    }
  }
}