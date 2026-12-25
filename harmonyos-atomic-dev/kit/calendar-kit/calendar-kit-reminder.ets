/**
 * calendar-kit-reminder — Calendar Kit 日程提醒设置
 * 展示日程提醒时间的配置
 * 元服务兼容性：从 API 11 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitReminder {
  @Local resultLog: string = '选择提醒时间创建日程...'
  @Local calendar: calendarManager.Calendar | null = null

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

  async createNoReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '无提醒日程',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime
        // 不设置 reminderTime，默认无提醒
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `无提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createAtTimeReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '准时提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [0] // 0 = 准时提醒
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `准时提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async create5MinReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '提前5分钟提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [5] // 提前5分钟
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `提前5分钟提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async create15MinReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '提前15分钟提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [15]
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `提前15分钟提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async create1HourReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 2 * 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '提前1小时提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [60]
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `提前1小时提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async create1DayReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 2 * 24 * 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '提前1天提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [1440] // 24 * 60 = 1440分钟
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `提前1天提醒日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createMultiReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 24 * 60 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '多次提醒日程',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [1440, 60, 15] // 提前1天、1小时、15分钟
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `多次提醒日程创建成功！ID: ${id}\n提醒时间: 提前1天、1小时、15分钟`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createAllDayReminder(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 全天日程
      const startTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0).getTime();
      const endTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 0, 0, 0).getTime();

      const event: calendarManager.Event = {
        title: '全天日程提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        reminderTime: [0] // 全天日程提醒相对于上午9:00
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `全天日程提醒创建成功！ID: ${id}\n全天日程提醒相对于上午9:00计算`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 日程提醒设置')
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

        // 提醒时间按钮
        Column({ space: 8 }) {
          Text('选择提醒时间')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Row({ space: 8 }) {
            Button('无提醒')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#9E9E9E')
              .onClick(() => this.createNoReminder())

            Button('准时')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#007DFF')
              .onClick(() => this.createAtTimeReminder())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('提前5分钟')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#4CAF50')
              .onClick(() => this.create5MinReminder())

            Button('提前15分钟')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#8BC34A')
              .onClick(() => this.create15MinReminder())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('提前1小时')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#FF9800')
              .onClick(() => this.create1HourReminder())

            Button('提前1天')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#FF5722')
              .onClick(() => this.create1DayReminder())
          }
          .width('100%')

          Button('多次提醒 (1天+1小时+15分钟)')
            .width('100%')
            .backgroundColor('#9C27B0')
            .onClick(() => this.createMultiReminder())

          Button('全天日程提醒')
            .width('100%')
            .backgroundColor('#00BCD4')
            .onClick(() => this.createAllDayReminder())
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

          Text('reminderTime: number[] — 提醒时间数组(分钟)')
            .fontSize(11)
          .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  0 = 准时提醒')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  正数 = 提前N分钟')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  负数 = 延期N分钟')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('全天日程: 相对于上午9:00计算')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .margin({ top: 4 })

          Text('元服务API: API 11+ | 重要日程不支持自定义提醒')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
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
