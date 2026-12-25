/**
 * calendar-kit-lunar — Calendar Kit 农历日程
 * 展示农历日期日程的创建
 * 元服务兼容性：从 API 12 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitLunar {
  @Local resultLog: string = '点击按钮创建农历日程...'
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

  async createLunarNewYear(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 设置为明年正月初一 (示例时间)
      const startTime = new Date(now.getFullYear() + 1, 0, 29).getTime();
      const endTime = startTime + 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '春节',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        isLunar: true,
        reminderTime: [1440] // 提前1天
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `春节(农历)日程创建成功！ID: ${id}\n注意: 需要在日历应用中查看农历显示`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createLunarBirthday(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 农历生日 (示例: 六月初八)
      const startTime = new Date(now.getFullYear(), 5, 15).getTime();
      const endTime = startTime + 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '农历生日',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        isLunar: true,
        description: '每年农历六月初八'
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `农历生日日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createLunarMidAutumn(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 中秋节 (农历八月十五)
      const startTime = new Date(now.getFullYear(), 8, 21).getTime();
      const endTime = startTime + 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '中秋节',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        isLunar: true,
        description: '农历八月十五，月圆人团圆',
        reminderTime: [1440]
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `中秋节(农历)日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createLunarDragonBoat(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 端午节 (农历五月初五)
      const startTime = new Date(now.getFullYear(), 5, 10).getTime();
      const endTime = startTime + 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '端午节',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        isLunar: true,
        description: '农历五月初五，吃粽子赛龙舟'
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `端午节(农历)日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createSolarTerm(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 示例: 立春 (通常在2月4日左右)
      const startTime = new Date(now.getFullYear(), 1, 4).getTime();
      const endTime = startTime + 24 * 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '立春',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        isAllDay: true,
        isLunar: true,
        description: '二十四节气之一，春季开始'
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `立春(农历节气)日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createLunarRecurring(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      // 每月初一 (农历)
      const startTime = now.getTime();
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '农历初一',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        isLunar: true,
        recurrenceRule: {
          recurrenceFrequency: calendarManager.RecurrenceFrequency.MONTHLY
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `农历每月初一重复日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 农历日程')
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
          Text('⚠️ 此功能需要 API 12+')
            .fontSize(14)
            .fontColor('#FF9800')
            .fontWeight(FontWeight.Medium)
        }
        .width('90%')
        .backgroundColor('#FFF3E0')
        .borderRadius(8)
        .padding(12)
        .margin({ bottom: 10 })

        // 传统节日
        Column({ space: 8 }) {
          Text('传统节日')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Row({ space: 8 }) {
            Button('春节')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#EA4335')
              .onClick(() => this.createLunarNewYear())

            Button('中秋节')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#FBBC05')
              .onClick(() => this.createLunarMidAutumn())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('端午节')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#34A853')
              .onClick(() => this.createLunarDragonBoat())

            Button('农历生日')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#9C27B0')
              .onClick(() => this.createLunarBirthday())
          }
          .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .margin({ bottom: 10 })

        // 节气和其他
        Column({ space: 8 }) {
          Text('节气及其他')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Button('二十四节气 (立春示例)')
            .width('100%')
            .backgroundColor('#00BCD4')
            .onClick(() => this.createSolarTerm())

          Button('农历每月初一重复')
            .width('100%')
            .backgroundColor('#FF9800')
            .onClick(() => this.createLunarRecurring())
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

          Text('isLunar: boolean — 是否为农历日程')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('设置 isLunar: true 后，日历会以农历显示')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('可配合 recurrenceRule 创建农历重复日程')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('注意: 具体农历日期需应用自行计算转换')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .margin({ top: 4 })

          Text('元服务API: API 12+')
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
