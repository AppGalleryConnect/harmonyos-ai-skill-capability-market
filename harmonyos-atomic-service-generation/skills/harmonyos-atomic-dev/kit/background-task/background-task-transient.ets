/**
 * background-task-transient — 短时后台延迟任务
 * @ohos.resourceschedule.backgroundTaskManager 的短时任务 API
 * 元服务API: 不支持短时任务 API
 */
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct BackgroundTaskTransient {
  @Local taskStatus: string = '短时任务不可用于元服务'
  @Local delayId: number = -1
  @Local remainingTime: number = 0
  @Local eventLog: string[] = []

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('短时后台延迟任务')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('requestSuspendDelay / cancelSuspendDelay / getRemainingDelayTime')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 黄色警告卡片
        Column({ space: 8 }) {
          Row() {
            Text('⚠')
              .fontSize(20)
              .margin({ right: 8 })
            Text('元服务不支持短时任务 API')
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor('#F57C00')
          }
          .width('100%')
          Text('短时任务 API (Transient Task) 在元服务中不可用。')
            .fontSize(13)
            .fontColor('#666666')
            .width('100%')
          Text('需要使用后台操作的元服务应使用长时任务 (audioPlayback)。')
            .fontSize(13)
            .fontColor('#666666')
            .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFF3CD')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 状态卡片
        Column({ space: 8 }) {
          Text('任务状态:')
            .fontSize(13)
            .fontColor('#999999')
          Text(this.taskStatus)
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.taskStatus.includes('运行中') ? '#00B578' :
              (this.taskStatus.includes('失败') || this.taskStatus.includes('错误') ? '#E84026' : '#999999'))
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // ID 和剩余时间显示
        if (this.delayId >= 0) {
          Row({ space: 8 }) {
            Column({ space: 4 }) {
              Text('任务ID:')
                .fontSize(12)
                .fontColor('#666666')
              Text(`${this.delayId}`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
            }
            .layoutWeight(1)

            Column({ space: 4 }) {
              Text('剩余时间:')
                .fontSize(12)
                .fontColor('#666666')
              Text(`${Math.floor(this.remainingTime / 1000)}s`)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.remainingTime > 10000 ? '#00B578' : '#FF9800')
            }
            .layoutWeight(1)
          }
          .width('90%')
          .padding(12)
          .backgroundColor('#E3F2FD')
          .borderRadius(8)
        }

        // 操作按钮 (禁用状态演示)
        Text('短时后台延迟任务 (不可用)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('申请延迟')
            .layoutWeight(1)
            .backgroundColor('#CCCCCC')
            .borderRadius(8)
            .enabled(false)
            .onClick(() => {
              this.requestSuspendDelay()
            })
          Button('取消延迟')
            .layoutWeight(1)
            .backgroundColor('#CCCCCC')
            .borderRadius(8)
            .enabled(false)
            .onClick(() => {
              this.cancelSuspendDelay()
            })
        }
        .width('90%')

        Row({ space: 12 }) {
          Button('查询剩余时间')
            .layoutWeight(1)
            .backgroundColor('#CCCCCC')
            .borderRadius(8)
            .enabled(false)
            .onClick(() => {
              this.getRemainingDelayTime()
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

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('import { backgroundTaskManager } from "@kit.BackgroundTasksKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 以下 API 在元服务中不可用:')
            .fontSize(12)
            .fontColor('#E84026')
            .fontFamily('monospace')
          Text('requestSuspendDelay(reason, callback): DelaySuspendInfo')
            .fontSize(12)
            .fontColor('#999999')
            .fontFamily('monospace')
          Text('cancelSuspendDelay(requestId): void')
            .fontSize(12)
            .fontColor('#999999')
            .fontFamily('monospace')
          Text('getRemainingDelayTime(requestId): Promise<number>')
            .fontSize(12)
            .fontColor('#999999')
            .fontFamily('monospace')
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
   * 注意：此 API 在元服务中不可用
   */
  private requestSuspendDelay(): void {
    // backgroundTaskManager.requestSuspendDelay 在元服务中不支持
    this.taskStatus = '元服务不支持 requestSuspendDelay'
    this.addLog('元服务不支持 requestSuspendDelay')
  }

  /**
   * 取消短时后台延迟任务
   * 注意：此 API 在元服务中不可用
   */
  private cancelSuspendDelay(): void {
    // backgroundTaskManager.cancelSuspendDelay 在元服务中不支持
    this.delayId = -1
    this.remainingTime = 0
    this.taskStatus = '元服务不支持 cancelSuspendDelay'
    this.addLog('元服务不支持 cancelSuspendDelay')
  }

  /**
   * 查询短时任务剩余时间
   * 注意：此 API 在元服务中不可用
   */
  private async getRemainingDelayTime(): Promise<void> {
    // backgroundTaskManager.getRemainingDelayTime 在元服务中不支持
    this.taskStatus = '元服务不支持 getRemainingDelayTime'
    this.addLog('元服务不支持 getRemainingDelayTime')
  }

  private addLog(msg: string): void {
    const time = new Date().toLocaleTimeString()
    this.eventLog = [`[${time}] ${msg}`, ...this.eventLog].slice(0, 15)
  }
}