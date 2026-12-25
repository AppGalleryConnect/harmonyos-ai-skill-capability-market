/**
 * calendar-kit-service — Calendar Kit 日程服务跳转
 * 展示一键服务功能（会议、追剧、还款等）
 * 元服务兼容性：从 API 11 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitService {
  @Local resultLog: string = '选择服务类型创建日程...'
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

  async createMeetingEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000; // 1小时后
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '产品评审会议',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        location: {
          location: '会议室A',
          longitude: 116.4074,
          latitude: 39.9042
        },
        attendee: [
          { name: '张三', email: 'zhangsan@example.com' },
          { name: '李四', email: 'lisi@example.com' }
        ],
        service: {
          type: calendarManager.ServiceType.MEETING,
          uri: 'https://meeting.example.com/join/123456',
          description: '点击一键入会'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `会议日程创建成功！ID: ${id}\n点击日历中的日程可一键入会`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createWatchingEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 2 * 60 * 60 * 1000;
      const endTime = startTime + 90 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '追剧提醒',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        description: '新剧更新',
        service: {
          type: calendarManager.ServiceType.WATCHING,
          uri: 'https://video.example.com/play/789',
          description: '点击立即观看'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `追剧日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createRepaymentEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = new Date(now.getFullYear(), now.getMonth() + 1, 10).getTime(); // 下月10号
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '信用卡还款',
        type: calendarManager.EventType.IMPORTANT,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [1440], // 提前1天提醒
        service: {
          type: calendarManager.ServiceType.REPAYMENT,
          uri: 'https://bank.example.com/repay',
          description: '点击立即还款'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `还款日程创建成功！ID: ${id}\n已设置提前1天提醒`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createShoppingEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 30 * 60 * 1000;
      const endTime = startTime + 60 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '限时抢购',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [5],
        service: {
          type: calendarManager.ServiceType.SHOPPING,
          uri: 'https://shop.example.com/item/456',
          description: '点击立即购买'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `购物日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createLiveEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 60 * 60 * 1000;
      const endTime = startTime + 120 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '新品直播',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [10],
        service: {
          type: calendarManager.ServiceType.LIVE,
          uri: 'https://live.example.com/room/abc',
          description: '点击进入直播间'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `直播日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  async createClassEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const now = new Date();
      const startTime = now.getTime() + 24 * 60 * 60 * 1000; // 明天
      const endTime = startTime + 90 * 60 * 1000;

      const event: calendarManager.Event = {
        title: '在线课程',
        type: calendarManager.EventType.NORMAL,
        startTime: startTime,
        endTime: endTime,
        reminderTime: [15],
        service: {
          type: calendarManager.ServiceType.CLASS,
          uri: 'https://course.example.com/lesson/101',
          description: '点击开始上课'
        }
      };

      const id = await this.calendar.addEvent(event);
      this.resultLog = `课程日程创建成功！ID: ${id}`;
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `创建失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 一键服务')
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

        // 服务类型按钮
        Column({ space: 8 }) {
          Text('选择服务类型')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Row({ space: 8 }) {
            Button('一键入会')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#007DFF')
              .onClick(() => this.createMeetingEvent())

            Button('一键追剧')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#E91E63')
              .onClick(() => this.createWatchingEvent())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('一键还款')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#4CAF50')
              .onClick(() => this.createRepaymentEvent())

            Button('一键购物')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#FF9800')
              .onClick(() => this.createShoppingEvent())
          }
          .width('100%')

          Row({ space: 8 }) {
            Button('一键直播')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#9C27B0')
              .onClick(() => this.createLiveEvent())

            Button('一键上课')
              .type(ButtonType.Normal)
              .layoutWeight(1)
              .backgroundColor('#00BCD4')
              .onClick(() => this.createClassEvent())
          }
          .width('100%')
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

          Text('service: EventService {')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  type: ServiceType — 服务类型')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  uri: string — 跳转链接 (DeepLink)')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('  description?: string — 服务描述')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('}')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('ServiceType: MEETING | WATCHING | REPAYMENT |')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('            LIVE | SHOPPING | CLASS | ...')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('元服务API: API 11+ | 重要日程不支持一键服务')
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
