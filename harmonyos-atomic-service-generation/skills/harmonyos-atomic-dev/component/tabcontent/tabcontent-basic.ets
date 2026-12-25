/**
 * tabcontent-basic — TabContent 基础用法
 * 展示 Tabs + TabContent 基础导航、barPosition、barMode、SubTabBarStyle
 * 元服务兼容性：Tabs/TabContent 从 API 4+/7+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TabContentBasic {
  @Local resultLog: string = '等待操作...'
  @Local currentIndex: number = 0
  @Local barMode: BarMode = BarMode.Fixed

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Column({ space: 16 }) {
      Text('TabContent 基础用法')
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

      // 参数控制
      Row({ space: 8 }) {
        Text('barMode:').fontSize(13)
        Button('Fixed')
          .fontSize(12)
          .onClick(() => {
            this.barMode = BarMode.Fixed
            this.appendLog('barMode → Fixed')
          })
        Button('Scrollable')
          .fontSize(12)
          .onClick(() => {
            this.barMode = BarMode.Scrollable
            this.appendLog('barMode → Scrollable')
          })
      }
      .width('90%')
      .justifyContent(FlexAlign.Start)

      // Tabs 展示区
      Tabs({ barPosition: BarPosition.Start, index: this.currentIndex }) {
        TabContent() {
          Column({ space: 8 }) {
            Text('首页内容')
              .fontSize(18)
              .fontWeight(FontWeight.Bold)
            Text('这是首页的 TabContent 区域')
              .fontSize(13)
              .fontColor('#666666')
            Text(`当前索引: ${this.currentIndex}`)
              .fontSize(12)
              .fontColor('#317AF7')
          }
          .width('100%')
          .padding(16)
          .alignItems(HorizontalAlign.Start)
        }
        .tabBar('首页')

        TabContent() {
          Column({ space: 8 }) {
            Text('发现内容')
              .fontSize(18)
              .fontWeight(FontWeight.Bold)
            Text('这是发现的 TabContent 区域')
              .fontSize(13)
              .fontColor('#666666')
          }
          .width('100%')
          .padding(16)
          .alignItems(HorizontalAlign.Start)
        }
        .tabBar('发现')

        TabContent() {
          Column({ space: 8 }) {
            Text('消息内容')
              .fontSize(18)
              .fontWeight(FontWeight.Bold)
            Text('这是消息的 TabContent 区域')
              .fontSize(13)
              .fontColor('#666666')
          }
          .width('100%')
          .padding(16)
          .alignItems(HorizontalAlign.Start)
        }
        .tabBar('消息')

        TabContent() {
          Column({ space: 8 }) {
            Text('我的内容')
              .fontSize(18)
              .fontWeight(FontWeight.Bold)
            Text('这是我的 TabContent 区域')
              .fontSize(13)
              .fontColor('#666666')
          }
          .width('100%')
          .padding(16)
          .alignItems(HorizontalAlign.Start)
        }
        .tabBar('我的')
      }
      .scrollable(true)
      .barMode(this.barMode)
      .width('90%')
      .height(200)
      .borderRadius(8)
      .backgroundColor('#FAFAFA')
      .onChange((index: number) => {
        this.currentIndex = index
        this.appendLog(`Tab 切换 → 索引 ${index}`)
      })

      Text(`当前 Tab 索引: ${this.currentIndex}`)
        .fontSize(12)
        .fontColor('#317AF7')

      // API 说明区
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .width('100%')
          .margin({ bottom: 8 })
        Text('Tabs + TabContent (元服务 API 11+):')
          .fontSize(12)
          .fontColor('#00B578')
          .fontWeight(FontWeight.Medium)
          .width('100%')
        Text('  Tabs({ barPosition?, index? }) { TabContent()... }')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  .barMode(Fixed | Scrollable)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  .scrollable(boolean) / .barPosition(Start|End)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  .onChange((index: number) => void)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('TabContent:')
          .fontSize(12)
          .fontColor('#00B578')
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ top: 4 })
        Text('  .tabBar(string | SubTabBarStyle | BottomTabBarStyle)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  宽度自动填满 Tabs，高度 = Tabs高度 - TabBar高度')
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
}
