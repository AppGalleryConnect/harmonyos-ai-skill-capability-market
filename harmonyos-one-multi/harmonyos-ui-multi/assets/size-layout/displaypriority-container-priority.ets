/**
 * displayPriority 主案例：固定尺寸子项随容器变窄按优先级隐藏
 *
 * goodcase：完整渲染 children，由布局引擎按实际空间和优先级决定显隐。
 * badcase：不设置 displayPriority，固定宽度子项在窄容器中直接溢出或被裁切。
 *
 * 规则：
 * - 数值的整数部分决定优先级，数值越大越优先保留。
 * - 同一整数区间的子项同时显示或隐藏。
 * - 容器必须有明确的主轴尺寸，不能再用 visibleCount、slice 或 filter 手算显隐。
 */

class PriorityContainer {
  label: string = ''
  size: string = ''
}

class PriorityChild {
  text: string = ''
  priority: number = 0
}

@Entry
@Component
struct DisplayPriorityGoodCase {
  private containers: PriorityContainer[] = [
    { label: 'Big container', size: '90%' },
    { label: 'Middle container', size: '50%' },
    { label: 'Small container', size: '30%' }
  ]
  private children: PriorityChild[] = [
    { text: '1\n(priority:2)', priority: 2 },
    { text: '2\n(priority:1)', priority: 1 },
    { text: '3\n(priority:3)', priority: 3 },
    { text: '4\n(priority:1)', priority: 1 },
    { text: '5\n(priority:2)', priority: 2 }
  ]
  @State currentIndex: number = 0

  build() {
    Column({ space: 10 }) {
      Button(this.containers[this.currentIndex].label)
        .onClick(() => {
          this.currentIndex = (this.currentIndex + 1) % this.containers.length
        })

      Flex({ justifyContent: FlexAlign.SpaceBetween }) {
        ForEach(this.children, (item: PriorityChild) => {
          Text(item.text)
            .width(120)
            .height(60)
            .fontSize(24)
            .textAlign(TextAlign.Center)
            .backgroundColor(0xbbb2cb)
            .displayPriority(item.priority)
        }, (item: PriorityChild) => item.text)
      }
      .width(this.containers[this.currentIndex].size)
      .backgroundColor(0xd2cab3)
    }
    .width('100%')
    .padding({ top: 40 })
  }
}

// badcase：固定宽度子项没有 displayPriority，窄容器只能发生溢出或裁切。
@Component
struct DisplayPriorityBadCase {
  private children: string[] = ['1', '2', '3', '4', '5']

  build() {
    Column() {
      Flex({ justifyContent: FlexAlign.SpaceBetween }) {
        ForEach(this.children, (item: string) => {
          Text(item)
            .width(120)
            .height(60)
            .fontSize(24)
            .textAlign(TextAlign.Center)
            .backgroundColor(0xffd9d9d9)
            // 问题：缺少 displayPriority，空间不足时不会按优先级隐藏。
        }, (item: string) => item)
      }
      .width('30%')
      .backgroundColor(0xfff2f2f2)
    }
    .width('100%')
  }
}
