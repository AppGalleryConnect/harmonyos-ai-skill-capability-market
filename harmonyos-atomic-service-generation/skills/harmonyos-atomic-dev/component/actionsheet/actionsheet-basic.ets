/**
 * actionsheet-basic — ActionSheet 基础列表选择弹窗
 * 展示 title、subtitle、message、sheets（含图标）、confirm、cancel、autoCancel
 * 元服务兼容性：title/message/sheets/confirm/cancel/alignment/autoCancel 从 API 11+ 可用
 *                subtitle/maskRect 从 API 10+ 可用（元服务 API 11+）
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ActionSheetBasic {
  @Local resultLog: string = '等待操作...'
  @Local autoCancelEnabled: boolean = true
  @Local confirmDefaultFocus: boolean = true

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ActionSheet 基础列表选择弹窗')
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

        // ---- 1. 基础弹窗 ----
        Text('1. 基础列表选择弹窗')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('显示基础 ActionSheet')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '选择操作',
                  subtitle: '请从以下选项中选择',
                  message: '选择后将执行对应操作',
                  autoCancel: this.autoCancelEnabled,
                  confirm: {
                    value: '取消',
                    action: () => {
                      this.appendLog('基础弹窗 — 确认按钮(取消)')
                    }
                  },
                  cancel: () => {
                    this.appendLog('基础弹窗 — 遮罩层关闭(cancel)')
                  },
                  sheets: [
                    {
                      title: '拍照',
                      action: () => {
                        this.appendLog('基础弹窗 — 拍照')
                      }
                    },
                    {
                      title: '从相册选择',
                      action: () => {
                        this.appendLog('基础弹窗 — 从相册选择')
                      }
                    },
                    {
                      title: '浏览文件',
                      action: () => {
                        this.appendLog('基础弹窗 — 浏览文件')
                      }
                    }
                  ]
                })
                this.appendLog('基础 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`基础弹窗错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 2. 带图标选项 ----
        Text('2. 带图标的选项列表')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('带图标 ActionSheet')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: '分享到',
                  message: '选择分享方式',
                  autoCancel: true,
                  confirm: {
                    value: '取消分享',
                    action: () => {
                      this.appendLog('带图标弹窗 — 取消分享')
                    }
                  },
                  cancel: () => {
                    this.appendLog('带图标弹窗 — 遮罩关闭')
                  },
                  sheets: [
                    {
                      title: '微信好友',
                      icon: $r('sys.symbol.share'),
                      action: () => {
                        this.appendLog('带图标弹窗 — 微信好友')
                      }
                    },
                    {
                      title: '朋友圈',
                      icon: $r('sys.symbol.share'),
                      action: () => {
                        this.appendLog('带图标弹窗 — 朋友圈')
                      }
                    },
                    {
                      title: '复制链接',
                      icon: $r('sys.symbol.link'),
                      action: () => {
                        this.appendLog('带图标弹窗 — 复制链接')
                      }
                    }
                  ]
                })
                this.appendLog('带图标 ActionSheet 已弹出')
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`带图标弹窗错误: code=${err.code}, msg=${err.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. autoCancel 参数控制 ----
        Text('3. autoCancel 参数控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`autoCancel: ${this.autoCancelEnabled ? 'true' : 'false'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button(this.autoCancelEnabled ? '关闭' : '开启')
            .fontSize(12)
            .onClick(() => {
              this.autoCancelEnabled = !this.autoCancelEnabled
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('测试 autoCancel')
            .fontSize(13)
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: 'autoCancel 测试',
                  message: `当前 autoCancel = ${this.autoCancelEnabled}`,
                  autoCancel: this.autoCancelEnabled,
                  confirm: {
                    value: '关闭',
                    action: () => {
                      this.appendLog(`autoCancel=${this.autoCancelEnabled} — 确认关闭`)
                    }
                  },
                  cancel: () => {
                    this.appendLog(`autoCancel=${this.autoCancelEnabled} — 遮罩关闭`)
                  },
                  sheets: [
                    {
                      title: '选项 A',
                      action: () => {
                        this.appendLog('autoCancel 测试 — 选项 A')
                      }
                    },
                    {
                      title: '选项 B',
                      action: () => {
                        this.appendLog('autoCancel 测试 — 选项 B')
                      }
                    }
                  ]
                })
                this.appendLog(`autoCancel ActionSheet 已弹出 (autoCancel=${this.autoCancelEnabled})`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`autoCancel 弹窗错误: code=${err.code}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 4. confirm 按钮 defaultFocus 控制 ----
        Text('4. confirm 按钮焦点控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Text(`defaultFocus: ${this.confirmDefaultFocus ? 'true' : 'false'}`)
            .fontSize(13)
            .fontColor('#666666')
          Button('切换')
            .fontSize(12)
            .onClick(() => {
              this.confirmDefaultFocus = !this.confirmDefaultFocus
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Button('测试 defaultFocus')
            .fontSize(13)
            .backgroundColor('#FF6B00')
            .onClick(() => {
              try {
                this.getUIContext().showActionSheet({
                  title: 'defaultFocus 测试',
                  message: `确认按钮 defaultFocus = ${this.confirmDefaultFocus}`,
                  autoCancel: true,
                  confirm: {
                    defaultFocus: this.confirmDefaultFocus,
                    value: '确认按钮',
                    action: () => {
                      this.appendLog(`defaultFocus=${this.confirmDefaultFocus} — 确认按钮被点击`)
                    }
                  },
                  sheets: [
                    {
                      title: '选项 1',
                      action: () => {
                        this.appendLog('defaultFocus 测试 — 选项 1')
                      }
                    }
                  ]
                })
                this.appendLog(`defaultFocus ActionSheet 已弹出`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`defaultFocus 错误: code=${err.code}`)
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
          Text('核心 API (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  UIContext.showActionSheet(options) — 推荐方式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.title — 弹窗标题')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.subtitle — 副标题 (API 10+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.message — 弹窗内容')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.sheets — 选项数组 (SheetInfo[])')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('    SheetInfo.title/icon/action — 文本/图标/回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.confirm — 确认按钮 (value/action/defaultFocus/enabled/style)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.cancel — 遮罩关闭回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  ActionSheetOptions.autoCancel — 点击遮罩是否关闭 (默认 true)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: ActionSheet.show() 从 API 18 已废弃，推荐使用 getUIContext().showActionSheet()')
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
