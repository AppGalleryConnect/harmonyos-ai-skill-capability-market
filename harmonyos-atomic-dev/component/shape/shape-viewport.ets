/**
 * shape-viewport — Shape viewPort 视口缩放与平移
 * 展示 viewPort 的 x/y/width/height 对图形缩放、平移效果
 * 元服务兼容性：viewPort 从 API 7+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ShapeViewport {
  @Local resultLog: string = '等待操作...'
  @Local viewPortWidth: number = 300
  @Local viewPortHeight: number = 300
  @Local viewPortX: number = 0
  @Local viewPortY: number = 0

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Shape viewPort 视口')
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

        // ---- 1. 放大效果 ----
        Text('1. viewPort 缩放 (小视口 → 放大)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          Column() {
            Text('原始').fontSize(12)
            Circle({ width: 75, height: 75 }).fill('#317AF7')
          }
          Column() {
            Text('放大2x').fontSize(12)
            Shape() {
              Rect().width('100%').height('100%').fill('#317AF7')
              Circle({ width: 75, height: 75 }).fill('#D5D5D5')
            }
            .viewPort({ x: 0, y: 0, width: 75, height: 75 })
            .width(150)
            .height(150)
            .backgroundColor('#17A98D')
          }
          Column() {
            Text('缩小0.5x').fontSize(12)
            Shape() {
              Rect().width('100%').height('100%').fill('#D5D5D5')
              Circle({ width: 75, height: 75 }).fill('#317AF7')
            }
            .viewPort({ x: 0, y: 0, width: 300, height: 300 })
            .width(150)
            .height(150)
            .backgroundColor('#17A98D')
          }
        }

        // ---- 2. 动态 viewPort ----
        Text('2. 动态 viewPort 调节')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Shape() {
          Rect().width('100%').height('100%').fill('#0097D4')
          Circle({ width: 150, height: 150 }).fill('#E87361')
        }
        .viewPort({
          x: this.viewPortX,
          y: this.viewPortY,
          width: this.viewPortWidth,
          height: this.viewPortHeight
        })
        .width(200)
        .height(200)
        .backgroundColor('#F5DC62')

        Text(`viewPort: x=${this.viewPortX}, y=${this.viewPortY}, w=${this.viewPortWidth}, h=${this.viewPortHeight}`)
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')

        // 参数控制
        Row({ space: 8 }) {
          Text('缩放:').fontSize(13)
          Button('放大')
            .fontSize(12)
            .onClick(() => {
              this.viewPortWidth = Math.max(50, this.viewPortWidth - 50)
              this.viewPortHeight = Math.max(50, this.viewPortHeight - 50)
              this.appendLog(`viewPort 缩小 → ${this.viewPortWidth}x${this.viewPortHeight} (图形放大)`)
            })
          Button('缩小')
            .fontSize(12)
            .onClick(() => {
              this.viewPortWidth = Math.min(600, this.viewPortWidth + 50)
              this.viewPortHeight = Math.min(600, this.viewPortHeight + 50)
              this.appendLog(`viewPort 放大 → ${this.viewPortWidth}x${this.viewPortHeight} (图形缩小)`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 8 }) {
          Text('平移:').fontSize(13)
          Button('←左')
            .fontSize(12)
            .onClick(() => {
              this.viewPortX -= 30
              this.appendLog(`viewPort x → ${this.viewPortX}`)
            })
          Button('→右')
            .fontSize(12)
            .onClick(() => {
              this.viewPortX += 30
              this.appendLog(`viewPort x → ${this.viewPortX}`)
            })
          Button('↑上')
            .fontSize(12)
            .onClick(() => {
              this.viewPortY -= 30
              this.appendLog(`viewPort y → ${this.viewPortY}`)
            })
          Button('↓下')
            .fontSize(12)
            .onClick(() => {
              this.viewPortY += 30
              this.appendLog(`viewPort y → ${this.viewPortY}`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Button('重置')
          .fontSize(13)
          .onClick(() => {
            this.viewPortWidth = 300
            this.viewPortHeight = 300
            this.viewPortX = 0
            this.viewPortY = 0
            this.appendLog('viewPort 已重置')
          })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('viewPort (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  .viewPort({ x?, y?, width?, height? })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  x/y: 视口起始点坐标 (默认0)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  width/height: 视口尺寸')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('原理:')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ top: 4 })
          Text('  viewPort < 组件尺寸 → 图形放大')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  viewPort > 组件尺寸 → 图形缩小')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  负 x/y → 视口偏移 (图形平移)')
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
