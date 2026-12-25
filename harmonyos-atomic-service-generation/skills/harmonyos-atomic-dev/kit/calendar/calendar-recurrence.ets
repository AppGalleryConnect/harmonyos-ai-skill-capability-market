/**
 * calendar-kit-recurrence — Calendar Kit 重复日程规则
 * 展示每日、每周、每月、每年重复日程的创建
 * 元服务兼容性：从 API 11 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitRecurrence {
  @Local resultLog: string = '选择重复规则创建日程...'
  @Local eventTitle: string = '每日例会'
  @Local calendar: calendarManager.Calendar | null = null
  @Local selectedRecurrence: calendarManager.RecurrenceFrequency = calendarManager.RecurrenceFrequency.DAILY

  async aboutToAppear(): Promise<void> {
    try {
      const context = getContext(this) as common.UIAbilityContext;
      const mgr = calendarManager.getCalendarManager(context);
      this.calendar = await mgr.getCalendar();
      this.resultLog = '日历初始化成功，选择重复规则创建日程';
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
        title: '每日例会',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.DAILY
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `每日重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createWeeklyEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '周例会',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.WEEKLY
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `每周重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createMonthlyEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '月度总结',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.MONTHLY
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `每月重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createYearlyEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '年度纪念日',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.YEARLY
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `每年重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createDailyWithExpire(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;
      // 30天后过期
      const expireTime = now.getTime() + 30 * 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '每日打卡(30天)',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.DAILY,
          expire: expireTime
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `每日重复(30天过期)日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createWeeklySpecificDays(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '工作日例会',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.WEEKLY,
          daysOfWeek: [1, 2, 3, 4, 5] // 周一到周五
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `工作日重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 重复日程规则')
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

        // 基础重复规则
        Column({ space: 8 }) {
          Text('基础重复规则')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Row({ space: 8 }) {
            Button('每日重复')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#007DFF')
              .onClick(() => this.createDailyEvent())

            Button('每周重复')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#34A853')
              .onClick(() => this.createWeeklyEvent())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('每月重复')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#FBBC05')
              .onClick(() => this.createMonthlyEvent())

            Button('每年重复')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#9C27B0')
              .onClick(() => this.createYearlyEvent())
          }
          .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .margin({ bottom: 10 })

        // 高级重复规则
        Column({ space: 8 }) {
          Text('高级重复规则 (API 12+)')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Button('每日重复 + 30天过期')
            .width('100%')
            .backgroundColor('#FF9800')
            .onClick(() => this.createDailyWithExpire())

          Button('工作日重复 (周一至周五)')
            .width('100%')
            .backgroundColor('#00BCD4')
            .onClick(() => this.createWeeklySpecificDays())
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

          Text('recurrenceRule: RecurrenceRule {')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  recurrenceFrequency: RecurrenceFrequency')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  // DAILY | WEEKLY | MONTHLY | YEARLY')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  expire?: number — 截止时间戳')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  daysOfWeek?: number[] — [1-7] 周一到周日')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('}')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('元服务API: API 11+ | daysOfWeek需要API 12+')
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
