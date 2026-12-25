/**
 * lazyvgridlayout-basic — LazyVGridLayout 基础用法
 * 展示在 WaterFlow 中使用 LazyVGridLayout 实现懒加载网格布局
 * 元服务兼容性：从 API 19+ 可用
 */
import { LengthMetrics } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'

// 简易数据源
class BasicDataSource<T> implements IDataSource {
  private listeners: DataChangeListener[] = []
  protected dataArray: T[] = []
  totalCount(): number { return this.dataArray.length }
  getData(index: number): T { return this.dataArray[index] }
  registerDataChangeListener(listener: DataChangeListener): void {
    if (this.listeners.indexOf(listener) < 0) { this.listeners.push(listener) }
  }
  unregisterDataChangeListener(listener: DataChangeListener): void {
    const pos = this.listeners.indexOf(listener)
    if (pos >= 0) { this.listeners.splice(pos, 1) }
  }
  notifyDataReload(): void { this.listeners.forEach(l => l.onDataReloaded()) }
  notifyDataAdd(index: number): void { this.listeners.forEach(l => l.onDataAdd(index)) }
  notifyDataDelete(index: number): void { this.listeners.forEach(l => l.onDataDelete(index)) }
}

class SimpleDataSource<T> extends BasicDataSource<T> {
  pushData(data: T): void {
    this.dataArray.push(data)
    this.notifyDataAdd(this.dataArray.length - 1)
  }
}

@ComponentV2
export struct LazyVGridLayoutBasic {
  @Local resultLog: string = '等待操作...'
  private singleColData: SimpleDataSource<number> = new SimpleDataSource<number>()
  private multiColData: SimpleDataSource<number> = new SimpleDataSource<number>()

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  aboutToAppear(): void {
    for (let i = 0; i < 5; i++) { this.singleColData.pushData(i) }
    for (let i = 0; i < 20; i++) { this.multiColData.pushData(i) }
    this.appendLog('数据加载完成')
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('LazyVGridLayout 懒加载网格')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
            .maxLines(8)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 1. 单列懒加载 ----
        Text('1. 单列懒加载 (columnsTemplate: 1fr)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        WaterFlow() {
          LazyVGridLayout() {
            LazyForEach(this.singleColData, (item: number) => {
              Text(`项目 ${item}`)
                .height(64)
                .width('100%')
                .borderRadius(5)
                .backgroundColor(Color.White)
                .textAlign(TextAlign.Center)
                .fontSize(16)
                .onClick(() => {
                  this.appendLog(`点击: 项目 ${item}`)
                })
            }, (item: number) => item.toString())
          }
          .columnsTemplate('1fr')
          .rowsGap(LengthMetrics.vp(10))
        }
        .width('90%')
        .height(250)
        .padding(10)
        .backgroundColor('#F0F0F0')
        .borderRadius(8)

        // ---- 2. 多列懒加载 ----
        Text('2. 双列懒加载 (columnsTemplate: 1fr 1fr)')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        WaterFlow() {
          LazyVGridLayout() {
            LazyForEach(this.multiColData, (item: number) => {
              Text(`${item}`)
                .height(item % 2 === 0 ? 80 : 120)
                .width('100%')
                .borderRadius(5)
                .backgroundColor(Color.White)
                .textAlign(TextAlign.Center)
                .fontSize(18)
                .onClick(() => {
                  this.appendLog(`点击: ${item}`)
                })
            }, (item: number) => item.toString())
          }
          .columnsTemplate('1fr 1fr')
          .rowsGap(LengthMetrics.vp(10))
          .columnsGap(LengthMetrics.vp(10))
        }
        .width('90%')
        .height(350)
        .padding(10)
        .backgroundColor('#F0F0F0')
        .borderRadius(8)

        // 注意事项
        Column() {
          Text('使用约束')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('1. 父组件仅限 WaterFlow 或 FlowItem')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('2. 仅单列模式支持懒加载')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('3. 布局方向需为 FlexDirection.Column')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
          Text('4. 高度默认自适应，不建议设置高度')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8 })

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('LazyVGridLayout (元服务 API 19+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  LazyVGridLayout() { LazyForEach(...) }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .columnsTemplate(string) — 列模板')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .columnsGap(LengthMetrics) / .rowsGap(LengthMetrics)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('columnsTemplate 示例:')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('  "1fr" — 单列 / "1fr 1fr" — 双列 / "1fr 1fr 2fr" — 不等分')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: 此组件为 API 19+ 高版本组件')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
            .margin({ top: 4 })
        }
        .width('90%')
        .backgroundColor('#FFF9E6')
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
