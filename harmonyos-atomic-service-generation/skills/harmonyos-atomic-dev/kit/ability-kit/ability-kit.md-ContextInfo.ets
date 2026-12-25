import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

/**
 * UIAbilityContext 上下文信息
 *
 * 场景：获取 UIAbility 的能力信息、HAP 模块信息、运行环境配置等
 *
 * 元服务支持情况：支持 (API 11+)
 * abilityInfo: API 11+
 * currentHapModuleInfo: API 11+
 * config: API 11+
 * windowStage: API 12+
 */

@Entry
@ComponentV2
struct AbilityKitContextInfo {
  @Local bundleName: string = ''
  @Local abilityName: string = ''
  @Local moduleName: string = ''
  @Local label: string = ''
  @Local language: string = ''
  @Local colorMode: string = ''
  @Local windowStageInfo: string = ''
  @Local loading: boolean = false
  @Local showDetails: boolean = false

  private DOMAIN: number = 0x0000
  private TAG: string = '[ContextInfo]'

  build() {
    Column() {
      this.TitleBar()

      Scroll() {
        Column({ space: 12 }) {
          this.DescriptionCard()

          this.AbilityInfoCard()

          this.ModuleInfoCard()

          this.ConfigCard()

          this.ActionCard()

          if (this.showDetails) {
            this.DetailsCard()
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
      Text('UIAbilityContext 信息')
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

      Text('UIAbilityContext 是 UIAbility 组件的上下文，通过它可以获取组件信息、应用信息、拉起其他组件等。')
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
  AbilityInfoCard() {
    Column() {
      Text('AbilityInfo (支持 API 11+)')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      this.InfoRow('Bundle Name', this.bundleName)
      this.InfoRow('Ability Name', this.abilityName)
      this.InfoRow('Module Name', this.moduleName)
      this.InfoRow('Label', this.label)
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  ModuleInfoCard() {
    Column() {
      Text('HapModuleInfo (支持 API 11+)')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      Text('当前 UIAbility 所属 HAP 的模块信息，可从 context.currentHapModuleInfo 获取')
        .fontSize(13)
        .fontColor('#666666')
        .lineHeight(20)
        .width('100%')
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  ConfigCard() {
    Column() {
      Text('Configuration (支持 API 11+)')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 12 })

      this.InfoRow('Language', this.language)
      this.InfoRow('Color Mode', this.colorMode)

      Text('windowStage (支持 API 12+)')
        .fontSize(14)
        .fontColor('#333333')
        .width('100%')
        .margin({ top: 8 })
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
    .borderRadius(12)
  }

  @Builder
  InfoRow(label: string, value: string) {
    Row() {
      Text(label)
        .fontSize(14)
        .fontColor('#666666')
        .width(100)

      Text(value || '-')
        .fontSize(14)
        .fontColor('#333333')
        .layoutWeight(1)
        .textAlign(TextAlign.End)
    }
    .width('100%')
    .margin({ bottom: 6 })
  }

  @Builder
  ActionCard() {
    Row({ space: 12 }) {
      Button('获取上下文信息')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#FFFFFF')
        .backgroundColor('#007DFF')
        .borderRadius(8)
        .enabled(!this.loading)
        .onClick(() => {
          this.fetchContextInfo()
        })

      Button('隐藏详情')
        .layoutWeight(1)
        .height(44)
        .fontSize(15)
        .fontColor('#666666')
        .backgroundColor('#FFFFFF')
        .border({ width: 1, color: '#E5E5E5' })
        .borderRadius(8)
        .onClick(() => {
          this.showDetails = false
        })
    }
    .width('100%')
    .padding({ top: 8 })
  }

  @Builder
  DetailsCard() {
    Column() {
      Text('详细信息')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#000000')
        .width('100%')
        .margin({ bottom: 8 })

      Text(this.windowStageInfo)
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
        this.NoteItem('getUIContext().getHostContext() 获取 UIAbilityContext')
        this.NoteItem('元服务中 UIAbilityContext 继承自 FormExtensionContext')
        this.NoteItem('windowStage 仅支持在主线程调用')
        this.NoteItem('context 可用于拉起其他组件、访问系统服务等')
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

  private fetchContextInfo(): void {
    this.loading = false
    this.showDetails = false

    try {
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext

      // 获取 AbilityInfo
      if (context.abilityInfo) {
        this.bundleName = context.abilityInfo.bundleName || ''
        this.abilityName = context.abilityInfo.name || ''
        this.moduleName = context.abilityInfo.moduleName || ''
        this.label = context.abilityInfo.label || ''
      }

      // 获取 Configuration
      if (context.config) {
        this.language = context.config.language || ''
        this.colorMode = this.getColorModeText(context.config.colorMode)
      }

      // 获取 WindowStage 信息
      if (context.windowStage) {
        this.windowStageInfo = `windowStage 存在\n` +
          `可通过 windowStage 操作窗口，如获取主窗口、设置透明背景等`
      } else {
        this.windowStageInfo = 'windowStage 不可用 (需要 API 12+)'
      }

      this.showDetails = true

      hilog.info(this.DOMAIN, this.TAG, 'Context info fetched: bundleName=%{public}s', this.bundleName)
    } catch (err) {
      const error = err as BusinessError
      hilog.error(this.DOMAIN, this.TAG, 'Fetch context info failed: %{public}s', JSON.stringify(error))
    } finally {
      this.loading = false
    }
  }

  private getColorModeText(mode: number | undefined): string {
    switch (mode) {
      case 0:
        return 'Light'
      case 1:
        return 'Dark'
      default:
        return `Unknown (${mode})`
    }
  }
}