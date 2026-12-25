/**
 * with_theme-custom-colors — WithTheme 自定义主题配色
 * 展示 CustomTheme + CustomColors 实现局部换肤
 * 元服务兼容性: CustomTheme/CustomColors 从 API 12+ 可用 (元服务 API 12+)
 */
import { CustomTheme, CustomColors } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

class BlueColors implements CustomColors {
  fontPrimary: ResourceColor = '#FF007DFF'
  fontEmphasize: ResourceColor = '#FF0055CC'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FF007DFF'
  compBackgroundTertiary: ResourceColor = '#11007DFF'
  compEmphasizeSecondary: ResourceColor = '#33007DFF'
}

class OrangeColors implements CustomColors {
  fontPrimary: ResourceColor = '#FFFF6B00'
  fontEmphasize: ResourceColor = '#FFCC5500'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FFFF6B00'
  compBackgroundTertiary: ResourceColor = '#11FF6B00'
  compEmphasizeSecondary: ResourceColor = '#33FF6B00'
}

class GreenColors implements CustomColors {
  fontPrimary: ResourceColor = '#FF049404'
  fontEmphasize: ResourceColor = '#FF00541F'
  fontOnPrimary: ResourceColor = '#FFFFFFFF'
  backgroundEmphasize: ResourceColor = '#FF049404'
  compBackgroundTertiary: ResourceColor = '#11049404'
  compEmphasizeSecondary: ResourceColor = '#33049404'
}

class PageCustomTheme implements CustomTheme {
  colors?: CustomColors
  constructor(colors: CustomColors) {
    this.colors = colors
  }
}

@ComponentV2
export struct WithThemeCustomColors {
  @Local resultLog: string = '等待操作...'
  @Local themeIndex: number = 0

  private themeNames: string[] = ['系统默认', '蓝色主题', '橙色主题', '绿色主题']
  private themeArray: (CustomTheme | undefined)[] = [
    undefined,
    new PageCustomTheme(new BlueColors()),
    new PageCustomTheme(new OrangeColors()),
    new PageCustomTheme(new GreenColors())
  ]

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('WithTheme 自定义配色')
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

        // ---- 1. 主题切换 ----
        Text('1. 切换自定义主题')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前主题: ${this.themeNames[this.themeIndex]}`)
          .fontSize(14)
          .fontColor('#007DFF')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('系统默认')
            .fontSize(12)
            .backgroundColor(this.themeIndex === 0 ? '#999999' : '#CCCCCC')
            .onClick(() => {
              this.themeIndex = 0
              this.appendLog('切换为系统默认')
            })
          Button('蓝色')
            .fontSize(12)
            .backgroundColor(this.themeIndex === 1 ? '#007DFF' : '#CCCCCC')
            .onClick(() => {
              this.themeIndex = 1
              this.appendLog('切换为蓝色主题')
            })
          Button('橙色')
            .fontSize(12)
            .backgroundColor(this.themeIndex === 2 ? '#FF6B00' : '#CCCCCC')
            .onClick(() => {
              this.themeIndex = 2
              this.appendLog('切换为橙色主题')
            })
          Button('绿色')
            .fontSize(12)
            .backgroundColor(this.themeIndex === 3 ? '#049404' : '#CCCCCC')
            .onClick(() => {
              this.themeIndex = 3
              this.appendLog('切换为绿色主题')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 无 WithTheme 对比区 ----
        Text('2. 无 WithTheme (系统默认配色)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 8 }) {
          Text('Text 组件 (系统配色)')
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
        }
        .width('90%')
        .padding(12)
        .borderRadius(8)
        .backgroundColor('#F0F0F0')

        // ---- 3. WithTheme 自定义配色区 ----
        Text('3. WithTheme 自定义配色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          WithTheme({ theme: this.themeArray[this.themeIndex] }) {
            Column({ space: 8 }) {
              Text(`Text 组件 (${this.themeNames[this.themeIndex]})`)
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
              Divider()
                .width('100%')
              Row({ space: 8 }) {
                Checkbox()
                Checkbox().select(true)
                Radio({ value: 'custom1', group: 'customGroup' }).checked(true)
                Toggle({ type: ToggleType.Switch, isOn: false })
              }
              Progress({ value: 40, total: 100 })
                .width('100%')
              Slider({ value: 50, min: 0, max: 100 })
                .width('100%')
            }
            .width('100%')
            .padding(12)
            .borderRadius(8)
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
          Text('  WithTheme({ theme?: CustomTheme })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('CustomColors 常用属性:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  fontPrimary — 一级文本色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontEmphasize — 高亮文本色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  fontOnPrimary — 一级文本反色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  backgroundEmphasize — 高亮背景色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  compBackgroundTertiary — 三级背景色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  compEmphasizeSecondary — 20%高亮背景')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('CustomTheme 用法:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  class MyTheme implements CustomTheme {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    colors?: CustomColors')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('CustomColors 属性均为可选, 仅需修改需要的 token')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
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
