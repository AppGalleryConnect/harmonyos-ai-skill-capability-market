/**
 * actionsheet-dismiss — ActionSheet 关闭控制与动画
 * 展示 onWillDismiss 回调、DismissReason 处理、transition 动画
 * 元服务兼容性：onWillDismiss 从 API 12+；transition 从 API 12+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ActionSheetDismiss {
  @Local resultLog: string = '等待操作...'
  @Local allowPressBack: boolean = true
  @Local allowTouchOutside: boolean = true

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ActionSheet 关闭控制与动画')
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

        // ---- 1. onWillDismiss 回调 ----
        Text('1. onWillDismiss 关闭拦截')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`返回键: ${this.allowPressBack ? '允许' : '拦截'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.allowPressBack = !this.allowPressBack
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Text(`点击遮罩: ${this.allowTouchOutside ? '允许' : '拦截'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.allowTouchOutside = !this.allowTouchOutside
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('关闭拦截弹窗')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '关闭拦截测试',
                  message: '通过 onWillDismiss 控制弹窗关闭行为',
                  autoCancel: true,
                  onWillDismiss: (dismissDialogAction: DismissDialogAction) => {
                    this.appendLog(`onWillDismiss 触发: reason=${dismissDialogAction.reason}`)
                    if (dismissDialogAction.reason === DismissReason.PRESS_BACK) {
                      if (this.allowPressBack) {
                        dismissDialogAction.dismiss()
                        this.appendLog('→ 允许返回键关闭')
                      } else {
                        this.appendLog('→ 拦截返回键关闭')
                      }
                    }
                    if (dismissDialogAction.reason === DismissReason.TOUCH_OUTSIDE) {
                      if (this.allowTouchOutside) {
                        dismissDialogAction.dismiss()
                        this.appendLog('→ 允许遮罩关闭')
                      } else {
                        this.appendLog('→ 拦截遮罩关闭')
                      }
                    }
                  },
                  confirm: {
                    value: '确认关闭',
                    action: () => {
                      this.appendLog('关闭拦截 — 确认按钮')
                    }
                  },
                  sheets: [
                    { title: '选项 A', action: () => { this.appendLog('关闭拦截 — A') } },
                    { title: '选项 B', action: () => { this.appendLog('关闭拦截 — B') } }
                  ]
                })
                this.appendLog('关闭拦截 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`关闭拦截错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. transition 入场动画 ----
        Text('2. transition 显示/退出动画')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('缩放动画')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '缩放动画',
                  message: '显示/退出时带缩放效果',
                  autoCancel: true,
                  alignment: DialogAlignment.Top,
                  transition: TransitionEffect.asymmetric(
                    TransitionEffect.OPACITY
                      .animation({ duration: 300, curve: Curve.Sharp })
                      .combine(TransitionEffect.scale({ x: 1.2, y: 1.2 }).animation({ duration: 300, curve: Curve.Sharp })),
                    TransitionEffect.OPACITY
                      .animation({ duration: 200, curve: Curve.Smooth })
                      .combine(TransitionEffect.scale({ x: 0.8, y: 0.8 }).animation({ duration: 200, curve: Curve.Smooth }))
                  ),
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('缩放动画 — 关闭') }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('缩放动画 — 选项') } }
                  ]
                })
                this.appendLog('缩放动画 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`缩放动画错误: code=${err.code}`)
              }
            })

          Button('慢速动画')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '慢速动画',
                  message: '显示动画 3 秒，退出动画 100ms',
                  autoCancel: true,
                  alignment: DialogAlignment.Top,
                  transition: TransitionEffect.asymmetric(
                    TransitionEffect.OPACITY
                      .animation({ duration: 3000, curve: Curve.Sharp })
                      .combine(TransitionEffect.scale({ x: 1.5, y: 1.5 }).animation({ duration: 3000, curve: Curve.Sharp })),
                    TransitionEffect.OPACITY
                      .animation({ duration: 100, curve: Curve.Smooth })
                      .combine(TransitionEffect.scale({ x: 0.5, y: 0.5 }).animation({ duration: 100, curve: Curve.Smooth }))
                  ),
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('慢速动画 — 关闭') }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('慢速动画 — 选项') } }
                  ]
                })
                this.appendLog('慢速动画 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`慢速动画错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. 无动画 ----
        Text('3. 无过渡动画')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('无动画弹窗')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '无动画',
                  message: '设置 transition 为 OPACITY (duration=0)',
                  autoCancel: true,
                  transition: TransitionEffect.OPACITY.animation({ duration: 0 }),
                  confirm: {
                    value: '关闭',
                    action: () => { this.appendLog('无动画 — 关闭') }
                  },
                  sheets: [
                    { title: '选项', action: () => { this.appendLog('无动画 — 选项') } }
                  ]
                })
                this.appendLog('无动画 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`无动画错误: code=${err.code}`)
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
          Text('关闭控制 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onWillDismiss — 关闭前拦截回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    DismissDialogAction.reason — 关闭原因')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    DismissDialogAction.dismiss() — 允许关闭')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  DismissReason: PRESS_BACK / TOUCH_OUTSIDE')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('动画 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  transition — TransitionEffect 过渡动画')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    TransitionEffect.asymmetric(appear, disappear)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    .combine() / .animation({ duration, curve })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: 在 onWillDismiss 中不能再做 onWillDismiss 拦截')
            .fontSize(12)
            .fontColor('#FF6B00')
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
