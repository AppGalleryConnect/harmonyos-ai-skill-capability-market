/**
 * 无障碍组件类型场景
 * 演示 accessibilityRole 的使用
 * 元服务支持情况：accessibilityRole(API 18+)
 * 注意：AccessibilityRoleType 枚举在元服务中可用，但需要正确的导入
 */

@Entry
@ComponentV2
struct AccessibilityRoleType {
  @Local message: string = '当前组件：自定义区域';

  // 使用数字值代替枚举，因为枚举导入存在问题
  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍组件类型')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityRole: 设置组件的无障碍类型，影响屏幕朗读播报')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('让屏幕朗读按照指定类型播报组件内容')
          .fontSize(12)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)

      // 演示区域
      Column({ space: 12 }) {
        Text('演示组件 (开启屏幕朗读后测试)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Column()
          .width(120)
          .height(120)
          .backgroundColor('#2196F3')
          .borderRadius(12)
          .justifyContent(FlexAlign.Center)
          .onClick(() => {
            this.message = '组件被点击';
          })
          .accessibilityRole(5) // AccessibilityRoleType.BUTTON = 5
          .accessibilityText('自定义操作区域')

        Text('此方形组件会按照按钮类型播报')
          .fontSize(12)
          .fontColor('#666666')
          .textAlign(TextAlign.Center)
          .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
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
      .backgroundColor('#FFF3E0')
      .borderRadius(8)
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
  }
}