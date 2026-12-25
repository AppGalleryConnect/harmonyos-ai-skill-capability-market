/**
 * background-task-continuous — 后台长时任务 (Continuous Task)
 * @ohos.backgroundTaskManager 的 requestSuspendDelay / startBackgroundRunning
 * 元服务API: 支持后台长时任务（后台音频播放、位置连续上报等）
 * 需在 module.json5 中声明 backgroundModes 和对应权限
 */
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct BackgroundTaskContinuous {
  @Local taskStatus: string = '点击按钮操作后台任务'
  @Local isRunning: boolean = false
  @Local delayId: number = -1
  @Local eventLog: string[] = []

  private context: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('后台长时任务 (Continuous Task)')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('backgroundTaskManager.requestSuspendDelay / startBackgroundRunning')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态卡片
        Column({ space: 8 }) {
          Text('任务状态:')
            .fontSize(13)
            .fontColor('#999999')
          Text(this.taskStatus)
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.taskStatus.includes('运行中') ? '#00B578' :
              (this.taskStatus.includes('失败') || this.taskStatus.includes('错误') ? '#E84026' : '#333333'))
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 运行状态指示
        Row() {
          Circle({ width: 12, height: 12 })
            .fill(this.isRunning ? '#00B578' : '#CCCCCC')
          Text(this.isRunning ? '后台任务运行中' : '后台任务未运行')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .margin({ left: 8 })
            .fontColor(this.isRunning ? '#00B578' : '#999999')
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)
        .padding(12)
        .backgroundColor(this.isRunning ? '#E8F5E9' : '#F5F5F5')
        .borderRadius(8)

        // 操作按钮
        Text('短时后台延迟任务 (Transient Task)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('申请延迟')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(!this.isRunning)
            .onClick(() => {
              this.requestSuspendDelay()
            })
          Button('取消延迟')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .enabled(this.isRunning)
            .onClick(() => {
              this.cancelSuspendDelay()
            })
        }
        .width('90%')

        // 长时后台任务
        Text('长时后台任务 (Continuous Task)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('启动长时任务')
            .layoutWeight(1)
            .backgroundColor('#00B578')
            .borderRadius(8)
            .enabled(!this.isRunning)
            .onClick(() => {
              this.startBackgroundRunning()
            })
          Button('停止长时任务')
            .layoutWeight(1)
            .backgroundColor('#E84026')
            .borderRadius(8)
            .enabled(this.isRunning)
            .onClick(() => {
              this.stopBackgroundRunning()
            })
        }
        .width('90%')

        // 事件日志
        Text('事件日志')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        if (this.eventLog.length === 0) {
          Text('暂无事件记录')
            .fontSize(13)
            .fontColor('#999999')
            .margin({ top: 4 })
        } else {
          ForEach(this.eventLog, (item: string, index: number) => {
            Text(item)
              .fontSize(12)
              .fontColor('#333333')
              .width('90%')
              .padding(8)
              .backgroundColor('#F9F9F9')
              .borderRadius(6)
              .maxLines(3)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }, (item: string, index: number) => `${index}`)
        }

        // 后台任务类型说明
        Column({ space: 6 }) {
          Text('后台任务类型:')
            .fontSize(13)
            .fontWeight(FontWeight.Bold)
          Text('1. 短时任务 (Transient Task) — requestSuspendDelay')
            .fontSize(12)
            .fontColor('#666666')
          Text('   适用于短暂后台操作，默认约3分钟，到期前可申请延期')
            .fontSize(12)
            .fontColor('#666666')
          Text('2. 长时任务 (Continuous Task) — startBackgroundRunning')
            .fontSize(12)
            .fontColor('#666666')
          Text('   适用于长时间后台运行（音频播放、位置导航等）')
            .fontSize(12)
            .fontColor('#666666')
          Text('3. 延时任务 (Deferred Task) — delaySuspend')
            .fontSize(12)
            .fontColor('#666666')
          Text('   适用于可延迟执行的任务，系统择机调度')
            .fontSize(12)
            .fontColor('#666666')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFF8F0')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // 元服务使用限制
        Text('元服务使用限制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('1. 需在 module.json5 中声明 backgroundModes')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('2. 需申请对应权限（如后台音频需 ohos.permission.KEEP_BACKGROUND_RUNNING）')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('3. 短时任务有配额限制，不可超出系统分配时长')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('4. 长时任务需在通知栏显示持续通知')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('5. 系统可能因资源不足终止后台任务')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('import backgroundTaskManager from "@ohos.backgroundTaskManager"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 短时任务 — 申请后台延迟挂起')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('let id = backgroundTaskManager.requestSuspendDelay("demo", () => {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  // 延迟即将到期回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('backgroundTaskManager.cancelSuspendDelay(id)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 长时任务 — 启动/停止后台运行')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('backgroundTaskManager.startBackgroundRunning(context,')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  bgMode, notification)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('backgroundTaskManager.stopBackgroundRunning(context)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('backgroundModes: audio / bluetooth / location / multiDeviceConnection / taskKeeping')
            .fontSize(11)
            .fontColor('#666666')
        }
        .alignItems(HorizontalAlign.Start)
        .margin({ left: 16, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }

  /**
   * 申请短时后台延迟任务
   */
  private requestSuspendDelay(): void {
    // backgroundTaskManager.requestSuspendDelay 在原子化服务中不支持
    this.taskStatus = '原子化服务不支持 requestSuspendDelay'
    this.addLog('原子化服务不支持 requestSuspendDelay')
  }

  /**
   * 取消短时后台延迟任务
   */
  private cancelSuspendDelay(): void {
    // backgroundTaskManager.cancelSuspendDelay 在原子化服务中不支持
    this.isRunning = false
    this.taskStatus = '原子化服务不支持 cancelSuspendDelay'
    this.addLog('原子化服务不支持 cancelSuspendDelay')
  }

  /**
   * 启动长时后台任务
   */
  private startBackgroundRunning(): void {
    // backgroundTaskManager.startBackgroundRunning 在原子化服务中不支持
    this.taskStatus = '原子化服务不支持 startBackgroundRunning'
    this.addLog('原子化服务不支持 startBackgroundRunning')
  }

  /**
   * 停止长时后台任务
   */
  private stopBackgroundRunning(): void {
    // backgroundTaskManager.stopBackgroundRunning 在原子化服务中不支持
    this.isRunning = false
    this.taskStatus = '原子化服务不支持 stopBackgroundRunning'
    this.addLog('原子化服务不支持 stopBackgroundRunning')
  }

  private addLog(msg: string): void {
    const time = new Date().toLocaleTimeString()
    this.eventLog = [`[${time}] ${msg}`, ...this.eventLog].slice(0, 15)
  }
}
