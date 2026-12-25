/**
 * with_theme-dynamic-switch — WithTheme 动态切换多套主题
 * 展示运行时动态切换 theme + colorMode 组合
 * 元服务兼容性: WithTheme/CustomTheme 从 API 12+ 可用 (元服务 API 12+)
 */
import { CustomTheme, CustomColors, ThemeControl, Theme } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

class WarmColors implements CustomColors {
  fontPrimary: ResourceColor = '#FF8B4513'
  fontEmphasize: ResourceColor = '#FFD2691E'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FFD2691E'
  compBackgroundTertiary: ResourceColor = '#11D2691E'
  compEmphasizeSecondary: ResourceColor = '#33D2691E'
}

class CoolColors implements CustomColors {
  fontPrimary: ResourceColor = '#FF2E8B57'
  fontEmphasize: ResourceColor = '#FF00695C'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FF2E8B57'
  compBackgroundTertiary: ResourceColor = '#112E8B57'
  compEmphasizeSecondary: ResourceColor = '#332E8B57'
}

class WarmTheme implements CustomTheme {
  colors?: CustomColors
  constructor(colors: CustomColors) {
    this.colors = colors
  }
}

class CoolTheme implements CustomTheme {
  colors?: CustomColors
  constructor(colors: CustomColors) {
    this.colors = colors
  }
}

@ComponentV2
export struct WithThemeDynamicSwitch {
  @Local resultLog: string = '等待操作...'
  @Local useCustomTheme: boolean = false
  @Local isDarkMode: boolean = false
  @Local currentThemeName: string = '系统默认'
  @Local appliedColor: ResourceColor = '#F0F0F0'

  private warmTheme: CustomTheme = new WarmTheme(new WarmColors())
  private coolTheme: CustomTheme = new CoolTheme(new CoolColors())
  @Local customTheme: CustomTheme | undefined = undefined

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('WithTheme 动态切换')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
            .maxLines(10)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. 主题选择 ----
        Text('1. 选择主题风格')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前: ${this.currentThemeName}`)
          .fontSize(14)
          .fontColor('#007DFF')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('系统默认')
            .fontSize(12)
            .backgroundColor(this.currentThemeName === '系统默认' ? '#999999' : '#CCCCCC')
            .onClick(() => {
              this.useCustomTheme = false
              this.customTheme = undefined
              this.currentThemeName = '系统默认'
              this.appendLog('切换为系统默认主题')
            })
          Button('暖色主题')
            .fontSize(12)
            .backgroundColor(this.currentThemeName === '暖色主题' ? '#D2691E' : '#CCCCCC')
            .onClick(() => {
              this.useCustomTheme = true
              this.customTheme = this.warmTheme
              this.currentThemeName = '暖色主题'
              this.appendLog('切换为暖色主题')
            })
          Button('冷色主题')
            .fontSize(12)
            .backgroundColor(this.currentThemeName === '冷色主题' ? '#2E8B57' : '#CCCCCC')
            .onClick(() => {
              this.useCustomTheme = true
              this.customTheme = this.coolTheme
              this.currentThemeName = '冷色主题'
              this.appendLog('切换为冷色主题')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 深浅色模式 ----
        Text('2. 深浅色模式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.isDarkMode })
            .onChange((isOn: boolean) => {
              this.isDarkMode = isOn
              this.appendLog(`深浅色: ${isOn ? 'DARK' : 'LIGHT'}`)
            })
          Text(this.isDarkMode ? 'DARK' : 'LIGHT')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
        }
        .width('90%')

        // ---- 3. 组合效果展示 ----
        Text('3. 主题 + 深浅色组合效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          WithTheme({
            theme: this.customTheme,
            colorMode: this.isDarkMode ? ThemeColorMode.DARK : ThemeColorMode.LIGHT
          }) {
            Column({ space: 12 }) {
              Text(`${this.currentThemeName} · ${this.isDarkMode ? '深色' : '浅色'}`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .width('100%')

              Divider()
                .width('100%')

              Text('文本样式展示')
                .fontSize(14)

              Row({ space: 8 }) {
                Button('NORMAL')
                  .buttonStyle(ButtonStyleMode.NORMAL)
                  .fontSize(12)
                Button('EMPHASIZED')
                  .buttonStyle(ButtonStyleMode.EMPHASIZED)
                  .fontSize(12)
                Button('TEXTUAL')
                  .buttonStyle(ButtonStyleMode.TEXTUAL)
                  .fontSize(12)
              }

              Row({ space: 8 }) {
                Checkbox().select(true)
                Text('Checkbox')
                  .fontSize(13)
                Radio({ value: 'dyn1', group: 'dynGroup' }).checked(true)
                Text('Radio')
                  .fontSize(13)
              }

              Progress({ value: 70, total: 100 })
                .width('100%')
              Slider({ value: 70, min: 0, max: 100 })
                .width('100%')
            }
            .width('100%')
            .padding(12)
            .borderRadius(8)
            .backgroundColor($r('sys.color.background_primary'))
          }
        }
        .width('90%')

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('可用 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  WithTheme({ theme?, colorMode? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('theme 和 colorMode 可同时使用:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  theme 控制自定义配色 (CustomColors)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  colorMode 控制深浅色模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('动态切换:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  @Local customTheme: CustomTheme | undefined')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  赋值新 CustomTheme 实例即可动态切换')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('WithTheme 支持的组件 (21个):')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  Button Text TextInput Search Select')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  Checkbox Radio Slider Progress Toggle')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  Divider Badge Swiper Menu QRCode')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TimePicker DatePicker TextPicker等')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF9E6')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}
