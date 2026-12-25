/**
 * xcomponent-surface-rect — XComponent SurfaceRect 区域控制
 * 展示 setXComponentSurfaceRect / getXComponentSurfaceRect
 * 及 Controller 生命周期回调 onSurfaceCreated/Changed/Destroyed
 * 元服务兼容性: SurfaceRect 相关 API 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

class SurfaceRectController extends XComponentController {
  onSurfaceCreated(surfaceId: string): void {
    console.info(`onSurfaceCreated: ${surfaceId}`)
  }

  onSurfaceChanged(surfaceId: string, rect: SurfaceRect): void {
    console.info(`onSurfaceChanged: ${surfaceId}, w=${rect.surfaceWidth}, h=${rect.surfaceHeight}`)
  }

  onSurfaceDestroyed(surfaceId: string): void {
    console.info(`onSurfaceDestroyed: ${surfaceId}`)
  }
}

@ComponentV2
export struct XComponentSurfaceRect {
  @Local resultLog: string = '等待操作...'
  @Local surfaceRectInfo: string = '(未获取)'
  @Local rectWidth: number = 300
  @Local rectHeight: number = 300
  @Local rectOffsetX: number = 0
  @Local rectOffsetY: number = 0

  private xComponentController: SurfaceRectController = new SurfaceRectController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('XComponent SurfaceRect 控制')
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

        // ---- 1. XComponent 展示 ----
        Text('1. SURFACE 区域展示')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`当前 Rect: ${this.surfaceRectInfo}`)
          .fontSize(13)
          .fontColor('#666666')
          .fontFamily('monospace')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        XComponent({
          type: XComponentType.SURFACE,
          controller: this.xComponentController
        })
          .width(350)
          .height(300)
          .backgroundColor('#1a1a1a')
          .border({ width: 1, color: '#333333' })
          .onLoad(() => {
            this.appendLog('onLoad: Surface 已创建')
            try {
              const rect = this.xComponentController.getXComponentSurfaceRect()
              this.surfaceRectInfo = `${rect.surfaceWidth}x${rect.surfaceHeight} offset=(${rect.offsetX},${rect.offsetY})`
              this.appendLog(`默认 Rect: ${this.surfaceRectInfo}`)
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`获取 Rect 失败: code=${err.code}`)
            }
          })

        // ---- 2. setXComponentSurfaceRect ----
        Text('2. 设置 Surface 区域')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text(`宽度: ${this.rectWidth}px`)
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('W -50')
            .fontSize(12)
            .onClick(() => {
              this.rectWidth = Math.max(50, this.rectWidth - 50)
            })
          Button('W +50')
            .fontSize(12)
            .onClick(() => {
              this.rectWidth = Math.min(350, this.rectWidth + 50)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Text(`高度: ${this.rectHeight}px`)
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('H -50')
            .fontSize(12)
            .onClick(() => {
              this.rectHeight = Math.max(50, this.rectHeight - 50)
            })
          Button('H +50')
            .fontSize(12)
            .onClick(() => {
              this.rectHeight = Math.min(300, this.rectHeight + 50)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Text(`偏移 X: ${this.rectOffsetX}px  Y: ${this.rectOffsetY}px`)
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('X+25')
            .fontSize(12)
            .onClick(() => {
              this.rectOffsetX = Math.min(50, this.rectOffsetX + 25)
            })
          Button('X-25')
            .fontSize(12)
            .onClick(() => {
              this.rectOffsetX = Math.max(0, this.rectOffsetX - 25)
            })
          Button('Y+25')
            .fontSize(12)
            .onClick(() => {
              this.rectOffsetY = Math.min(50, this.rectOffsetY + 25)
            })
          Button('Y-25')
            .fontSize(12)
            .onClick(() => {
              this.rectOffsetY = Math.max(0, this.rectOffsetY - 25)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 8 }) {
          Button('应用 SurfaceRect')
            .fontSize(13)
            .backgroundColor('#007DFF')
            .onClick(() => {
              try {
                this.xComponentController.setXComponentSurfaceRect({
                  surfaceWidth: this.rectWidth,
                  surfaceHeight: this.rectHeight,
                  offsetX: this.rectOffsetX,
                  offsetY: this.rectOffsetY
                })
                const rect = this.xComponentController.getXComponentSurfaceRect()
                this.surfaceRectInfo = `${rect.surfaceWidth}x${rect.surfaceHeight} offset=(${rect.offsetX},${rect.offsetY})`
                this.appendLog(`Rect 已设置: ${this.surfaceRectInfo}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`设置 Rect 失败: code=${err.code}`)
              }
            })
          Button('重置')
            .fontSize(13)
            .onClick(() => {
              this.rectWidth = 350
              this.rectHeight = 300
              this.rectOffsetX = 0
              this.rectOffsetY = 0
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
          Text('  setXComponentSurfaceRect(rect: SurfaceRect)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  getXComponentSurfaceRect(): SurfaceRect')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('SurfaceRect 属性:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  surfaceWidth: number — 宽度 (px), 最大 8192')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  surfaceHeight: number — 高度 (px), 最大 8192')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetX?: number — 相对组件左上角 x 偏移 (px)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetY?: number — 相对组件左上角 y 偏移 (px)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('Controller 生命周期 (重写 XComponentController):')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onSurfaceCreated(surfaceId: string)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onSurfaceChanged(surfaceId, rect: SurfaceRect)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onSurfaceDestroyed(surfaceId: string)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  surfaceWidth/Height 为 0 或负数时不生效')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  offsetX/Y 异常时默认居中显示')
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
