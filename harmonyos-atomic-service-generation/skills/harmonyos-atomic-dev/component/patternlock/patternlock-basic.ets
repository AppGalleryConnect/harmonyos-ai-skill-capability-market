/**
 * patternlock-basic — PatternLock 图案密码锁基础用法
 * 展示 sideLength, circleRadius, 颜色控制, onPatternComplete, controller.reset()
 * 元服务兼容性：从 API 12+ 可用（注意：非 11+）
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct PatternLockBasic {
  @Local resultLog: string = '等待操作...'
  @Local patternMessage: string = '请输入图案密码'
  @Local selectedColor: string = '#ff182431'
  @Local activeColor: string = '#ff182431'
  private controller: PatternLockController = new PatternLockController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('PatternLock 图案密码锁')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text(this.patternMessage)
          .fontSize(16)
          .fontColor('#007DFF')

        // PatternLock 组件
        PatternLock(this.controller)
          .sideLength(250)
          .circleRadius(8)
          .regularColor('#CCCCCC')
          .selectedColor(this.selectedColor)
          .activeColor(this.activeColor)
          .pathColor('#33007DFF')
          .pathStrokeWidth(8)
          .autoReset(true)
          .onPatternComplete((input: Array<number>) => {
            const pattern = input.join('-')
            this.appendLog(`图案输入完成: [${pattern}]`)
            if (input.length < 4) {
              this.patternMessage = '图案太短，至少连接4个点'
              this.controller.setChallengeResult(PatternLockChallengeResult.WRONG)
            } else {
              this.patternMessage = `输入了 ${input.length} 个点`
              this.controller.setChallengeResult(PatternLockChallengeResult.CORRECT)
            }
          })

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

        // 控制按钮
        Row({ space: 12 }) {
          Button('重置')
            .fontSize(13)
            .onClick(() => {
              this.controller.reset()
              this.patternMessage = '请输入图案密码'
              this.appendLog('操作: 重置')
            })
          Button('红色')
            .fontSize(13)
            .backgroundColor('#E84026')
            .onClick(() => {
              this.selectedColor = '#E84026'
              this.activeColor = '#FF6B6B'
              this.appendLog('颜色: 红色')
            })
          Button('蓝色')
            .fontSize(13)
            .backgroundColor('#007DFF')
            .onClick(() => {
              this.selectedColor = '#007DFF'
              this.activeColor = '#66AAFF'
              this.appendLog('颜色: 蓝色')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // 注意事项
        Column() {
          Text('重要: PatternLock 元服务 API 12+')
            .fontSize(13)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('该组件从元服务 API 12 开始支持，API 11 环境不可用')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('替代方案: 使用 Canvas 自定义实现图案锁')
            .fontSize(12)
            .fontColor('#00B578')
            .margin({ top: 4 })
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('PatternLock (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  PatternLock(controller?)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .sideLength(n) / .circleRadius(n)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .regularColor / .selectedColor / .activeColor / .pathColor')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .pathStrokeWidth(n) / .autoReset(bool)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .onPatternComplete((input: number[]) => void)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Controller: .reset() / .setChallengeResult(CORRECT|WRONG)')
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
