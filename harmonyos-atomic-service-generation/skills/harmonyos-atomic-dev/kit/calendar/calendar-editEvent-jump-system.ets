/**
 * calendar-kit-editEvent-jump-system — Calendar Kit 跳转系统日历创建页面
 * 展示 editEvent API 的使用方法
 * 元服务兼容性：从 API 12 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common, abilityAccessCtrl, Permissions, PermissionRequestResult } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitEditEventJumpSystem {
  @Local resultLog: string = '点击按钮执行操作...'
  @Local eventTitle: string = '产品评审会议'
  @Local eventStartTime: string = ''
  @Local eventEndTime: string = ''
  @Local eventType: calendarManager.EventType = calendarManager.EventType.NORMAL
  @Local isAllDay: boolean = false
  @Local hasLocation: boolean = false
  @Local eventLocation: string = '会议室A301'
  @Local hasService: boolean = false
  @Local serviceType: calendarManager.ServiceType = calendarManager.ServiceType.MEETING
  @Local serviceUri: string = 'https://meeting.example.com/join/123456'
  @Local calendarMgr: calendarManager.CalendarManager | null = null

  async aboutToAppear(): Promise<void> {
    // 设置默认时间
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    this.eventStartTime = this.formatTime(now);
    this.eventEndTime = this.formatTime(later);

    // 初始化 CalendarManager
    await this.initCalendarManager();
  }

  /**
   * 初始化 CalendarManager（editEvent 只需要 CalendarManager，不需要 Calendar）
   */
  async initCalendarManager(): Promise<void> {
    const context = getContext(this) as common.UIAbilityContext;
    const atManager = abilityAccessCtrl.createAtManager();
    const permissions: Permissions[] = ['ohos.permission.WRITE_CALENDAR'];

    try {
      // 检查权限状态
      const writeStatus = await atManager.checkAccessToken(
        context.applicationInfo.accessTokenId,
        'ohos.permission.WRITE_CALENDAR'
      );

      if (writeStatus !== abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
        // 权限未授予，请求权限
        this.resultLog = '正在请求日历权限...';
        const result = await atManager.requestPermissionsFromUser(context, permissions) as PermissionRequestResult;

        if (result.authResults.some((r: number) => r !== 0)) {
          this.resultLog = '权限被拒绝，无法使用日历功能';
          return;
        }
      }

      // 权限已授予，初始化 CalendarManager
      this.calendarMgr = calendarManager.getCalendarManager(context);
      this.resultLog = '日历管理器初始化成功，可以创建日程';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `初始化失败: ${err.code} - ${err.message}`;
    }
  }

  formatTime(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  /**
   * 跳转到系统日历创建页面
   * 返回值 > 0 表示创建成功，返回值 < 0 表示用户取消
   */
  async jumpToSystemCalendar(): Promise<void> {
    if (!this.calendarMgr) {
      this.resultLog = '日历管理器未初始化';
      return;
    }

    try {
      const start = new Date(this.eventStartTime);
      const end = new Date(this.eventEndTime);

      // 构建 Event 对象（不填 id）
      const event: calendarManager.Event = {
        title: this.eventTitle,
        type: this.eventType,
        startTime: start.getTime(),
        endTime: end.getTime(),
        isAllDay: this.isAllDay
      };

      // 添加地点信息
      if (this.hasLocation && this.eventLocation) {
        event.location = {
          location: this.eventLocation
        };
      }

      // 添加一键服务
      if (this.hasService) {
        event.service = {
          type: this.serviceType,
          uri: this.serviceUri,
          description: '点击一键入会'
        };
      }

      this.resultLog = '正在跳转到系统日历...';
      const eventId = await this.calendarMgr.editEvent(event);

      if (eventId > 0) {
        this.resultLog = `日程创建成功！日程ID: ${eventId}`;
      } else if (eventId < 0) {
        this.resultLog = '用户取消创建日程';
      }
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `操作失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('跳转系统日历创建页面')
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

        // 参数控制区
        Column({ space: 8 }) {
          Text('日程参数设置')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          TextInput({ placeholder: '请输入日程标题', text: this.eventTitle })
            .onChange((value: string) => {
              this.eventTitle = value;
            })

          Row({ space: 8 }) {
            TextInput({ placeholder: '开始时间', text: this.eventStartTime })
              .layoutWeight(1)
              .onChange((value: string) => {
                this.eventStartTime = value;
              })

            TextInput({ placeholder: '结束时间', text: this.eventEndTime })
              .layoutWeight(1)
              .onChange((value: string) => {
                this.eventEndTime = value;
              })
          }
          .width('100%')

          // 日程类型选择
          Row({ space: 8 }) {
            Text('日程类型:')
              .fontSize(14)
            Radio({ value: '普通', group: 'eventType' })
              .checked(this.eventType === calendarManager.EventType.NORMAL)
              .onChange((isChecked: boolean) => {
                if (isChecked) {
                  this.eventType = calendarManager.EventType.NORMAL;
                }
              })
            Radio({ value: '重要', group: 'eventType' })
              .checked(this.eventType === calendarManager.EventType.IMPORTANT)
              .onChange((isChecked: boolean) => {
                if (isChecked) {
                  this.eventType = calendarManager.EventType.IMPORTANT;
                }
              })
          }
          .width('100%')
          .margin({ top: 4 })

          // 全天日程开关
          Row({ space: 8 }) {
            Text('全天日程:')
              .fontSize(14)
            Toggle({ type: ToggleType.Switch, isOn: this.isAllDay })
              .onChange((isOn: boolean) => {
                this.isAllDay = isOn;
              })
          }
          .width('100%')

          // 地点信息开关
          Row({ space: 8 }) {
            Text('添加地点:')
              .fontSize(14)
            Toggle({ type: ToggleType.Switch, isOn: this.hasLocation })
              .onChange((isOn: boolean) => {
                this.hasLocation = isOn;
              })
          }
          .width('100%')

          // 地点输入（条件显示）
          if (this.hasLocation) {
            TextInput({ placeholder: '请输入地点', text: this.eventLocation })
              .onChange((value: string) => {
                this.eventLocation = value;
              })
          }

          // 一键服务开关
          Row({ space: 8 }) {
            Text('添加服务:')
              .fontSize(14)
            Toggle({ type: ToggleType.Switch, isOn: this.hasService })
              .onChange((isOn: boolean) => {
                this.hasService = isOn;
              })
          }
          .width('100%')

          // 服务URI输入（条件显示）
          if (this.hasService) {
            TextInput({ placeholder: '请输入服务URI', text: this.serviceUri })
              .onChange((value: string) => {
                this.serviceUri = value;
              })
          }
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFFFFF')
        .borderRadius(8)
        .margin({ bottom: 10 })

        // 操作按钮区
        Column({ space: 8 }) {
          Text('操作按钮')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 4 })

          Row({ space: 8 }) {
            Button('跳转系统日历')
              .type(ButtonType.Normal)
              .backgroundColor('#007DFF')
              .onClick(() => this.jumpToSystemCalendar())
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

          Text('import { calendarManager } from \'@kit.CalendarKit\'')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('calendarManager.getCalendarManager(context): CalendarManager')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('calendarMgr.editEvent(event: Event): Promise<number>')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('返回值说明: >0 创建成功, <0 用户取消')
            .fontSize(11)
            .fontColor('#007DFF')
            .fontFamily('monospace')
            .width('100%')

          Text('元服务API: API 12+ | 跳转到系统日历创建页面')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .margin({ top: 4 })

          Text('注意事项: 不需要获取 Calendar 对象，直接使用 CalendarManager')
            .fontSize(11)
            .fontColor('#FF6B00')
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
