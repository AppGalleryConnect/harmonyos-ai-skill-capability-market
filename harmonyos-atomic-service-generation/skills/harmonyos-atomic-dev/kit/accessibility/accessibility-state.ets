/**
 * 无障碍状态管理场景
 * 演示 accessibilityChecked、accessibilitySelected 和 accessibilityLevel 的使用
 * 元服务支持情况：accessibilityChecked(API 13+), accessibilitySelected(API 13+), accessibilityLevel(API 11+)
 */

@Entry
@ComponentV2
struct AccessibilityState {
  @Local level: string = 'auto';
  @Local message: string = '请开启屏幕朗读测试';

  // 多选状态
  @Local checkedItems: Set<number> = new Set<number>([1, 3]);

  // 单选状态
  @Local selectedItem: number = 2;

  // 重要性状态
  @Local visibleLevel: string = 'yes';

  toggleCheck(item: number): void {
    if (this.checkedItems.has(item)) {
      this.checkedItems.delete(item);
    } else {
      this.checkedItems.add(item);
    }
    this.message = `选中项: ${Array.from(this.checkedItems).join(', ')}`;
  }

  selectItem(item: number): void {
    this.selectedItem = item;
    this.message = `当前选中: 选项${item}`;
  }

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍状态管理')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('accessibilityChecked: 多选状态 (API 13+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilitySelected: 单选状态 (API 13+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('accessibilityLevel: 无障碍重要性 (API 11+)')
          .fontSize(12)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)

      // 多选示例
      Column({ space: 8 }) {
        Text('多选状态 (accessibilityChecked)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Column({ space: 8 }) {
          Row({ space: 12 }) {
            Checkbox({ name: 'item1', group: 'checkbox' })
              .select(this.checkedItems.has(1))
              .onChange(() => {
                this.toggleCheck(1);
              })
            Text('选项 1')
              .accessibilityChecked(this.checkedItems.has(1))
              .fontSize(14)
          }
          .width('100%')

          Row({ space: 12 }) {
            Checkbox({ name: 'item2', group: 'checkbox' })
              .select(this.checkedItems.has(2))
              .onChange(() => {
                this.toggleCheck(2);
              })
            Text('选项 2')
              .accessibilityChecked(this.checkedItems.has(2))
              .fontSize(14)
          }
          .width('100%')

          Row({ space: 12 }) {
            Checkbox({ name: 'item3', group: 'checkbox' })
              .select(this.checkedItems.has(3))
              .onChange(() => {
                this.toggleCheck(3);
              })
            Text('选项 3')
              .accessibilityChecked(this.checkedItems.has(3))
              .fontSize(14)
          }
          .width('100%')
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#F0F8FF')
        .borderRadius(8)
      }
      .width('100%')

      // 单选示例
      Column({ space: 8 }) {
        Text('单选状态 (accessibilitySelected)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Column({ space: 8 }) {
          Row({ space: 12 }) {
            Radio({ value: '1', group: 'radio' })
              .checked(this.selectedItem === 1)
              .onChange(() => {
                this.selectItem(1);
              })
            Text('选项 A')
              .accessibilitySelected(this.selectedItem === 1)
              .fontSize(14)
          }
          .width('100%')

          Row({ space: 12 }) {
            Radio({ value: '2', group: 'radio' })
              .checked(this.selectedItem === 2)
              .onChange(() => {
                this.selectItem(2);
              })
            Text('选项 B')
              .accessibilitySelected(this.selectedItem === 2)
              .fontSize(14)
          }
          .width('100%')

          Row({ space: 12 }) {
            Radio({ value: '3', group: 'radio' })
              .checked(this.selectedItem === 3)
              .onChange(() => {
                this.selectItem(3);
              })
            Text('选项 C')
              .accessibilitySelected(this.selectedItem === 3)
              .fontSize(14)
          }
          .width('100%')
        }
        .width('100%')
        .padding(12)
        .backgroundColor('#E8F5E9')
        .borderRadius(8)
      }
      .width('100%')

      // 重要性示例
      Column({ space: 8 }) {
        Text('无障碍重要性 (accessibilityLevel)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Select([
          { value: 'auto' },
          { value: 'yes' },
          { value: 'no' },
          { value: 'no-hide-descendants' }
        ])
          .selected(0)
          .value(this.visibleLevel)
          .onSelect((index: number) => {
            const values = ['auto', 'yes', 'no', 'no-hide-descendants'];
            this.visibleLevel = values[index];
            this.message = `重要性级别: ${this.visibleLevel}`;
          })

        Row({ space: 12 }) {
          Text('组件1')
            .accessibilityLevel(this.visibleLevel)
            .fontSize(14)
            .padding(8)
            .backgroundColor('#FFE0B2')
            .borderRadius(4)
          Text('组件2')
            .accessibilityLevel('yes')
            .fontSize(14)
            .padding(8)
            .backgroundColor('#C8E6C9')
            .borderRadius(4)
        }
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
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
      .backgroundColor('#E1F5FE')
      .borderRadius(8)
    }
    .width('100%')
    .padding(16)
    .backgroundColor('#FFFFFF')
  }
}