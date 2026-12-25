/**
 * 无障碍高级特性场景
 * 演示 accessibilityVirtualNode 和 accessibilityTextHint 的使用
 * 元服务支持情况：accessibilityVirtualNode(API 11+), accessibilityTextHint(API 12+)
 * 注意：accessibilityFocusDrawLevel 在元服务中不支持 (API 19+ 不支持元服务)
 */

@Entry
@ComponentV2
struct AccessibilityAdvanced {
  @Local useVirtualNode: boolean = false;
  @Local message: string = '请开启屏幕朗读测试';

  // 虚拟节点构建器
  @Builder
  VirtualNodeContent() {
    Column() {
      Text('虚拟节点')
        .fontSize(18)
        .fontColor('#FFFFFF')
    }
    .width(100)
    .height(100)
    .backgroundColor('#2196F3')
    .justifyContent(FlexAlign.Center)
    .borderRadius(8)
  }

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍高级特性')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityVirtualNode: 为自绘制组件添加虚拟无障碍节点 (API 11+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilityTextHint: 设置组件的文本提示信息 (API 12+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('注意：accessibilityFocusDrawLevel 在元服务中不支持')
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

        // 虚拟节点开关
        Row({ space: 12 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.useVirtualNode })
            .onChange((isOn: boolean) => {
              this.useVirtualNode = isOn;
              this.message = isOn ? '虚拟节点已启用' : '虚拟节点已禁用';
            })
          Text('启用虚拟节点')
            .fontSize(14)
        }
        .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F0F8FF')
      .borderRadius(8)

      // 虚拟节点演示
      Column({ space: 8 }) {
        Text('虚拟节点演示')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Column() {
          Text('自绘制区域')
            .fontSize(16)
            .textAlign(TextAlign.Center)
        }
        .width(150)
        .height(150)
        .backgroundColor('#FF9800')
        .justifyContent(FlexAlign.Center)
        .borderRadius(12)
        .accessibilityVirtualNode(this.useVirtualNode ? this.VirtualNodeContent : undefined)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
      .borderRadius(8)

      // 文字提示演示
      Column({ space: 8 }) {
        Text('文字提示演示')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        TextInput({ placeholder: '请输入内容' })
          .width('100%')
          .accessibilityTextHint('请输入6位数字验证码')

        Text('此输入框在无障碍模式下会提示"请输入6位数字验证码"')
          .fontSize(12)
          .fontColor('#666666')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
      .borderRadius(8)

      // 焦点层级限制说明
      Column({ space: 8 }) {
        Text('焦点层级限制')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor('#F44336')

        Text('accessibilityFocusDrawLevel 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFE0B2')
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