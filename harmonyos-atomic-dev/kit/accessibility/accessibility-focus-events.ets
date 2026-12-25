/**
 * 无障碍焦点事件场景
 * 演示 onAccessibilityFocus 和 onAccessibilityHover 的使用
 * 元服务支持情况：onAccessibilityFocus(API 18+), onAccessibilityHover(API 12+)
 * 注意：onAccessibilityActionIntercept 在元服务中不支持 (API 20+ 不支持元服务)
 */

@Entry
@ComponentV2
struct AccessibilityFocusEvents {
  @Local focusStatus: string = '未聚焦';
  @Local hoverStatus: string = '未悬浮';

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍焦点事件')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('onAccessibilityFocus: 监听组件获取/失去焦点 (API 18+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('onAccessibilityHover: 监听无障碍悬浮事件 (API 12+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('注意：onAccessibilityActionIntercept 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)

      // 焦点事件示例
      Column({ space: 8 }) {
        Text('焦点事件 (onAccessibilityFocus)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Row({ space: 12 }) {
          Button('按钮 A')
            .onAccessibilityFocus((isFocus: boolean) => {
              this.focusStatus = isFocus ? '按钮 A 获得焦点' : '按钮 A 失去焦点';
            })

          Button('按钮 B')
            .onAccessibilityFocus((isFocus: boolean) => {
              this.focusStatus = isFocus ? '按钮 B 获得焦点' : '按钮 B 失去焦点';
            })
        }
        .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
      .borderRadius(8)

      // 悬浮事件示例
      Column({ space: 8 }) {
        Text('悬浮事件 (onAccessibilityHover)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Button('悬浮测试按钮')
          .width('100%')
          .onAccessibilityHover((isHover: boolean) => {
            this.hoverStatus = isHover ? '悬浮中' : '悬浮结束';
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
      .borderRadius(8)

      // 操作拦截限制说明
      Column({ space: 8 }) {
        Text('操作拦截限制')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor('#F44336')

        Text('onAccessibilityActionIntercept 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
        Text('仅支持焦点和悬浮事件监听')
          .fontSize(12)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFE0B2')
      .borderRadius(8)

      // 结果展示区
      Column({ space: 8 }) {
        Text('事件信息')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
        Text(this.focusStatus)
          .fontSize(12)
          .width('100%')
        Text(this.hoverStatus)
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