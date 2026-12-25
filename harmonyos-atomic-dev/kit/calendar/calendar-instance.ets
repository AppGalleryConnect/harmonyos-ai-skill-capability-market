/**
 * calendar-kit-instance — Calendar Kit 日程实例查询
 * 展示查询重复日程的实例
 * 元服务兼容性：从 API 18 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitInstance {
  @Local resultLog: string = '创建重复日程后查询实例...'
  @Local calendar: calendarManager.Calendar | null = null
  @Local recurrenceEventId: number = 0

  async aboutToAppear(): Promise<void> {
    try {
      const context = getContext(this) as common.UIAbilityContext;
      const mgr = calendarManager.getCalendarManager(context);
      this.calendar = await mgr.getCalendar();
      this.resultLog = '日历初始化成功';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `初始化失败: ${err.message}`;
    }
  }

  async createDailyEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '每日打卡',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.DAILY,
          count: 10 // 重复10次
        }
      };

      this.recurrenceEventId = await this.calendar.addEvent(event);
      this.resultLog = `每日重复日程创建成功！ID: ${this.recurrenceEventId}\n重复10次`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async queryInstancesAll(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    if (this.recurrenceEventId <= 0) {
      this.resultLog = '请先创建重复日程';
      return;
    }

    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const end = start + 30 * 24 * 60 * 60 * 1000; // 查询30天

      const instances = await this.calendar.queryEventInstances(
        start,
        end,
        [this.recurrenceEventId],
        ['id', 'title', 'startTime', 'instanceStartTime', 'instanceEndTime']
      );

      this.resultLog = `查询到 ${instances.length} 个日程实例:\n${
      instances.map(e =>
      `${new Date(e.instanceStartTime!).toLocaleDateString()} - ${e.title}`
      ).join('\n')
      }`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `查询失败: ${err.code} - ${err.message}`;
    }
  }

  async queryInstancesInTimeRange(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    if (this.recurrenceEventId <= 0) {
      this.resultLog = '请先创建重复日程';
      return;
    }

    try {
      const now = new Date();
      // 只查询未来7天
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const end = start + 7 * 24 * 60 * 60 * 1000;

      const instances = await this.calendar.queryEventInstances(
        start,
        end,
        [this.recurrenceEventId],
        ['id', 'title', 'instanceStartTime', 'instanceEndTime']
      );

      this.resultLog = `未来7天查询到 ${instances.length} 个实例:\n${
      instances.map(e =>
      `${new Date(e.instanceStartTime!).toLocaleDateString()} ${e.title}`
      ).join('\n')
      }`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `查询失败: ${err.code} - ${err.message}`;
    }
  }

  async queryInstancesAllEvents(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const end = start + 7 * 24 * 60 * 60 * 1000;

      // 不传ids参数，查询所有日程的实例
      const instances = await this.calendar.queryEventInstances(
        start,
        end,
        undefined,
        ['id', 'title', 'instanceStartTime']
      );

      this.resultLog = `未来7天所有日程实例:\n找到 ${instances.length} 个\n${
      instances.slice(0, 10).map(e =>
      `${new Date(e.instanceStartTime!).toLocaleDateString()} - ${e.title}`
      ).join('\n')
      }${instances.length > 10 ? '\n...' : ''}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `查询失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 日程实例查询')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor('#333333')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .padding(12)
        .margin({ bottom: 10 })

        // API 版本提示
        Column() {
          Text('⚠️ 此功能需要 API 18+')
            .fontSize(14)
            .fontColor('#FF9800')
            .fontWeight(FontWeight.Medium)
        }
        .width('90%')
        .backgroundColor('#FFF3E0')
        .borderRadius(8)
        .padding(12)
        .margin({ bottom: 10 })

        // 操作按钮区
        Column({ space: 8 }) {
          Text('操作步骤')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Button('1. 创建每日重复日程 (10次)')
            .width('100%')
            .backgroundColor('#007DFF')
            .onClick(() => this.createDailyEvent())

          Button('2. 查询30天内所有实例')
            .width('100%')
            .backgroundColor('#34A853')
            .onClick(() => this.queryInstancesAll())
            .enabled(this.recurrenceEventId > 0)

          Button('3. 查询未来7天实例')
            .width('100%')
            .backgroundColor('#FBBC05')
            .onClick(() => this.queryInstancesInTimeRange())
            .enabled(this.recurrenceEventId > 0)

          Button('4. 查询所有日程实例')
            .width('100%')
            .backgroundColor('#9C27B0')
            .onClick(() => this.queryInstancesAllEvents())
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .margin({ bottom: 10 })

        // API 说明区
        Column({ space: 4 }) {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })

          Text('calendar.queryEventInstances(')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  start: number,  // 开始时间戳')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  end: number,    // 结束时间戳')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  ids?: number[], // 日程ID数组')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  keys?: string[] // 查询字段')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('): Promise<Event[]>')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('返回值包含 instanceStartTime/instanceEndTime')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('元服务API: API 18+ | 需要 READ_CALENDAR 权限')
            .fontSize(11)
            .fontColor('#999999')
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
