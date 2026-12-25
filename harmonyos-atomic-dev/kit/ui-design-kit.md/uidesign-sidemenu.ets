/**
 * UI Design Kit - SideBarContainer 侧边栏组件
 * 元服务支持标准 SideBarContainer 组件
 */
interface InterfaceMenuItem {
  icon: Resource
  title: string
  hasNewMessage?: boolean
  messageCount?: number
}

@Entry
@ComponentV2
struct UIDesignSideMenu {
  @Local currentIndex: number = 0

  private menuItems: InterfaceMenuItem[] = [
    { icon: $r('sys.symbol.house'), title: '首页', hasNewMessage: true, messageCount: 3 },
    { icon: $r('sys.symbol.magnifyingglass'), title: '搜索' },
    { icon: $r('sys.symbol.person_2'), title: '我的' },
    { icon: $r('sys.symbol.gearshape'), title: '设置' }
  ]

  build() {
    Column() {
      // 功能标题
      Text('SideBarContainer 侧边栏')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        Row() {
          // 侧边栏内容
          Column() {
            Text('侧边栏菜单')
              .fontSize(20)
              .fontWeight(FontWeight.Medium)
              .margin({ top: 20, bottom: 20, left: 16 })

            ForEach(this.menuItems, (item: InterfaceMenuItem, index: number) => {
              Row() {
                SymbolGlyph(item.icon)
                  .fontSize(24)
                  .fontColor(['#333333'])
                  .margin({ right: 12 })

                Text(item.title)
                  .fontSize(16)
                  .fontColor('#333333')
                  .layoutWeight(1)

                if (item.hasNewMessage && item.messageCount) {
                  Badge({
                    count: item.messageCount,
                    position: BadgePosition.RightTop,
                    style: { fontSize: 10, badgeSize: 16 }
                  }) {
                    SymbolGlyph($r('sys.symbol.bell_fill'))
                      .fontSize(20)
                      .fontColor(['#FF3B30'])
                  }
                }
              }
              .width('100%')
              .height(48)
              .padding({ left: 16, right: 16 })
              .backgroundColor(this.currentIndex === index ? '#E6F2FF' : '#FFFFFF')
              .borderRadius(8)
              .margin({ bottom: 8 })
              .onClick(() => {
                this.currentIndex = index
              })
            })
          }
          .width(280)
          .height(400)
          .padding(16)
          .backgroundColor('#FFFFFF')
          .border({ width: { right: 1 }, color: '#E0E0E0' })

          // 主内容区域
          Column() {
            Text('主内容区域')
              .fontSize(20)
              .fontWeight(FontWeight.Medium)
              .fontColor('#333333')
              .margin({ top: 40 })
            Text(`当前选中: ${this.menuItems[this.currentIndex].title}`)
              .fontSize(16)
              .fontColor('#666666')
              .margin({ top: 12 })
          }
          .width('100%')
          .height(400)
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        }
        .width('100%')
        .height(400)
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
  buildApiInfo() {
    Column() {
      Text('API 说明')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .margin({ left: 16, top: 12 })

      Text('SideBarContainer 提供侧边导航解决方案，元服务完全支持')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：嵌入模式、悬浮模式、红点通知')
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

      Text('点击菜单项切换选中状态')
        .fontSize(14)
        .fontColor('#666666')
        .padding({ left: 16, right: 16 })
    }
    .width('100%')
  }
}