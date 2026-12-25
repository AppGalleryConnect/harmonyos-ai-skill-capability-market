/**
 * map-kit-integration — Map Kit 集成说明
 * 展示 Map Kit 在元服务中的集成要求和限制
 */

@Entry
@ComponentV2
struct MapKitIntegration {
  @Local resultText: string = 'Map Kit 集成说明';

  build() {
    Scroll() {
      Column({ space: 16 }) {
        // 标题
        Text('Map Kit 集成说明')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 16 })

        // 集成要求卡片
        Column({ space: 12 }) {
          Text('集成要求')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
          Column({ space: 8 }) {
            Row() {
              Text('1. ')
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
              Text('开通服务')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .layoutWeight(1)
            }
            .width('100%')
            Text('在 HarmonyOS 开发者中心开通 Map Kit 服务')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')

            Row() {
              Text('2. ')
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
              Text('配置认证')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .layoutWeight(1)
            }
            .width('100%')
            Text('配置 API Key 和签名证书指纹')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')

            Row() {
              Text('3. ')
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
              Text('安装依赖')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .layoutWeight(1)
            }
            .width('100%')
            Text('ohpm install @hms.core.map')
              .fontSize(12)
              .fontColor('#007DFF')
              .fontFamily('monospace')
              .width('100%')

            Row() {
              Text('4. ')
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
              Text('配置组件')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .layoutWeight(1)
            }
            .width('100%')
            Text('在 module.json5 中添加 map 组件配置')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')

            Row() {
              Text('5. ')
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor('#007DFF')
              Text('申请权限')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .layoutWeight(1)
            }
            .width('100%')
            Text('申请 ohos.permission.INTERNET 网络权限')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
          }
          .width('100%')
        }
        .width('95%')
        .padding(16)
        .backgroundColor('#E3F2FD')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // API 支持情况
        Column({ space: 12 }) {
          Text('API 支持情况（元服务）')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)

          // 支持的 API
          Column({ space: 8 }) {
            Row() {
              Text('支持的功能')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor('#00B578')
              Text('✓')
                .fontSize(16)
                .fontColor('#00B578')
            }
            .width('100%')
            Text('• MapComponent 基础组件')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 地图类型切换（STANDARD/SATELLITE/TERRAIN）')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 相机动画控制')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 手势交互（缩放、旋转、拖拽、倾斜）')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
          }
          .width('100%')
          .padding(12)
          .backgroundColor('#E8F5E9')
          .borderRadius(8)
          .alignItems(HorizontalAlign.Start)

          // 限制说明
          Column({ space: 8 }) {
            Row() {
              Text('限制说明')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor('#E84026')
              Text('⚠')
                .fontSize(16)
                .fontColor('#E84026')
            }
            .width('100%')
            Text('• 覆盖物功能（Marker/Polyline/Circle/Polygon）支持有限')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 事件监听器支持的事件类型有限')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 需要完整的 Map Kit 服务集成才能正常运行')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
            Text('• 模拟器上部分功能可能不可用')
              .fontSize(12)
              .fontColor('#666666')
              .width('100%')
          }
          .width('100%')
          .padding(12)
          .backgroundColor('#FFEBEE')
          .borderRadius(8)
          .alignItems(HorizontalAlign.Start)
        }
        .width('95%')
        .alignItems(HorizontalAlign.Start)

        // 代码示例
        Column({ space: 12 }) {
          Text('代码示例')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)

          Column({ space: 6 }) {
            Text('import { MapComponent, map, mapCommon } from "@kit.MapKit";')
              .fontSize(12)
              .fontColor('#333333')
              .fontFamily('monospace')
              .width('100%')
            Text('')
              .fontSize(12)
              .fontFamily('monospace')
            Text('const mapOptions: mapCommon.MapOptions = {')
              .fontSize(12)
              .fontColor('#333333')
              .fontFamily('monospace')
              .width('100%')
            Text('  position: { target: { latitude: 39.9, longitude: 116.4 }, zoom: 10 }')
              .fontSize(12)
              .fontColor('#333333')
              .fontFamily('monospace')
              .width('100%')
            Text('};')
              .fontSize(12)
              .fontColor('#333333')
              .fontFamily('monospace')
              .width('100%')
            Text('')
              .fontSize(12)
              .fontFamily('monospace')
            Text('MapComponent({ mapOptions: mapOptions, mapCallback: callback })')
              .fontSize(12)
              .fontColor('#333333')
              .fontFamily('monospace')
              .width('100%')
          }
          .width('100%')
          .padding(12)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .alignItems(HorizontalAlign.Start)
        }
        .width('95%')
        .alignItems(HorizontalAlign.Start)

        // 降级方案
        Column({ space: 12 }) {
          Text('降级方案')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)

          Column({ space: 8 }) {
            Row() {
              Text('位置选择')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Text('→')
                .fontSize(14)
              Text('ScenarioFusionKit.chooseLocation')
                .fontSize(12)
                .fontColor('#007DFF')
            }
            .width('100%')
            Row() {
              Text('地址选择')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Text('→')
                .fontSize(14)
              Text('ScenarioFusionKit.chooseAddress')
                .fontSize(12)
                .fontColor('#007DFF')
            }
            .width('100%')
            Row() {
              Text('导航功能')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Text('→')
                .fontSize(14)
              Text('ScenarioFusionKit.launchApp 拉起地图')
                .fontSize(12)
                .fontColor('#007DFF')
            }
            .width('100%')
          }
          .width('100%')
        }
        .width('95%')
        .padding(12)
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // 参考链接
        Column({ space: 12 }) {
          Text('参考链接')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)

          Column({ space: 6 }) {
            Text('https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/map-introduction')
              .fontSize(12)
              .fontColor('#007DFF')
              .width('100%')
          }
          .width('100%')
        }
        .width('95%')
        .padding(12)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)
        .margin({ bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}