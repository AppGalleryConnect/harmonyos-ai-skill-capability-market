/**
 * UI Design Kit - Navigation 导航组件基础用法
 * 元服务支持标准 Navigation 组件
 */

@Entry
@ComponentV2
struct UIDesignNavigation {
  @Local currentTitle: string = '首页'
  @Local titleModeValue: number = 0 // 0: Full, 1: Mini, 2: Free

  private titleModeNames: string[] = ['标准', '迷你', '自由']

  build() {
    Column() {
      // 功能标题
      Text('Navigation 导航组件')
        .fontSize(20)
        .fontWeight(FontWeight.Medium)
        .padding({ left: 16, top: 16, right: 16 })

      // API 说明区
      this.buildApiInfo()

      // 参数控制区
      this.buildControls()

      // 结果展示区
      Column() {
        Navigation() {
          NavDestination() {
            Column() {
              Text('首页内容')
                .fontSize(24)
                .fontWeight(FontWeight.Medium)
              Text('这是第一个页面的内容')
                .fontSize(16)
                .fontColor('#666666')
                .margin({ top: 8 })
            }
            .width('100%')
            .justifyContent(FlexAlign.Center)
          }
          .title('首页')
          .onShown(() => {
            this.currentTitle = '首页'
          })

          NavDestination() {
            Column() {
              Text('发现页内容')
                .fontSize(24)
                .fontWeight(FontWeight.Medium)
              Text('这是第二个页面的内容')
                .fontSize(16)
                .fontColor('#666666')
                .margin({ top: 8 })
            }
            .width('100%')
            .justifyContent(FlexAlign.Center)
          }
          .title('发现')
          .onShown(() => {
            this.currentTitle = '发现'
          })

          NavDestination() {
            Column() {
              Text('我的内容')
                .fontSize(24)
                .fontWeight(FontWeight.Medium)
              Text('这是第三个页面的内容')
                .fontSize(16)
                .fontColor('#666666')
                .margin({ top: 8 })
            }
            .width('100%')
            .justifyContent(FlexAlign.Center)
          }
          .title('我的')
          .onShown(() => {
            this.currentTitle = '我的'
          })
        }
        .title(this.currentTitle)
        .titleMode(this.titleModeValue as NavigationTitleMode)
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

      Text('Navigation 是标准的导航组件，元服务完全支持')
        .fontSize(12)
        .fontColor('#666666')
        .margin({ left: 16, top: 4 })

      Text('支持：标题模式、自定义区域、页面生命周期')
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
        Text('标题模式:')
          .fontSize(14)
          .margin({ left: 16, right: 8 })

        ForEach(this.titleModeNames, (name: string, index: number) => {
          Text(name)
            .fontSize(12)
            .padding({ left: 12, right: 12, top: 6, bottom: 6 })
            .borderRadius(16)
            .backgroundColor(this.titleModeValue === index ? '#007DFF' : '#E0E0E0')
            .fontColor(this.titleModeValue === index ? '#FFFFFF' : '#333333')
            .margin({ right: 8 })
            .onClick(() => {
              this.titleModeValue = index
            })
        })
      }
      .width('100%')
      .padding({ bottom: 8 })
    }
    .width('100%')
  }
}