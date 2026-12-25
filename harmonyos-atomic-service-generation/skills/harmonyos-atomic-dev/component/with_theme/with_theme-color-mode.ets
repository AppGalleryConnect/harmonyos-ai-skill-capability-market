/**
 * with_theme-color-mode — WithTheme 局部深浅色模式
 * 展示 colorMode 参数: SYSTEM / LIGHT / DARK 三种模式切换
 * 元服务兼容性: WithTheme 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct WithThemeColorMode {
  @Local resultLog: string = '等待操作...'
  @Local currentMode: ThemeColorMode = ThemeColorMode.SYSTEM

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private modeName(mode: ThemeColorMode): string {
    if (mode === ThemeColorMode.SYSTEM) {
      return 'SYSTEM'
    } else if (mode === ThemeColorMode.LIGHT) {
      return 'LIGHT'
    } else if (mode === ThemeColorMode.DARK) {
      return 'DARK'
    }
    return 'UNKNOWN'
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('WithTheme 深浅色模式')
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

        // ---- 1. 模式切换控制区 ----
        Text('1. 切换 colorMode')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前模式: ${this.modeName(this.currentMode)}`)
          .fontSize(14)
          .fontColor('#007DFF')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Button('SYSTEM')
            .fontSize(13)
            .backgroundColor(this.currentMode === ThemeColorMode.SYSTEM ? '#007DFF' : '#CCCCCC')
            .onClick(() => {
              this.currentMode = ThemeColorMode.SYSTEM
              this.appendLog('切换为 SYSTEM 模式')
            })
          Button('LIGHT')
            .fontSize(13)
            .backgroundColor(this.currentMode === ThemeColorMode.LIGHT ? '#FFB300' : '#CCCCCC')
            .onClick(() => {
              this.currentMode = ThemeColorMode.LIGHT
              this.appendLog('切换为 LIGHT 模式')
            })
          Button('DARK')
            .fontSize(13)
            .backgroundColor(this.currentMode === ThemeColorMode.DARK ? '#333333' : '#CCCCCC')
            .onClick(() => {
              this.currentMode = ThemeColorMode.DARK
              this.appendLog('切换为 DARK 模式')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. WithTheme 作用域效果 ----
        Text('2. WithTheme 作用域效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        // 无 WithTheme 对比区域
        Column() {
          Text('无 WithTheme (系统默认)')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 8 })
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

        // WithTheme 作用域
        Column() {
          WithTheme({ colorMode: this.currentMode }) {
            Column() {
              Text(`WithTheme (${this.modeName(this.currentMode)})`)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .width('100%')
                .margin({ bottom: 8 })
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
            .width('100%')
            .padding(12)
            .borderRadius(8)
            .backgroundColor($r('sys.color.background_primary'))
          }
        }
        .width('90%')

        // ---- 3. 支持的组件展示 ----
        Text('3. 作用域内多种组件效果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column() {
          WithTheme({ colorMode: this.currentMode }) {
            Column({ space: 12 }) {
              Text('Text 组件')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Divider()
                .width('100%')
              Row({ space: 8 }) {
                Checkbox()
                Checkbox().select(true)
                Radio({ value: 'r1', group: 'themeGroup' }).checked(true)
                Toggle({ type: ToggleType.Switch, isOn: true })
              }
              Progress({ value: 60, total: 100 })
                .width('100%')
              Slider({ value: 50, min: 0, max: 100 })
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
          Text('  WithTheme({ colorMode: ThemeColorMode })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('ThemeColorMode 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  SYSTEM — 跟随系统深浅色 (默认值)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  LIGHT  — 强制浅色模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  DARK   — 强制深色模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  需添加 dark.json 资源文件深浅色才生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  WithTheme 不支持通用属性和通用事件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  WithTheme 只支持单个子组件')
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
