/**
 * 无障碍导航焦点场景
 * 演示 accessibilityNextFocusId、accessibilityDefaultFocus 和 accessibilityScrollTriggerable 的使用
 * 元服务支持情况：accessibilityNextFocusId(API 18+), accessibilityDefaultFocus(API 18+), accessibilityScrollTriggerable(API 18+)
 */

@Entry
@ComponentV2
struct AccessibilityNavigation {
  @Local focusOrder: 'default' | 'custom' = 'default';
  @Local scrollEnabled: boolean = true;
  @Local message: string = '默认焦点顺序';

  // 列表数据
  @Local items: string[] = [];
  @Local itemCount: number = 20;

  aboutToAppear(): void {
    for (let i = 1; i <= this.itemCount; i++) {
      this.items.push(`项目 ${i}`);
    }
  }

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍导航焦点')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityNextFocusId: 指定下一个焦点组件 (API 18+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilityDefaultFocus: 设置页面初始焦点 (API 18+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilityScrollTriggerable: 控制滚动触发 (API 18+)')
          .fontSize(12)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)

      // 参数控制区
      Column({ space: 12 }) {
        Text('参数设置')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Row({ space: 12 }) {
          Radio({ value: 'default', group: 'focus' })
            .checked(this.focusOrder === 'default')
            .onChange(() => {
              this.focusOrder = 'default';
              this.message = '使用默认焦点顺序';
            })
          Text('默认顺序')
            .fontSize(14)
        }

        Row({ space: 12 }) {
          Radio({ value: 'custom', group: 'focus' })
            .checked(this.focusOrder === 'custom')
            .onChange(() => {
              this.focusOrder = 'custom';
              this.message = '使用自定义焦点顺序 (A->C->E->B->D)';
            })
          Text('自定义顺序')
            .fontSize(14)
        }

        Row({ space: 12 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.scrollEnabled })
            .onChange((isOn: boolean) => {
              this.scrollEnabled = isOn;
              this.message = isOn ? '滚动触发已启用' : '滚动触发已禁用';
            })
          Text('启用滚动触发')
            .fontSize(14)
        }
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F0F8FF')
      .borderRadius(8)

      // 焦点顺序演示
      Column({ space: 8 }) {
        Text('焦点顺序演示')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Row({ space: 12 }) {
          Button('A')
            .id('btn-a')
            .accessibilityNextFocusId(this.focusOrder === 'custom' ? 'btn-c' : '')
          Button('B')
            .id('btn-b')
            .accessibilityNextFocusId(this.focusOrder === 'custom' ? 'btn-d' : '')
        }
        .width('100%')

        Row({ space: 12 }) {
          Button('C')
            .id('btn-c')
            .accessibilityNextFocusId(this.focusOrder === 'custom' ? 'btn-e' : '')
          Button('D')
            .id('btn-d')
            .accessibilityNextFocusId(this.focusOrder === 'custom' ? 'btn-a' : '')
        }
        .width('100%')

        Button('E')
          .id('btn-e')
          .accessibilityNextFocusId(this.focusOrder === 'custom' ? 'btn-b' : '')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
      .borderRadius(8)

      // 滚动列表演示
      Column({ space: 8 }) {
        Text('滚动触发演示')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        List({ space: 8 }) {
          ForEach(this.items, (item: string, index: number) => {
            ListItem() {
              Text(item)
                .width('100%')
                .height(50)
                .textAlign(TextAlign.Center)
            }
          })
        }
        .width('100%')
        .height(200)
        .accessibilityScrollTriggerable(this.scrollEnabled)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
      .borderRadius(8)

      // 初始焦点演示
      Column({ space: 8 }) {
        Text('初始焦点演示 (默认聚焦此按钮)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Button('默认焦点按钮')
          .accessibilityDefaultFocus(true)
          .onClick(() => {
            this.message = '默认焦点按钮被点击';
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E1F5FE')
      .borderRadius(8)

      // 结果展示区
      Column({ space: 8 }) {
        Text('状态信息')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
        Text(this.message)
          .fontSize(12)
          .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F3E5F5')
      .borderRadius(8)
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
  }
}