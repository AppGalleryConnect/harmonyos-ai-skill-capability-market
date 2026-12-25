/**
 * 无障碍状态查询场景
 * 演示 isOpenAccessibilitySync 和 isOpenTouchGuideSync 的使用
 * 元服务支持情况：isOpenAccessibilitySync(API 11+), isOpenTouchGuideSync(API 11+)
 * 注意：isScreenReaderOpenSync、getTouchModeSync 和 on/off 监听在元服务中不支持
 */
import { accessibility } from '@kit.AccessibilityKit';
import { BusinessError } from '@kit.BasicServicesKit';


@Entry
@ComponentV2
struct AccessibilityStateQuery {
  @Local isOpen: boolean = false;
  @Local isTouchGuideOpen: boolean = false;
  @Local eventLog: string[] = [];

  addLog(message: string): void {
    const timestamp = new Date().toLocaleTimeString();
    this.eventLog = [`${timestamp}: ${message}`, ...this.eventLog].slice(0, 10);
  }

  // 查询所有状态
  queryAllStatus(): void {
    try {
      this.isOpen = accessibility.isOpenAccessibilitySync();
      this.isTouchGuideOpen = accessibility.isOpenTouchGuideSync();

      this.addLog(`辅助应用: ${this.isOpen ? '开启' : '关闭'}`);
      this.addLog(`触摸浏览: ${this.isTouchGuideOpen ? '开启' : '关闭'}`);
    } catch (error) {
      let err = error as BusinessError;
      this.addLog(`查询失败: ${err.message}`);
    }
  }

  build() {
    Column({ space: 16 }) {
      // 标题区域
      Text('无障碍状态查询')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)

      // API 说明区域
      Column() {
        Text('API 说明')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
        Text('isOpenAccessibilitySync: 查询是否有辅助应用开启 (API 11+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('isOpenTouchGuideSync: 查询触摸浏览是否开启 (API 11+)')
          .fontSize(12)
          .margin({ bottom: 4 })
        Text('注意：isScreenReaderOpenSync 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
          .margin({ bottom: 4 })
        Text('注意：getTouchModeSync 在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
          .margin({ bottom: 4 })
        Text('注意：on/off 状态监听在元服务中不支持')
          .fontSize(12)
          .fontColor('#F44336')
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)

      // 状态显示区
      Column({ space: 8 }) {
        Text('当前状态')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Row({ space: 12 }) {
          Text('辅助应用:')
            .fontSize(14)
          Text(this.isOpen ? '开启' : '关闭')
            .fontSize(14)
            .fontColor(this.isOpen ? '#4CAF50' : '#F44336')
            .fontWeight(FontWeight.Bold)
        }

        Row({ space: 12 }) {
          Text('触摸浏览:')
            .fontSize(14)
          Text(this.isTouchGuideOpen ? '开启' : '关闭')
            .fontSize(14)
            .fontColor(this.isTouchGuideOpen ? '#4CAF50' : '#F44336')
            .fontWeight(FontWeight.Bold)
        }
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#E8F5E9')
      .borderRadius(8)

      // 操作按钮区
      Column({ space: 8 }) {
        Text('操作按钮')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Button('查询所有状态')
          .onClick(() => {
            this.queryAllStatus();
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF3E0')
      .borderRadius(8)

      // 事件日志区
      Column({ space: 8 }) {
        Text('事件日志')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)

        Column({ space: 4 }) {
          ForEach(this.eventLog, (log: string, index: number) => {
            Text(log)
              .fontSize(11)
              .fontColor('#666666')
              .width('100%')
          })
        }
        .width('100%')
        .padding(8)
        .backgroundColor('#F5F5F5')
        .borderRadius(4)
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