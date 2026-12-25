/**
 * 无障碍文本播报场景
 * 演示 accessibilityText 和 accessibilityDescription 的使用
 * 元服务支持情况：accessibilityText(API 11+), accessibilityDescription(API 11+)
 * 注意：sendAccessibilityEvent 在元服务中不支持
 */

@Entry
@ComponentV2
struct AccessibilityTextAnnounce {
  @Local announceText: string = '状态：未播报';
  @Local message: string = '请开启屏幕朗读测试';

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍文本播报')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityText: 设置组件的无障碍文本，优先播报此内容')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilityDescription: 设置组件的操作说明')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('注意：sendAccessibilityEvent 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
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

        TextInput({ placeholder: '输入无障碍文本', text: this.announceText })
          .onChange((value: string) => {
            this.announceText = value;
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F0F8FF')
      .borderRadius(8)

      // 演示组件
      Column({ space: 8 }) {
        Text('演示组件 (开启屏幕朗读后聚焦)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Button('播放图标按钮')
          .accessibilityText(this.announceText)
          .accessibilityDescription('点击即可播放音乐')
          .onClick(() => {
            this.message = '按钮被点击';
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
      .borderRadius(8)

      // 结果展示区
      Column({ space: 8 }) {
        Text('执行结果')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
        Text(this.message)
          .fontSize(12)
          .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
      .borderRadius(8)
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
  }
}