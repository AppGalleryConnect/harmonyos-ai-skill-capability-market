/**
 * 无障碍分组场景
 * 演示 accessibilityGroup 的使用
 * 元服务支持情况：accessibilityGroup(API 11+)
 */

@Entry
@ComponentV2
struct AccessibilityGroup {
  @Local useGroup: boolean = false;
  @Local usePreferred: boolean = false;
  @Local message: string = '请开启屏幕朗读测试';
  @Local hoverInfo: string = '未悬浮';

  // 分组示例1：无分组
  @Builder
  NoGroupExample() {
    Column({ space: 8 }) {
      Text('2026年')
        .fontSize(18)
        .onAccessibilityHover((isHover: boolean) => {
          this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
        })
      Text('1月27日')
        .fontSize(18)
        .onAccessibilityHover((isHover: boolean) => {
          this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
        })
      Text('星期二')
        .fontSize(18)
        .onAccessibilityHover((isHover: boolean) => {
          this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
        })
    }
    .padding(12)
    .border({ width: 2, color: '#2196F3' })
    .borderRadius(8)
  }

  // 分组示例2：启用分组
  @Builder
  GroupExample() {
    Column({ space: 8 }) {
      Text('2026年')
        .fontSize(18)
        .accessibilityText('年')
      Text('1月27日')
        .fontSize(18)
        .accessibilityText('月日')
      Text('星期二')
        .fontSize(18)
        .accessibilityText('星期')
    }
    .accessibilityGroup(true, { accessibilityPreferred: this.usePreferred })
    .accessibilityText('日期信息')
    .padding(12)
    .border({ width: 2, color: '#4CAF50' })
    .borderRadius(8)
    .onAccessibilityHover((isHover: boolean) => {
      this.hoverInfo = isHover ? '悬浮中' : '未悬浮';
    })
  }

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍分组')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityGroup: 将组件及其子组件作为一个整体无障碍节点')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('子组件将不再被单独识别，文本会被拼接播报')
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
          Checkbox({ name: 'group', group: 'params' })
            .select(this.useGroup)
            .onChange((value: boolean) => {
              this.useGroup = value;
              this.message = this.useGroup ? '已启用分组模式' : '已禁用分组模式';
            })
          Text('启用分组')
            .fontSize(14)
        }

        Row({ space: 12 }) {
          Checkbox({ name: 'preferred', group: 'params' })
            .select(this.usePreferred)
            .onChange((value: boolean) => {
              this.usePreferred = value;
              this.message = this.usePreferred ? '已启用优先文本模式' : '已禁用优先文本模式';
            })
          Text('优先使用子组件无障碍文本')
            .fontSize(14)
        }
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F0F8FF')
      .borderRadius(8)

      // 演示区域
      Column({ space: 8 }) {
        Text('演示组件 (开启屏幕朗读后测试)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        if (!this.useGroup) {
          this.NoGroupExample()
        } else {
          this.GroupExample()
        }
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
        Text(this.hoverInfo)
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