/**
 * xcomponent-surface-rotation — XComponent Surface 旋转锁定
 * 展示 setXComponentSurfaceRotation / getXComponentSurfaceRotation
 * 元服务兼容性: Surface 旋转 API 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct XComponentSurfaceRotation {
  @Local resultLog: string = '等待操作...'
  @Local isLock: boolean = true
  @Local rotationInfo: string = '(未设置)'
  @Local surfaceId: string = ''

  private xComponentController: XComponentController = new XComponentController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('XComponent 旋转锁定')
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

        // ---- 1. 旋转锁定设置 ----
        Text('1. Surface 旋转锁定')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前锁定状态: ${this.rotationInfo}`)
          .fontSize(14)
          .fontColor('#007DFF')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 12 }) {
          Text('锁定旋转:')
            .fontSize(14)
          Toggle({ type: ToggleType.Switch, isOn: this.isLock })
            .onChange((isOn: boolean) => {
              this.isLock = isOn
              this.appendLog(`旋转锁定切换为: ${isOn ? '锁定' : '不锁定'}`)
            })
        }
        .width('90%')

        // XComponent 展示
        XComponent({
          type: XComponentType.SURFACE,
          controller: this.xComponentController
        })
          .width(300)
          .height(400)
          .backgroundColor('#1a1a1a')
          .border({ width: 1, color: '#333333' })
          .onLoad(() => {
            try {
              this.surfaceId = this.xComponentController.getXComponentSurfaceId()
              this.appendLog(`onLoad: SurfaceId=${this.surfaceId}`)
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`onLoad 错误: code=${err.code}`)
            }
          })

        // ---- 2. 应用旋转设置 ----
        Text('2. 应用旋转锁定')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('应用旋转设置')
            .fontSize(13)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                const options: SurfaceRotationOptions = { lock: this.isLock }
                this.xComponentController.setXComponentSurfaceRotation(options)
                const rotation = this.xComponentController.getXComponentSurfaceRotation()
                this.rotationInfo = `lock=${rotation.lock}`
                this.appendLog(`旋转设置已应用: lock=${rotation.lock}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`设置旋转失败: code=${err.code}, msg=${err.message}`)
              }
            })
          Button('查询当前设置')
            .fontSize(13)
            .onClick(() => {
              try {
                const rotation = this.xComponentController.getXComponentSurfaceRotation()
                this.rotationInfo = `lock=${rotation.lock}`
                this.appendLog(`查询结果: lock=${rotation.lock}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`查询失败: code=${err.code}`)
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
          Text('可用 API (元服务 API 12+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  setXComponentSurfaceRotation(options: SurfaceRotationOptions)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  getXComponentSurfaceRotation(): Required<SurfaceRotationOptions>')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('SurfaceRotationOptions:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  lock: boolean — 是否锁定旋转 (默认 false)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  仅 SURFACE 类型有效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  仅屏幕旋转90°(横竖屏切换)时生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  旋转完成后不再锁定')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  锁定后 Buffer 宽高需保持不变')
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
