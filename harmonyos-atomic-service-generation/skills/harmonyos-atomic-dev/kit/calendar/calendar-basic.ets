/**
 * calendar-kit-basic — Calendar Kit 基础日程管理
 * 展示日程的添加操作
 * 元服务兼容性：从 API 11 开始支持
 */
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
// 导入 Permissions 和 PermissionRequestResult 类型用于权限请求
import { common, abilityAccessCtrl, Permissions, PermissionRequestResult } from '@kit.AbilityKit';

@ComponentV2
export struct CalendarKitBasic {
  @Local resultLog: string = '点击按钮执行操作...'
  @Local eventTitle: string = '团队会议'
  @Local eventStartTime: string = ''
  @Local eventEndTime: string = ''
  @Local calendar: calendarManager.Calendar | null = null

  async aboutToAppear(): Promise<void> {
    // 设置默认时间
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    this.eventStartTime = this.formatTime(now);
    this.eventEndTime = this.formatTime(later);

    // 先检查权限，再初始化日历
    await this.checkPermissionsAndInit();
  }

  /**
   * 检查权限并初始化日历
   */
  async checkPermissionsAndInit(): Promise<void> {
    const context = getContext(this) as common.UIAbilityContext;
    const atManager = abilityAccessCtrl.createAtManager();
    // 修改：声明为 Permissions[] 类型以匹配 requestPermissionsFromUser 的参数类型要求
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
        // 修改：使用类型断言确保返回值类型正确，解决 authResults 属性不存在的问题
        const result = await atManager.requestPermissionsFromUser(context, permissions) as PermissionRequestResult;

        if (result.authResults.some((r: number) => r !== 0)) { // 新增：为回调参数添加显式类型注解
          this.resultLog = '权限被拒绝，无法使用日历功能';
          return;
        }
      }

      // 权限已授予，初始化日历
      const mgr = calendarManager.getCalendarManager(context);
      this.calendar = await mgr.getCalendar();
      this.resultLog = '日历初始化成功';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `初始化失败: ${err.code} - ${err.message}`;
    }
  }

  formatTime(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  async addEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const start = new Date(this.eventStartTime);
      const end = new Date(this.eventEndTime);

      const event: calendarManager.Event = {
        title: this.eventTitle,
        type: calendarManager.EventType.NORMAL,
        startTime: start.getTime(),
        endTime: end.getTime(),
        description: '这是一个测试日程'
      };

      this.resultLog = '正在添加日程...';
      await this.calendar.addEvent(event);
      this.resultLog = '日程添加成功！';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `添加失败: ${err.code} - ${err.message}`;
    }
  }


  build() {
    Scroll() {
      Column({ space: 12 }) {
        Text('Calendar Kit 基础日程管理')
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
            Button('添加日程')
              .type(ButtonType.Normal)
              .backgroundColor('#007DFF')
              .onClick(() => this.addEvent())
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

          Text('calendarMgr.getCalendar(): Promise<Calendar>')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('calendar.addEvent(event: Event): Promise<number>')
            .fontSize(11)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')

          Text('元服务API: API 11+ | 仅支持添加日程，需要 WRITE_CALENDAR 权限')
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
