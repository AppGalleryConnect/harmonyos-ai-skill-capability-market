/** 无需求输入时使用的离线计数示例。 */
@Entry
@ComponentV2
struct Index {
  /** 当前页面的计数值。 */
  @Local count: number = 0;

  build() {
    Column({ space: 16 }) {
      Text($r('app.string.EntryAbility_label'))
      Text(`${this.count}`)
      Button($r('app.string.counter_increment'))
        .onClick(() => {
          this.count += 1;
        })
      Button($r('app.string.counter_reset'))
        .enabled(this.count > 0)
        .onClick(() => {
          this.count = 0;
        })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }
}
