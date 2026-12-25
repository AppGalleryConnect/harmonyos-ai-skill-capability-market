/**
 * line-style — Line 样式演示
 * 展示 strokeDashArray 各种虚线模式、strokeOpacity、antiAlias
 * 元服务兼容性：从 API 11+ 全部可用
 */
@ComponentV2
export struct LineStyle {
  @Local resultLog: string = '展示不同 Line 样式'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Line 样式展示')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // ---- 虚线模式对比 ----
        Text('虚线模式 (strokeDashArray)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Row() {
            Text('实线 []').fontSize(12).width(80)
            Line().width(200).height(20)
              .startPoint([0, 10]).endPoint([200, 10])
              .stroke(Color.Black).strokeWidth(3)
          }.width('100%')
          Row() {
            Text('[10, 5]').fontSize(12).width(80)
            Line().width(200).height(20)
              .startPoint([0, 10]).endPoint([200, 10])
              .stroke(Color.Black).strokeWidth(3)
              .strokeDashArray([10, 5])
          }.width('100%')
          Row() {
            Text('[20, 5, 5, 5]').fontSize(12).width(80)
            Line().width(200).height(20)
              .startPoint([0, 10]).endPoint([200, 10])
              .stroke(Color.Black).strokeWidth(3)
              .strokeDashArray([20, 5, 5, 5])
          }.width('100%')
          Row() {
            Text('[50, 10, 20]').fontSize(12).width(80)
            Line().width(200).height(20)
              .startPoint([0, 10]).endPoint([200, 10])
              .stroke(Color.Black).strokeWidth(3)
              .strokeDashArray([50, 10, 20])
          }.width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)

        // ---- 透明度 ----
        Text('透明度 (strokeOpacity)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 6 }) {
          Row() {
            Text('1.0').fontSize(12).width(40)
            Line().width(250).height(16)
              .startPoint([0, 8]).endPoint([250, 8])
              .stroke(Color.Blue).strokeWidth(6).strokeOpacity(1.0)
          }.width('100%')
          Row() {
            Text('0.75').fontSize(12).width(40)
            Line().width(250).height(16)
              .startPoint([0, 8]).endPoint([250, 8])
              .stroke(Color.Blue).strokeWidth(6).strokeOpacity(0.75)
          }.width('100%')
          Row() {
            Text('0.5').fontSize(12).width(40)
            Line().width(250).height(16)
              .startPoint([0, 8]).endPoint([250, 8])
              .stroke(Color.Blue).strokeWidth(6).strokeOpacity(0.5)
          }.width('100%')
          Row() {
            Text('0.25').fontSize(12).width(40)
            Line().width(250).height(16)
              .startPoint([0, 8]).endPoint([250, 8])
              .stroke(Color.Blue).strokeWidth(6).strokeOpacity(0.25)
          }.width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)

        // ---- 线宽对比 ----
        Text('线宽对比 (strokeWidth)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Column({ space: 6 }) {
          Row() {
            Text('1vp').fontSize(12).width(40)
            Line().width(250).height(16)
              .startPoint([0, 8]).endPoint([250, 8])
              .stroke(Color.Black).strokeWidth(1)
          }.width('100%')
          Row() {
            Text('3vp').fontSize(12).width(40)
            Line().width(250).height(20)
              .startPoint([0, 10]).endPoint([250, 10])
              .stroke(Color.Black).strokeWidth(3)
          }.width('100%')
          Row() {
            Text('5vp').fontSize(12).width(40)
            Line().width(250).height(24)
              .startPoint([0, 12]).endPoint([250, 12])
              .stroke(Color.Black).strokeWidth(5)
          }.width('100%')
          Row() {
            Text('10vp').fontSize(12).width(40)
            Line().width(250).height(30)
              .startPoint([0, 15]).endPoint([250, 15])
              .stroke(Color.Black).strokeWidth(10)
          }.width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(8)

        // ---- 多角度直线 ----
        Text('不同角度直线')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 8 }) {
          Line().width(80).height(80)
            .startPoint([0, 0]).endPoint([80, 80])
            .stroke('#E84026').strokeWidth(3)
            .backgroundColor('#FFFFFF').borderRadius(4)
          Line().width(80).height(80)
            .startPoint([0, 40]).endPoint([80, 40])
            .stroke('#F7CE00').strokeWidth(3)
            .backgroundColor('#FFFFFF').borderRadius(4)
          Line().width(80).height(80)
            .startPoint([40, 0]).endPoint([40, 80])
            .stroke('#64BB5C').strokeWidth(3)
            .backgroundColor('#FFFFFF').borderRadius(4)
          Line().width(80).height(80)
            .startPoint([80, 0]).endPoint([0, 80])
            .stroke('#007DFF').strokeWidth(3)
            .backgroundColor('#FFFFFF').borderRadius(4)
        }
        .width('90%')
        .justifyContent(FlexAlign.Center)

        // 无效属性说明
        Column() {
          Text('对 Line 无效的属性')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('fill / fillOpacity — Line 无闭合区域，填充无效')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('strokeLineJoin / strokeMiterLimit — Line 无拐角，设置无效')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}
