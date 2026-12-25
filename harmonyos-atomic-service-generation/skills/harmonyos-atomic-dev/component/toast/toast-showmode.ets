/**
 * toast-showmode — Toast 显示模式
 * 展示 DEFAULT（应用内）和 TOP_MOST（应用之上）两种显示模式
 * 元服务兼容性：ToastShowMode 从 API 12+ 可用
 */
import { promptAction } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ToastShowmode {
  @Local resultLog: string = '等待操作...'
  @Local toastCount: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Toast 显示模式')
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

        // ---- 1. DEFAULT 模式 ----
        Text('1. DEFAULT 模式 (显示在应用内)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text('不创建子窗，层级与主窗一致，软键盘抬起时必定避让')
          .fontSize(12)
          .fontColor('#999999')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Button('DEFAULT Toast')
            .fontSize(13)
            .onClick(() => {
              this.toastCount++
              try {
                promptAction.showToast({
                  message: `DEFAULT 模式 Toast #${this.toastCount}`,
                  duration: 2000,
                  showMode: promptAction.ToastShowMode.DEFAULT,
                  bottom: 80
                })
                this.appendLog(`DEFAULT Toast #${this.toastCount}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. TOP_MOST 模式 ----
        Text('2. TOP_MOST 模式 (显示在应用之上)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text('创建子窗，层级高于主窗和其他弹窗，低于软键盘和权限弹窗')
          .fontSize(12)
          .fontColor('#999999')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Button('TOP_MOST Toast')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              this.toastCount++
              try {
                promptAction.showToast({
                  message: `TOP_MOST 模式 Toast #${this.toastCount}`,
                  duration: 2000,
                  showMode: promptAction.ToastShowMode.TOP_MOST,
                  bottom: 85
                })
                this.appendLog(`TOP_MOST Toast #${this.toastCount}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 模式对比 ----
        Text('3. 两种模式对比')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('同时弹出对比')
            .fontSize(13)
            .backgroundColor('#00B578')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '我是 DEFAULT Toast',
                  duration: 3000,
                  showMode: promptAction.ToastShowMode.DEFAULT,
                  bottom: 150
                })
                this.appendLog('DEFAULT Toast 已弹出')
                setTimeout(() => {
                  try {
                    promptAction.showToast({
                      message: '我是 TOP_MOST Toast',
                      duration: 3000,
                      showMode: promptAction.ToastShowMode.TOP_MOST,
                      bottom: 80
                    })
                    this.appendLog('TOP_MOST Toast 已弹出 (延迟300ms)')
                  } catch (error) {
                    const err = error as BusinessError
                    this.appendLog(`TOP_MOST 错误: code=${err.code}`)
                  }
                }, 300)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`DEFAULT 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. 配合样式使用 ----
        Text('4. TOP_MOST + 自定义样式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('顶部 TOP_MOST')
            .fontSize(12)
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '置顶 Toast (顶部)',
                  duration: 2000,
                  showMode: promptAction.ToastShowMode.TOP_MOST,
                  alignment: Alignment.Top,
                  offset: { dx: 0, dy: 60 },
                  backgroundColor: '#CC007DFF',
                  textColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE
                })
                this.appendLog('TOP_MOST + 顶部 + 蓝色背景')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
          Button('居中 TOP_MOST')
            .fontSize(12)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                promptAction.showToast({
                  message: '置顶 Toast (居中)',
                  duration: 2000,
                  showMode: promptAction.ToastShowMode.TOP_MOST,
                  alignment: Alignment.Center,
                  backgroundColor: '#CC00B578',
                  textColor: Color.White,
                  backgroundBlurStyle: BlurStyle.NONE
                })
                this.appendLog('TOP_MOST + 居中 + 绿色背景')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Toast 错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('ToastShowMode (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  DEFAULT(0) — 显示在应用内, 不创建子窗')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TOP_MOST(1) — 显示在子窗中, 层级更高')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('模式差异:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  DEFAULT: 软键盘抬起必定避让')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TOP_MOST: 仅被遮挡时才避让(底部+80vp)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TOP_MOST: UIExtension内以宿主窗口对齐')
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
