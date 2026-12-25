/**
 * background-task-audio-playback — 后台音频播放长时任务
 * @ohos.resourceschedule.backgroundTaskManager 的长时任务 API
 * 元服务API: 支持 audioPlayback 类型的长时任务 (API 12+)
 */
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
import { wantAgent } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { common } from '@kit.AbilityKit'

@Entry
@ComponentV2
struct BackgroundTaskAudioPlayback {
  @Local taskStatus: string = '点击按钮操作后台音频任务'
  @Local isRunning: boolean = false
  @Local notificationId: number = 0
  @Local eventLog: string[] = []

  private context: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('后台音频播放长时任务')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('元服务仅支持 audioPlayback 类型 (API 12+)')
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
          Text(this.isRunning ? '后台音频任务运行中' : '后台音频任务未运行')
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

        // 通知 ID 显示
        if (this.notificationId > 0) {
          Row() {
            Text('通知ID:')
              .fontSize(13)
              .fontColor('#666666')
            Text(`${this.notificationId}`)
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor('#007DFF')
              .margin({ left: 8 })
          }
          .width('90%')
          .justifyContent(FlexAlign.Center)
          .padding(8)
          .backgroundColor('#E3F2FD')
          .borderRadius(6)
        }

        // 操作按钮
        Row({ space: 12 }) {
          Button('启动后台音频任务')
            .layoutWeight(1)
            .backgroundColor('#00B578')
            .borderRadius(8)
            .enabled(!this.isRunning)
            .onClick(() => {
              this.startBackgroundRunning()
            })
          Button('停止后台音频任务')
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

        // 元服务使用说明
        Text('元服务长时任务使用说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('1. 仅支持 audioPlayback 类型长时任务')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('2. 需在 module.json5 中声明 backgroundModes: ["audioPlayback"]')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('3. 需申请 ohos.permission.KEEP_BACKGROUND_RUNNING 权限')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('4. 从 API 12 开始支持在元服务中使用')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('5. 元服务开发不支持嵌入式 UIAbility')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
          Text('6. 申请长时任务后，通知栏会显示持续通知')
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#E8F5E9')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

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
          Text('// 申请后台长时任务 (仅 audioPlayback)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('const bgModes = ["audioPlayback"]')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('backgroundTaskManager.startBackgroundRunning(context,')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  bgModes, wantAgentObj)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 停止后台长时任务')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('backgroundTaskManager.stopBackgroundRunning(context)')
            .fontSize(12)
            .fontColor('#666666')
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
   * 申请后台长时任务
   */
  private async startBackgroundRunning(): Promise<void> {
    try {
      // 创建 WantAgent
      const wantAgentInfo: wantAgent.WantAgentInfo = {
        wants: [
          {
            bundleName: this.context.applicationInfo.name,
            abilityName: this.context.abilityInfo.name
          }
        ],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: 0,
        wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
      }

      // 在元服务中，WantAgent 类型为 object
      const wantAgentObj: object = await wantAgent.getWantAgent(wantAgentInfo)
      this.addLog('WantAgent 创建成功')

      // 申请后台长时任务 (仅 audioPlayback)
      const bgModes: string[] = ["audioPlayback"]
      const res = await backgroundTaskManager.startBackgroundRunning(
        this.context,
        bgModes,
        wantAgentObj as object
      )

      this.notificationId = res.notificationId
      this.isRunning = true
      this.taskStatus = `后台音频任务运行中 (通知ID: ${res.notificationId})`
      this.addLog(`启动成功，通知ID: ${res.notificationId}`)
    } catch (error) {
      const err = error as BusinessError
      this.taskStatus = `启动失败: ${err.code} - ${err.message}`
      this.addLog(`启动失败: ${err.code} - ${err.message}`)
    }
  }

  /**
   * 停止后台长时任务
   */
  private async stopBackgroundRunning(): Promise<void> {
    try {
      await backgroundTaskManager.stopBackgroundRunning(this.context)
      this.isRunning = false
      this.notificationId = 0
      this.taskStatus = '后台音频任务已停止'
      this.addLog('停止成功')
    } catch (error) {
      const err = error as BusinessError
      this.taskStatus = `停止失败: ${err.code} - ${err.message}`
      this.addLog(`停止失败: ${err.code} - ${err.message}`)
    }
  }

  private addLog(msg: string): void {
    const time = new Date().toLocaleTimeString()
    this.eventLog = [`[${time}] ${msg}`, ...this.eventLog].slice(0, 15)
  }
}