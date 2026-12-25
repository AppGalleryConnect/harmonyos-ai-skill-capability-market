/**
 * UI Design Kit - Tabs 底部页签组件
 * 元服务支持标准 Tabs 组件
 */

@Entry
@ComponentV2
struct UIDesignTabs {
  @Local currentIndex: number = 0
  @Local showDivider: boolean = true

  private tabTitles: string[] = ['首页', '发现', '消息', '我的']

  build() {
    Column() {
      // 功能标题
      Text('Tabs 底部页签')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        Tabs({
          barPosition: BarPosition.End,
          index: this.currentIndex
        }) {
          TabContent() {
            this.buildTabContent(0)
          }
          .tabBar(this.tabBuilder(0))

          TabContent() {
            this.buildTabContent(1)
          }
          .tabBar(this.tabBuilder(1))

          TabContent() {
            this.buildTabContent(2)
          }
          .tabBar(this.tabBuilder(2))

          TabContent() {
            this.buildTabContent(3)
          }
          .tabBar(this.tabBuilder(3))
        }
        .onChange((index: number) => {
          this.currentIndex = index
        })
        .width('100%')
        .height(400)
        // 根据条件添加分隔线（在 TabContent 和 TabBar 之间）
        .divider({ strokeWidth: 1, color: this.showDivider ? '#D9D9D9' : Color.Transparent, startMargin: 0, endMargin: 0 })
      }
      .layoutWeight(1)
      .margin({ left: 16, right: 16, top: 16, bottom: 16 })
      .borderRadius(12)
      .backgroundColor('#F5F5F5')
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  buildTabContent(index: number) {
    Column() {
      Text(this.tabTitles[index])
        .fontSize(24)
        .fontWeight(FontWeight.Medium)
        .margin({ top: 40 })

      Text(`这是${this.tabTitles[index]}的内容区域`)
        .fontSize(16)
        .fontColor('#666666')
        .margin({ top: 12 })

      Scroll() {
        Column() {
          ForEach(Array(20), (_: ESObject, i: number) => {
            Text(`列表项 ${i + 1}`)
              .width('100%')
              .height(50)
              .padding({ left: 16 })
              .borderRadius(8)
              .backgroundColor('#FFFFFF')
              .margin({ top: 8 })
          })
        }
        .width('100%')
        .padding({ left: 16, right: 16, bottom: 16 })
      }
      .layoutWeight(1)
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  tabBuilder(index: number) {
    Column() {
      if (index === this.currentIndex) {
        SymbolGlyph($r('sys.symbol.house_fill'))
          .fontSize(24)
          .fontColor(['#007DFF'])
      } else {
        SymbolGlyph($r('sys.symbol.house'))
          .fontSize(24)
          .fontColor(['#999999'])
      }
      Text(this.tabTitles[index])
        .fontSize(12)
        .fontColor(index === this.currentIndex ? '#007DFF' : '#999999')
        .margin({ top: 4 })
    }
    .justifyContent(FlexAlign.Center)
    .height(50)
    .width(70)
  }

  @Builder
  buildApiInfo() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12 })

      Text('Tabs 提供底部页签导航功能，元服务完全支持')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：系统 Symbol 图标、点击反馈、分隔线')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 2 })
    }
    .width('100%')
    .padding({ bottom: 12 })
  }

  @Builder
  buildControls() {
    Column() {
      Text('参数控制')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12, bottom: 8 })

      Row() {
        Text('显示分隔线:')
          .fontSize(14)
          .margin({ left: 16, right: 8 })

        Text('是')
          .fontSize(12)
          .padding({ left: 12, right: 12, top: 6, bottom: 6 })
          .borderRadius(16)
          .backgroundColor(this.showDivider ? '#007DFF' : '#E0E0E0')
          .fontColor(this.showDivider ? '#FFFFFF' : '#333333')
          .margin({ right: 8 })
          .onClick(() => {
            this.showDivider = true
          })

        Text('否')
          .fontSize(12)
          .padding({ left: 12, right: 12, top: 6, bottom: 6 })
          .borderRadius(16)
          .backgroundColor(!this.showDivider ? '#007DFF' : '#E0E0E0')
          .fontColor(!this.showDivider ? '#FFFFFF' : '#333333')
          .onClick(() => {
            this.showDivider = false
          })
      }
      .width('100%')
      .padding({ bottom: 8 })
    }
    .width('100%')
  }
}