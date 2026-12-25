/**
 * tabcontent-style — TabContent 样式定制
 * 展示 SubTabBarStyle / BottomTabBarStyle 自定义 TabBar 样式
 * 元服务兼容性：SubTabBarStyle/BottomTabBarStyle 从 API 10+ 可用，元服务 API 11+
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct TabContentStyle {
  @Local resultLog: string = '等待操作...'
  @Local currentIndex: number = 0
  @Local useBottomStyle: boolean = false

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Column({ space: 16 }) {
      Text('TabContent 样式定制')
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

      // 样式切换
      Row({ space: 8 }) {
        Button('SubTabBarStyle')
          .fontSize(12)
          .onClick(() => {
            this.useBottomStyle = false
            this.appendLog('切换 → SubTabBarStyle (顶部标签)')
          })
        Button('BottomTabBarStyle')
          .fontSize(12)
          .onClick(() => {
            this.useBottomStyle = true
            this.appendLog('切换 → BottomTabBarStyle (底部标签)')
          })
      }
      .width('90%')
      .justifyContent(FlexAlign.SpaceAround)

      if (this.useBottomStyle) {
        // BottomTabBarStyle 底部标签栏
        Tabs({ barPosition: BarPosition.End }) {
          TabContent() {
            Column() {
              Text('首页内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('BottomTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new BottomTabBarStyle($r('sys.symbol.ohos_wifi'), '首页'))

          TabContent() {
            Column() {
              Text('发现内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('BottomTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new BottomTabBarStyle($r('sys.symbol.ohos_folder_badge_plus'), '发现'))

          TabContent() {
            Column() {
              Text('消息内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('BottomTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new BottomTabBarStyle($r('sys.symbol.ohos_trash'), '消息'))
        }
        .scrollable(true)
        .barMode(BarMode.Fixed)
        .width('90%')
        .height(250)
        .borderRadius(8)
        .onChange((index: number) => {
          this.currentIndex = index
          this.appendLog(`Tab → ${index}`)
        })
      } else {
        // SubTabBarStyle 顶部标签栏
        Tabs({ barPosition: BarPosition.Start }) {
          TabContent() {
            Column() {
              Text('推荐内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('SubTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new SubTabBarStyle('推荐'))

          TabContent() {
            Column() {
              Text('热门内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('SubTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new SubTabBarStyle('热门'))

          TabContent() {
            Column() {
              Text('最新内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('SubTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new SubTabBarStyle('最新'))

          TabContent() {
            Column() {
              Text('关注内容').fontSize(16).fontWeight(FontWeight.Bold)
              Text('SubTabBarStyle 样式').fontSize(12).fontColor('#666666')
            }.width('100%').padding(16)
          }
          .tabBar(new SubTabBarStyle('关注'))
        }
        .scrollable(true)
        .barMode(BarMode.Scrollable)
        .width('90%')
        .height(250)
        .borderRadius(8)
        .onChange((index: number) => {
          this.currentIndex = index
          this.appendLog(`Tab → ${index}`)
        })
      }

      // API 说明区
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .width('100%')
          .margin({ bottom: 8 })
        Text('TabBar 样式 (元服务 API 11+):')
          .fontSize(12)
          .fontColor('#00B578')
          .fontWeight(FontWeight.Medium)
          .width('100%')
        Text('  SubTabBarStyle(content: string | Resource)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  .indicator(IndicatorStyle) — 下划线样式')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
            .width('100%')
        Text('  .selectedMode(SelectedMode) — 选中模式')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
            .width('100%')
        Text('  .board(BoardStyle) — 背景板样式')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
            .width('100%')
        Text('  .labelStyle(LabelStyle) — 文字样式')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
            .width('100%')
        Text('  BottomTabBarStyle(icon, text)')
          .fontSize(12)
          .fontColor('#666666')
          .fontFamily('monospace')
          .width('100%')
        Text('  .iconStyle(TabBarIconStyle) — 图标样式 (API 12+)')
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
