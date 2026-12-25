/**
 * xcomponent-surface-basic — XComponent 基础 SURFACE 创建
 * 展示 XComponent 创建、SurfaceId 获取、onLoad/onDestroy 生命周期
 * 元服务兼容性: XComponent(options) 从 API 12+ 可用 (元服务 API 12+)
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct XComponentSurfaceBasic {
  @Local resultLog: string = '等待操作...'
  @Local surfaceId: string = ''
  @Local isLoaded: boolean = false
  @Local xcWidth: number = 300
  @Local xcHeight: number = 300

  private xComponentController: XComponentController = new XComponentController()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('XComponent 基础 SURFACE')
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

        // ---- 1. XComponent SURFACE 展示 ----
        Text('1. SURFACE 类型组件')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Text(`加载状态: ${this.isLoaded ? '已加载' : '未加载'}`)
          .fontSize(14)
          .fontColor(this.isLoaded ? '#00B578' : '#FF6B00')
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Text(`SurfaceId: ${this.surfaceId || '(未获取)'}`)
          .fontSize(13)
          .fontColor('#666666')
          .fontFamily('monospace')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        XComponent({
          type: XComponentType.SURFACE,
          controller: this.xComponentController
        })
          .width(this.xcWidth)
          .height(this.xcHeight)
          .backgroundColor('#000000')
          .onLoad(() => {
            this.isLoaded = true
            try {
              this.surfaceId = this.xComponentController.getXComponentSurfaceId()
              this.appendLog(`onLoad: Surface 创建成功, id=${this.surfaceId}`)
            } catch (error) {
              const err = error as BusinessError
              this.appendLog(`onLoad 获取 SurfaceId 失败: code=${err.code}`)
            }
          })
          .onDestroy(() => {
            this.isLoaded = false
            this.surfaceId = ''
            this.appendLog('onDestroy: Surface 已销毁')
          })

        // ---- 2. 尺寸控制 ----
        Text('2. 调整组件尺寸')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Text(`当前尺寸: ${this.xcWidth} x ${this.xcHeight}`)
          .fontSize(13)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16 })

        Row({ space: 8 }) {
          Button('300x300')
            .fontSize(12)
            .onClick(() => {
              this.xcWidth = 300
              this.xcHeight = 300
              this.appendLog('尺寸调整为 300x300')
            })
          Button('200x200')
            .fontSize(12)
            .onClick(() => {
              this.xcWidth = 200
              this.xcHeight = 200
              this.appendLog('尺寸调整为 200x200')
            })
          Button('350x200')
            .fontSize(12)
            .onClick(() => {
              this.xcWidth = 350
              this.xcHeight = 200
              this.appendLog('尺寸调整为 350x200')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // ---- 3. getXComponentContext ----
        Text('3. getXComponentContext')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Button('获取 Context')
            .fontSize(13)
            .onClick(() => {
              try {
                const ctx = this.xComponentController.getXComponentContext()
                this.appendLog(`Context 获取成功: ${JSON.stringify(ctx)}`)
              } catch (error) {
                const err = error as BusinessError
                this.appendLog(`Context 获取失败: code=${err.code}, msg=${err.message}`)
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
          Text('  XComponent({ type: XComponentType.SURFACE, controller })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  XComponentController.getXComponentSurfaceId(): string')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  XComponentController.getXComponentContext(): Object')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('生命周期回调:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  onLoad — Surface 创建后回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onDestroy — Surface 销毁后回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('XComponentType 枚举:')
            .fontSize(12)
            .fontColor('#333333')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  SURFACE — 独立 Surface, 用于 EGL/GLES 和媒体写入')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  TEXTURE — 与组件树共享 Surface')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  COMPONENT — 容器组件模式')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意:')
            .fontSize(12)
            .fontColor('#FF6B00')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  SURFACE 类型默认黑色背景')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  onLoad 中获取 SurfaceId (推荐)')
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
