import { common, OpenLinkOptions, wantConstant, CompletionHandler, bundleManager } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

/**
 * OpenLink 链接跳转
 *
 * 场景：通过 App Linking 或 Deep Linking 方式启动应用/元服务
 *
 * 元服务支持情况：支持 (API 12+)
 * App Linking 需要目标方配置对应的 actions、entities 和 uris 过滤器
 */

@Entry
@ComponentV2
struct AbilityKitOpenLink {
  @Local linkUrl: string = 'https://www.example.com'
  @Local appLinkingOnly: boolean = true
  @Local hideFailureTip: boolean = false
  @Local paramKey: string = 'demo.key'
  @Local paramValue: string = 'demo.value'
  @Local result: string = ''
  @Local loading: boolean = false
  @Local showResult: boolean = false
  @Local showFailureDialog: boolean = false

  private DOMAIN: number = 0x0000
  private TAG: string = '[OpenLink]'

  build() {
    Column() {
      this.TitleBar()

      Scroll() {
        Column({ space: 12 }) {
          this.DescriptionCard()

          this.LinkInputCard()

          this.OptionsCard()

          this.ParametersCard()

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
      Text('openLink 链接跳转')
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

      Text('openLink() 用于通过 App Linking 或 Deep Linking 方式启动应用/元服务。')
        .fontSize(13)
        .fontColor('#666666')
        .lineHeight(20)
        .width('100%')
        .margin({ bottom: 4 })

      Text('App Linking 需要目标方配置对应的 actions、entities 和 uris 过滤器才能处理链接。')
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
  LinkInputCard() {
    Column() {
      Text('链接配置')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('链接地址')
          .fontSize(14)
          .fontColor('#333333')
          .width(70)

        TextInput({ placeholder: 'https://www.example.com', text: this.linkUrl })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.linkUrl = value
          })
      }
      .width('100%')

      // 预设链接示例
      Flex({ wrap: FlexWrap.Wrap }) {
        this.LinkPreset('https://www.huawei.com')
        this.LinkPreset('https://developer.huawei.com')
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
  LinkPreset(url: string) {
    Text(url)
      .fontSize(12)
      .fontColor('#007DFF')
      .padding({ left: 8, right: 8, top: 4, bottom: 4 })
      .backgroundColor('#F0F7FF')
      .borderRadius(4)
      .margin(4)
      .onClick(() => {
        this.linkUrl = url
      })
  }

  @Builder
  OptionsCard() {
    Column() {
      Text('跳转选项')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('appLinkingOnly')
          .fontSize(14)
          .fontColor('#333333')
          .layoutWeight(1)

        Toggle({ type: ToggleType.Switch, isOn: this.appLinkingOnly })
          .onChange((isOn: boolean) => {
            this.appLinkingOnly = isOn
          })
      }
      .width('100%')

      Text('仅通过 App Linking 方式跳转，需要目标方配置 domainVerify=true 的 uris 过滤器')
        .fontSize(12)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 4 })

      Row() {
        Text('hideFailureTip')
          .fontSize(14)
          .fontColor('#333333')
          .layoutWeight(1)

        Toggle({ type: ToggleType.Switch, isOn: this.hideFailureTip })
          .onChange((isOn: boolean) => {
            this.hideFailureTip = isOn
          })
      }
      .width('100%')
      .margin({ top: 12 })

      Text('仅当 appLinkingOnly=false 时生效，隐藏 Deep Linking 失败提示')
        .fontSize(12)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 4 })
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  ParametersCard() {
    Column() {
      Text('传递参数')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Row() {
        Text('参数键')
          .fontSize(14)
          .fontColor('#333333')
          .width(70)

        TextInput({ placeholder: '参数键', text: this.paramKey })
          .layoutWeight(1)
          .height(40)
          .fontSize(14)
          .onChange((value: string) => {
            this.paramKey = value
          })
      }
      .width('100%')

      Row() {
        Text('参数值')
          .fontSize(14)
          .fontColor('#333333')
          .width(70)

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

      Text('参数将放入 parameters 中，可在目标方通过 want.parameters 获取')
        .fontSize(12)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 4 })
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  ActionCard() {
    Row({ space: 12 }) {
      Button('打开链接')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#FFFFFF')
        .backgroundColor('#007DFF')
        .borderRadius(8)
        .enabled(!this.loading)
        .onClick(() => {
          this.callOpenLink()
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
        this.NoteItem('link 必须是标准格式的 URL')
        this.NoteItem('App Linking 需要目标方配置对应的过滤器')
        this.NoteItem('actions 包含 "ohos.want.action.viewData"')
        this.NoteItem('entities 包含 "entity.system.browsable"')
        this.NoteItem('uris 包含 scheme="https" 且 domainVerify=true')
        this.NoteItem('可通过 callback 获取被拉起方的返回结果')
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

  private async callOpenLink() {
    if (!this.linkUrl) {
      this.result = '错误: 链接地址不能为空'
      this.showResult = true
      return
    }

    // URL 格式简单验证
    if (!this.isValidUrl(this.linkUrl)) {
      this.result = '错误: 链接格式不正确，请输入有效的 URL'
      this.showResult = true
      return
    }

    this.loading = true
    this.showResult = false

    try {
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext

      const completionHandler: CompletionHandler = {
        onRequestSuccess: (elementName: bundleManager.ElementName, message: string): void => {
          hilog.info(this.DOMAIN, this.TAG,
            'RequestSuccess: %{public}s - %{public}s',
            `${elementName.bundleName}/${elementName.moduleName}/${elementName.abilityName}`,
            message)
        },
        onRequestFailure: (elementName: bundleManager.ElementName, message: string): void => {
          hilog.error(this.DOMAIN, this.TAG,
            'RequestFailure: %{public}s - %{public}s',
            `${elementName.bundleName}/${elementName.moduleName}/${elementName.abilityName}`,
            message)
        }
      }

      const options: OpenLinkOptions = {
        appLinkingOnly: this.appLinkingOnly,
        hideFailureTipDialog: this.hideFailureTip,
        completionHandler: completionHandler,
        parameters: {}
      }

      if (this.paramKey && this.paramValue) {
        options.parameters![this.paramKey] = this.paramValue
      }
      // 添加常量键示例
      options.parameters![wantConstant.Params.CONTENT_TITLE_KEY] = '通过 openLink 传递'

      hilog.info(this.DOMAIN, this.TAG, 'Calling openLink with url: %{public}s', this.linkUrl)

      await context.openLink(this.linkUrl, options, (err, result) => {
        if (err) {
          this.result = `打开失败!\nerrCode: ${err.code}\nerrMessage: ${err.message}`
        } else {
          this.result = `打开成功!\n` +
            `resultCode: ${result.resultCode}\n` +
            `want: ${JSON.stringify(result.want)}`
        }
        this.showResult = true
      })

      this.result = '链接已打开，结果将通过回调返回'
      this.showResult = true

      hilog.info(this.DOMAIN, this.TAG, 'openLink called successfully')
    } catch (err) {
      const error = err as BusinessError
      this.result = `打开失败!\ncode: ${error.code}\nmessage: ${error.message}`
      this.showResult = true

      hilog.error(this.DOMAIN, this.TAG, 'openLink failed: %{public}s', JSON.stringify(error))
    } finally {
      this.loading = false
    }
  }

  private isValidUrl(url: string): boolean {
    const urlRegex = /^https?:\/\/.+/i
    return urlRegex.test(url)
  }
}