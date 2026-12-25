/**
 * theme-settings-colormode — 应用级深浅色模式切换
 * 展示 setColorMode 切换 SYSTEM/LIGHT/DARK、获取当前模式
 * 元服务兼容性: setColorMode 从 API 18+ 可用
 */
import { ConfigurationConstant, common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ThemeSettingsColormode {
  @Local resultLog: string = '等待操作...'
  @Local currentMode: string = '未检测'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  private detectColorMode(): void {
    try {
      const context = getContext(this) as common.UIAbilityContext
      const config = context.config
      if (config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK) {
        this.currentMode = '深色模式 (DARK)'
      } else if (config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) {
        this.currentMode = '浅色模式 (LIGHT)'
      } else {
        this.currentMode = '跟随系统 (NOT_SET)'
      }
      this.appendLog(`当前模式: ${this.currentMode}`)
    } catch (e) {
      this.currentMode = '检测失败'
      this.appendLog(`检测模式失败: ${(e as BusinessError).message}`)
    }
  }

  private setColorMode(mode: ConfigurationConstant.ColorMode, label: string): void {
    try {
      const context = getContext(this) as common.UIAbilityContext
      context.getApplicationContext().setColorMode(mode)
      this.appendLog(`已设置: ${label}`)
      this.detectColorMode()
    } catch (e) {
      this.appendLog(`设置失败: ${(e as BusinessError).message}`)
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('应用级深浅色模式')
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
            .maxLines(15)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 当前模式 ----
        Text(`当前模式: ${this.currentMode}`)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('检测当前模式')
          .fontSize(14)
          .onClick(() => {
            this.detectColorMode()
          })

        // ---- 跟随系统 ----
        Text('1. 跟随系统模式 (NOT_SET)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('应用跟随系统设置切换深浅色')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('设置为跟随系统')
          .fontSize(14)
          .backgroundColor('#007DFF')
          .onClick(() => {
            this.setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET, '跟随系统')
          })

        // ---- 固定浅色 ----
        Text('2. 固定浅色模式 (LIGHT)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('固定浅色，不随系统切换')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('设置为浅色模式')
          .fontSize(14)
          .backgroundColor('#FFB800')
          .onClick(() => {
            this.setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT, '浅色模式')
          })

        // ---- 固定深色 ----
        Text('3. 固定深色模式 (DARK)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('固定深色，不随系统切换')
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Button('设置为深色模式')
          .fontSize(14)
          .backgroundColor('#333333')
          .fontColor(Color.White)
          .onClick(() => {
            this.setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_DARK, '深色模式')
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('核心 API:')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  context.getApplicationContext().setColorMode(mode)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  context.config.colorMode — 获取当前模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('ConfigurationConstant.ColorMode 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  COLOR_MODE_NOT_SET (-1) — 跟随系统')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  COLOR_MODE_DARK (0) — 深色模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  COLOR_MODE_LIGHT (1) — 浅色模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('设置优先级:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  setColorMode 接口 > dark 目录资源 > 默认浅色')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  手动设置后不会收到 onConfigurationUpdate 回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  建议在 AbilityStage.onCreate 中获取初始模式')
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
