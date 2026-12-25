# Tabs Component

### Tabs

```typescript
@ComponentV2
struct FirstPage {
  @Consumer('navPathStack') navPathStack: NavPathStack = new NavPathStack();

  build() {
    Column() {
      Text("首页")
        .fontSize(24)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 24 })

      Button('跳转到详情页')
        .width(200)
        .height(44)
        .fontSize(16)
        .onClick(() => {
          this.navPathStack.pushPathByName('SecondPage', null);
        })
    }
    .width("100%")
    .height("100%")
    .justifyContent(FlexAlign.Center)
  }
}

// 二级详情页
@ComponentV2
struct SecondPage {
  // 通过 @Consumer 获取父级 Navigation 共享的路由栈
  @Consumer('navPathStack') navPathStack: NavPathStack = new NavPathStack();

  build() {
    // 二级详情页必须使用 NavDestination 封装
    NavDestination() {
      Column() {
        Text('这是二级详情页')
          .fontSize(24)
          .fontWeight(FontWeight.Bold)

        Text('从首页跳转而来')
          .fontSize(16)
          .fontColor('#666666')
          .margin({ top: 12 })

        Button('返回上一页')
          .width(200)
          .height(44)
          .fontSize(16)
          .margin({ top: 32 })
          .onClick(() => {
            this.navPathStack.pop();
          })
      }
      .width('100%')
      .height('100%')
      .justifyContent(FlexAlign.Center)
    }
    .title('详情页')
    .hideBackButton(false)
  }
}

@Entry
@ComponentV2
struct Index {
  // Navigation 路由栈 —— 通过 @Provider 共享给所有子组件
  @Provider('navPathStack') navPathStack: NavPathStack = new NavPathStack();

  // Tabs 控制器与当前索引
  @Local currentIndex: number = 0;
  @Local tabController: TabsController = new TabsController();

  // 自定义 Tab 标签 Builder
  @Builder
  CustomTabBuilder(title: string, targetIndex: number, icon: Resource) {
    Column() {
      Image(icon)
        .width(24)
        .height(24)
        .opacity(this.currentIndex === targetIndex ? 1.0 : 0.5)

      Text(title)
        .fontSize(11)
        .margin({ top: 4 })
        .fontColor(this.currentIndex === targetIndex ? '#007DFF' : '#8E8E93')
        .fontWeight(this.currentIndex === targetIndex ? FontWeight.Medium : FontWeight.Normal)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .onClick(() => {
      this.currentIndex = targetIndex;
      this.tabController.changeIndex(targetIndex);
    })
  }

  // 二级页面路由表
  @Builder
  PageMap(name: string, params: Object) {
    if (name === 'SecondPage') {
      SecondPage()
    }
  }

  build() {
    // Navigation 作为顶层路由容器
    Navigation(this.navPathStack) {
      // Tabs 占满 Navigation 首页内容区
      Tabs({
        barPosition: BarPosition.End,   // Tab 栏在底部
        controller: this.tabController
      }) {
        TabContent() {
          FirstPage()
        }
        .tabBar(this.CustomTabBuilder('首页', 0, $r('app.media.icon')))

        TabContent() {
          Text("页面2")
        }
        .tabBar(this.CustomTabBuilder('发现', 1, $r('app.media.icon')))

        TabContent() {
          Text("页面3")
        }
        .tabBar(this.CustomTabBuilder('我的', 2, $r('app.media.icon')))
      }
      .barMode(BarMode.Fixed)
      .barHeight(56)
      .animationDuration(300)
      .onChange((index: number) => {
        this.currentIndex = index;
      })
    }
    .navDestination(this.PageMap)
    .hideTitleBar(true)
    .mode(NavigationMode.Stack)
    .title('')
  }
}
```
