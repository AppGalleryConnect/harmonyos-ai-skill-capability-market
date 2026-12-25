# Calendar Kit 元服务开发经验

> 本文档介绍 Calendar Kit 在鸿蒙元服务（Atomic Service）中的使用经验和限制说明。

## 元服务重要提示

⚠️ **鸿蒙元服务仅支持 Calendar Kit 的添加日程功能**，不支持查询、更新、删除等操作。这是元服务架构的限制，与完整 HarmonyOS 应用不同。

**元服务支持的功能**：
- ✅ `addEvent()` - 添加单个日程
- ✅ `editEvent()` - 跳转系统日历创建页面

**元服务不支持的功能**：
- ❌ `getEvents()` - 查询日程
- ❌ `updateEvent()` - 更新日程
- ❌ `deleteEvent()` / `deleteEvents()` - 删除日程
- ❌ `queryEventInstances()` - 查询重复日程实例
- ❌ `getConfig()` / `setConfig()` - 日历配置
- ❌ `getAccount()` - 账户信息

## API 兼容性总览

### 元服务支持情况

| API | 元服务支持版本 | 说明 |
|-----|--------------|------|
| getCalendarManager() | API 11+ | 获取日历管理器 |
| getCalendar() | API 11+ | 获取默认日历 |
| addEvent() | API 11+ | 添加日程 |
| getEvents() | ❌ 不支持 | 元服务无法使用查询日程 API |
| updateEvent() | ❌ 不支持 | 元服务无法使用更新日程 API |
| deleteEvent() | ❌ 不支持 | 元服务无法使用删除日程 API |
| queryEventInstances() | ❌ 不支持 | 元服务无法查询重复日程实例 |
| editEvent() | API 12+ | 跳转系统日程创建页面 |
| 农历日程 (isLunar) | API 12+ | 农历日程标记 |
| 高级重复规则 | API 12+ | count, interval, daysOfWeek 等 |

> ⚠️ **元服务重要限制**：元服务（atomic service）仅支持**添加日程**功能，不支持查询、更新、删除等操作。这是鸿蒙元服务架构的限制，与完整应用不同。

### 权限要求

| 操作 | 所需权限 |
|-----|---------|
| 读取日程 | ohos.permission.READ_CALENDAR 或 ohos.permission.READ_WHOLE_CALENDAR |
| 写入日程 | ohos.permission.WRITE_CALENDAR 或 ohos.permission.WRITE_WHOLE_CALENDAR |

**权限差异**：
- `READ_CALENDAR`：只能读取本应用创建的日程
- `READ_WHOLE_CALENDAR`：可以读取所有应用创建的日程
- `WRITE_CALENDAR`：只能写入/修改本应用创建的日程
- `WRITE_WHOLE_CALENDAR`：可以写入/修改所有应用的日程

> **元服务权限配置**：由于元服务仅支持添加日程，只需配置 `ohos.permission.WRITE_CALENDAR` 权限即可。

## 可用 API 清单

### 1. 基础日程管理 (元服务仅支持添加)

```typescript
import { calendarManager } from '@kit.CalendarKit';

// 获取日历管理器
const mgr = calendarManager.getCalendarManager(context);

// 获取默认日历
const calendar = await mgr.getCalendar();

// 添加日程（元服务仅支持此操作）
const event: calendarManager.Event = {
  title: '日程标题',
  type: calendarManager.EventType.NORMAL,
  startTime: Date.now(),
  endTime: Date.now() + 3600000
};
const eventId = await calendar.addEvent(event);

// ❌ 以下操作元服务不支持：
// const events = await calendar.getEvents();        // 查询 - 不支持
// await calendar.updateEvent(event);                // 更新 - 不支持
// await calendar.deleteEvent(eventId);              // 删除 - 不支持
```

### 2. 日程过滤查询（完整应用支持，元服务不支持）

> ⚠️ **元服务限制**：以下查询 API 在元服务中不可用。
>
> **说明**：`calendar-kit-filter.ets` 示例文件已从项目中移除，因为元服务不支持 `EventFilter`、`getEvents()` 等查询相关 API。如需测试查询功能，请开发完整的 HarmonyOS 应用。

```typescript
// 以下 API 仅在完整应用中可用，元服务不支持：

// EventFilter 类相关方法（元服务不支持）
calendarManager.EventFilter.filterById([id1, id2]);
calendarManager.EventFilter.filterByTime(startTime, endTime);
calendarManager.EventFilter.filterByTitle('会议');

// getEvents 查询方法（元服务不支持）
const events = await calendar.getEvents(filter);
```

// 按时间过滤
const filterByTime = calendarManager.EventFilter.filterByTime(startTime, endTime);
const eventsByTime = await calendar.getEvents(filterByTime);

// 按标题过滤（模糊匹配）
const filterByTitle = calendarManager.EventFilter.filterByTitle('会议');
const eventsByTitle = await calendar.getEvents(filterByTitle);
```

### 3. 重复日程 (API 11+)

```typescript
const event: calendarManager.Event = {
  title: '每日例会',
  type: calendarManager.EventType.NORMAL,
  startTime: startTime,
  endTime: endTime,
  recurrenceRule: {
    recurrenceFrequency: calendarManager.RecurrenceFrequency.DAILY,
    expire: endTimeStamp,  // 可选：截止时间
    count: 10,             // 可选：重复次数 (API 12+)
    interval: 2,           // 可选：每2天重复一次 (API 12+)
    daysOfWeek: [1, 2, 3, 4, 5]  // 可选：周一到周五 (API 12+)
  }
};
```

### 4. 一键服务 (API 11+)

```typescript
const event: calendarManager.Event = {
  title: '产品评审会议',
  type: calendarManager.EventType.NORMAL,
  startTime: startTime,
  endTime: endTime,
  service: {
    type: calendarManager.ServiceType.MEETING,
    uri: 'https://meeting.example.com/join/123456',
    description: '点击一键入会'
  }
};
```

**服务类型**：`MEETING` | `WATCHING` | `REPAYMENT` | `LIVE` | `SHOPPING` | `TRIP` | `CLASS` | `SPORTS_EVENTS` | `SPORTS_EXERCISE`

### 5. 日程提醒 (API 11+)

```typescript
const event: calendarManager.Event = {
  title: '重要会议',
  type: calendarManager.EventType.NORMAL,
  startTime: startTime,
  endTime: endTime,
  reminderTime: [1440, 60, 15]  // 提前1天、1小时、15分钟提醒
};
```

**提醒时间单位**：分钟，正值表示提前，负值表示延期，0 表示准时。

### 6. 日程实例查询（完整应用 API 18+，元服务不支持）

> ⚠️ **元服务限制**：以下 API 在元服务中不可用。

```typescript
// 完整应用支持的操作，元服务不支持：
// 查询重复日程的具体实例
const instances = await calendar.queryEventInstances(
  startTime,
  endTime,
  [eventId],  // 可选：指定日程 ID
  ['title', 'startTime', 'instanceStartTime', 'instanceEndTime']
);
```

返回的 Event 包含 `instanceStartTime` 和 `instanceEndTime` 字段。

### 7. 日历配置（完整应用支持，元服务不支持）

> ⚠️ **元服务限制**：以下 API 在元服务中不可用。

```typescript
// 完整应用支持的操作，元服务不支持：

// 获取配置
const config = calendar.getConfig();
console.log(config.color);        // 日历颜色
console.log(config.enableReminder); // 提醒开关

// 设置配置
await calendar.setConfig({
  color: '#007DFF',
  enableReminder: true
});

// 获取账户信息
const account = calendar.getAccount();
console.log(account.name);  // 账户名称
console.log(account.type);  // 账户类型
```

### 8. 农历日程 (API 12+)

```typescript
const event: calendarManager.Event = {
  title: '春节',
  type: calendarManager.EventType.IMPORTANT,
  startTime: startTime,
  endTime: endTime,
  isAllDay: true,
  isLunar: true  // 标记为农历日程
};
```

### 9. 跳转创建日程页面 (API 12+)

```typescript
const event: calendarManager.Event = {
  title: '新日程',
  type: calendarManager.EventType.NORMAL,
  startTime: startTime,
  endTime: endTime
};

// 跳转到系统日程创建页面，用户确认后创建
const eventId = await calendarMgr.editEvent(event);
// 返回值：>0 表示创建成功，<0 表示用户取消
```

## 元服务权限配置

使用 Calendar Kit 前，必须在两个位置进行权限配置：`module.json5` 和 `EntryAbility.ets`。

### 1. module.json5 权限声明

在 `entry/src/main/module.json5` 中添加日历权限声明：

```json5
{
  "module": {
    "name": "entry",
    "type": "entry",
    "requestPermissions": [
      {
        "name": "ohos.permission.WRITE_CALENDAR",
        "reason": "$string:calendar_permission_reason",
        "usedScene": {
          "abilities": ["EntryAbility"],
          "when": "inuse"
        }
      }
    ]
  }
}
```

**字段说明**：
- `name`：权限名称，元服务添加日程只需 `WRITE_CALENDAR`
- `reason`：权限申请说明，需在 `resources/base/element/string.json` 中定义
- `usedScene.abilities`：使用该能力的 Ability 名称
- `usedScene.when`：权限使用时机，`inuse` 表示使用时申请

### 2. EntryAbility.ets 权限申请

在 `EntryAbility.ets` 中实现权限申请逻辑：

```typescript
import { AbilityConstant, common, UIAbility, Want, abilityAccessCtrl, Permissions, PermissionRequestResult } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { calendarManager } from "@kit.CalendarKit";
import { BusinessError } from '@kit.BasicServicesKit';

const DOMAIN = 0x0000;

export let calendarMgr: calendarManager.CalendarManager | null = null;
export let mContext: common.UIAbilityContext | null = null;

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onCreate');

    // 保存上下文
    mContext = this.context;

    // 申请日历权限
    this.requestCalendarPermissions();
  }

  /**
   * 申请日历权限并初始化 CalendarManager
   */
  private requestCalendarPermissions(): void {
    const permissions: Permissions[] = [
      'ohos.permission.WRITE_CALENDAR'  // 元服务只需写权限
    ];

    const atManager = abilityAccessCtrl.createAtManager();

    // 先检查是否已有权限
    atManager.checkAccessToken(this.context.applicationInfo.accessTokenId, permissions[0])
      .then((grantStatus: abilityAccessCtrl.GrantStatus) => {
        if (grantStatus === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
          // 已有权限，直接初始化
          hilog.info(DOMAIN, 'testTag', 'Calendar permissions already granted');
          this.initCalendarManager();
        } else {
          // 没有权限，弹窗申请
          this.requestPermissionsFromUser(permissions);
        }
      })
      .catch((error: BusinessError) => {
        hilog.error(DOMAIN, 'testTag', 'Check permission failed: %{public}s', JSON.stringify(error));
        // 检查失败，也尝试申请权限
        this.requestPermissionsFromUser(permissions);
      });
  }

  /**
   * 向用户弹窗申请权限
   */
  private requestPermissionsFromUser(permissions: Permissions[]): void {
    if (!mContext) {
      hilog.error(DOMAIN, 'testTag', 'Context is null, cannot request permissions');
      return;
    }

    const atManager = abilityAccessCtrl.createAtManager();
    atManager.requestPermissionsFromUser(mContext, permissions)
      .then((result: PermissionRequestResult) => {
        hilog.info(DOMAIN, 'testTag', 'Permission request result: %{public}s', JSON.stringify(result));

        // 检查权限是否授权成功
        const writeGranted = result.authResults[0] === 0;

        if (writeGranted) {
          hilog.info(DOMAIN, 'testTag', 'Calendar permissions granted successfully');
          this.initCalendarManager();
        } else {
          hilog.warn(DOMAIN, 'testTag', 'Calendar permissions denied by user');
        }
      })
      .catch((error: BusinessError) => {
        hilog.error(DOMAIN, 'testTag', 'Request permissions failed: %{public}s', JSON.stringify(error));
      });
  }

  /**
   * 初始化 CalendarManager
   */
  private initCalendarManager(): void {
    if (!mContext) {
      hilog.error(DOMAIN, 'testTag', 'Context is null, cannot init CalendarManager');
      return;
    }

    try {
      calendarMgr = calendarManager.getCalendarManager(mContext);
      hilog.info(DOMAIN, 'testTag', 'CalendarManager initialized successfully');
    } catch (error) {
      const err = error as BusinessError;
      hilog.error(DOMAIN, 'testTag', 'Init CalendarManager failed: %{public}s', JSON.stringify(err));
    }
  }
}
```

### 3. 在页面中使用 Calendar

在页面组件中获取已初始化的 Calendar 实例：

```typescript
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common, abilityAccessCtrl, Permissions, PermissionRequestResult } from '@kit.AbilityKit';
import { calendarMgr, mContext } from '../entryability/EntryAbility';  // 导入全局变量

@Entry
@ComponentV2
struct CalendarKitBasic {
  @Local resultLog: string = '点击按钮执行操作...'
  @Local calendar: calendarManager.Calendar | null = null

  async aboutToAppear(): Promise<void> {
    await this.initCalendar();
  }

  /**
   * 初始化日历
   */
  async initCalendar(): Promise<void> {
    if (!mContext) {
      this.resultLog = '上下文未初始化';
      return;
    }

    const atManager = abilityAccessCtrl.createAtManager();

    try {
      // 检查权限状态
      const writeStatus = await atManager.checkAccessToken(
        mContext.applicationInfo.accessTokenId,
        'ohos.permission.WRITE_CALENDAR'
      );

      if (writeStatus !== abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
        this.resultLog = '权限未授予，无法使用日历功能';
        return;
      }

      // 获取 CalendarManager 和 Calendar
      const mgr = calendarMgr || calendarManager.getCalendarManager(mContext);
      this.calendar = await mgr.getCalendar();
      this.resultLog = '日历初始化成功';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `初始化失败: ${err.code} - ${err.message}`;
    }
  }

  async addEvent(): Promise<void> {
    if (!this.calendar) {
      this.resultLog = '日历未初始化';
      return;
    }

    try {
      const event: calendarManager.Event = {
        title: '团队会议',
        type: calendarManager.EventType.NORMAL,
        startTime: Date.now(),
        endTime: Date.now() + 3600000,
        description: '这是一个测试日程'
      };

      await this.calendar.addEvent(event);
      this.resultLog = '日程添加成功！';
    } catch (error) {
      const err = error as BusinessError;
      this.resultLog = `添加失败: ${err.code} - ${err.message}`;
    }
  }

  build() {
    Column({ space: 12 }) {
      Text('Calendar Kit 日程管理')
        .fontSize(22)
        .fontWeight(FontWeight.Bold)

      Text(this.resultLog)
        .fontSize(14)

      Button('添加日程')
        .onClick(() => this.addEvent())
    }
    .width('100%')
    .height('100%')
    .padding(20)
  }
}
```

### 权限配置流程图

```
1. module.json5 声明权限
   ↓
2. EntryAbility.onCreate() 启动
   ↓
3. requestCalendarPermissions() 检查权限
   ↓
4a. 已有权限 → initCalendarManager()
   ↓
4b. 无权限 → requestPermissionsFromUser() 弹窗
   ↓
5a. 用户同意 → initCalendarManager()
   ↓
5b. 用户拒绝 → 记录日志，功能不可用
   ↓
6. 页面中使用 calendar.addEvent() 添加日程
```

## 不支持/受限的 API

### 元服务限制（重要）

**鸿蒙元服务（Atomic Service）仅支持以下 Calendar Kit 功能**：

| 功能 | 支持 |
|-----|-----|
| 添加日程 (addEvent) | ✅ 支持 |
| 查询日程 (getEvents) | ❌ **不支持** |
| 更新日程 (updateEvent) | ❌ **不支持** |
| 删除日程 (deleteEvent) | ❌ **不支持** |
| 查询重复实例 (queryEventInstances) | ❌ **不支持** |
| 日历配置 (getConfig/setConfig) | ❌ **不支持** |
| 账户管理 (createCalendar/deleteCalendar) | ❌ **不支持** |

> ⚠️ **元服务与完整应用的区别**：元服务是轻量级应用形态，为保护用户隐私和数据安全，系统限制了其对系统日历的读取、修改、删除能力。如果需要完整的日历管理功能，请开发完整的 HarmonyOS 应用而非元服务。

### 替代方案

由于元服务无法查询已添加的日程，建议：

1. **本地存储日程 ID**：使用 `Preferences` 或 `localStorage` 保存已添加的日程信息
2. **使用 identifier 字段**：添加日程时指定唯一 `identifier`，便于后续可能的操作
3. **引导用户到系统日历**：使用 `editEvent()` API 跳转到系统日历应用进行管理

```typescript
// 本地保存已添加的日程
import { preferences } from '@kit.ArkData';

const prefs = await preferences.getPreferences(context, 'calendar_prefs');
await prefs.put('last_event_id', eventId);
await prefs.flush();

// 跳转到系统日历管理
await calendarMgr.editEvent(event);  // 用户可在系统日历中查看/编辑/删除
```

### 1. 日程删除需要更高 API 版本（完整应用）

- `deleteEvent()` 和 `deleteEvents()` 需要 **API 21+** 才能在完整应用中使用
- API 11-20 无法使用删除功能（元服务完全不支持批量操作）

### 2. 重要日程限制

```typescript
const event: calendarManager.Event = {
  title: '重要日程',
  type: calendarManager.EventType.IMPORTANT,  // 重要类型
  // 不支持一键服务
  // 不支持自定义提醒时间
};
```

### 3. 日历账户管理限制

- `createCalendar()` 和 `deleteCalendar()` 需要相应权限
- 无法删除系统默认日历账户
- 元服务建议使用默认日历，不需要创建自定义账户

### 4. 查询范围限制

- 没有 `READ_WHOLE_CALENDAR` 权限时，只能查询本应用创建的日程
- 跨应用查询需要用户授权高级权限

## 核心调用方式（元服务）

### 初始化日历（需配合 EntryAbility 权限申请）

```typescript
import { calendarManager } from '@kit.CalendarKit';
import { common, abilityAccessCtrl } from '@kit.AbilityKit';
import { calendarMgr, mContext } from '../entryability/EntryAbility';

// 在页面组件中初始化
const context = getContext(this) as common.UIAbilityContext;
const atManager = abilityAccessCtrl.createAtManager();

// 1. 检查权限
const writeStatus = await atManager.checkAccessToken(
  context.applicationInfo.accessTokenId,
  'ohos.permission.WRITE_CALENDAR'
);

if (writeStatus !== abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
  console.error('日历权限未授予');
  return;
}

// 2. 获取 CalendarManager（优先使用 EntryAbility 中已初始化的）
const mgr = calendarMgr || calendarManager.getCalendarManager(context);

// 3. 获取默认日历
const calendar = await mgr.getCalendar();
```

### 添加日程（元服务唯一支持的操作）

```typescript
const event: calendarManager.Event = {
  title: '团队会议',
  type: calendarManager.EventType.NORMAL,
  startTime: Date.now(),
  endTime: Date.now() + 3600000,  // 1小时后
  description: '这是一个测试日程'
};

await calendar.addEvent(event);
```

### Event 对象核心字段

```typescript
interface Event {
  id?: number;                          // 日程 ID（添加时不需要）
  type: EventType;                      // NORMAL | IMPORTANT
  title?: string;                       // 标题
  location?: Location;                  // 地点信息
  startTime: number;                    // 开始时间戳（13位）
  endTime: number;                      // 结束时间戳（13位）
  isAllDay?: boolean;                   // 是否全天
  attendee?: Attendee[];                // 参与者
  timeZone?: string;                    // 时区
  reminderTime?: number[];              // 提醒时间（分钟）
  recurrenceRule?: RecurrenceRule;      // 重复规则
  description?: string;                 // 描述
  service?: EventService;               // 一键服务
  identifier?: string;                  // 唯一标识 (API 12+)
  isLunar?: boolean;                    // 是否农历 (API 12+)
  instanceStartTime?: number;           // 实例开始时间（查询用）
  instanceEndTime?: number;             // 实例结束时间（查询用）
}
```

## 编译问题解决

### 问题 1：类型导入错误

```typescript
// 正确的导入方式
import { calendarManager } from '@kit.CalendarKit';
import { BusinessError } from '@kit.BasicServicesKit';
```

### 问题 2：Context 类型

```typescript
// 需要使用 UIAbilityContext
const context = getContext(this) as common.UIAbilityContext;
```

### 问题 3：异步操作

所有日历操作都是异步的，需要使用 `async/await` 或 `Promise`。

```typescript
// 正确
const eventId = await calendar.addEvent(event);

// 错误
const eventId = calendar.addEvent(event);  // 返回的是 Promise<number>
```

## 降级处理策略

### 元服务检测与功能降级

```typescript
// 检测是否为元服务
const isAtomicService = context.applicationInfo.entryDir.includes('.atomic');

if (isAtomicService) {
  // 元服务：仅提供添加功能
  await calendar.addEvent(event);
  // 禁用查询/更新/删除按钮
  this.showReadOnlyUI = false;
} else {
  // 完整应用：提供完整功能
  await calendar.addEvent(event);
  const events = await calendar.getEvents();
  await calendar.updateEvent(event);
  await calendar.deleteEvent(eventId);
}
```

### 1. API 版本检测（完整应用）

```typescript
// 检查系统 API 版本
const apiLevel = deviceInfo.sdkApiVersion;

if (apiLevel >= 21) {
  await calendar.deleteEvent(eventId);
} else {
  // 提示用户或使用替代方案
  console.log('删除功能需要 API 21+');
}
```

### 2. 权限降级

```typescript
try {
  // 尝试使用高级权限
  const events = await calendar.getEvents();
} catch (error) {
  if (error.code === 201) {
    // 权限不足，提示用户
    console.log('请授权日历访问权限');
  }
}
```

### 3. 功能降级

对于不支持的功能（如删除日程），可以在 UI 上显示提示并禁用相关按钮。

## Demo 文件清单

| 文件 | 场景 | API 要求 |
|-----|------|---------|
| calendar-kit-basic.ets | 基础日程管理 | API 11+ |
| calendar-kit-recurrence.ets | 重复规则 | API 11+ (高级规则 API 12+) |
| calendar-kit-service.ets | 一键服务 | API 11+ |
| calendar-kit-reminder.ets | 提醒设置 | API 11+ |
| calendar-kit-instance.ets | 实例查询 | API 18+ |
| calendar-kit-lunar.ets | 农历日程 | API 12+ |
| calendar-kit-editEvent-jump-system.ets | 跳转系统日历创建页面 | API 12+ |
| calendar-kit-unsupported.ets | 不支持 API | - |

## editEvent API 开发经验

### API 说明

**editEvent** 是 Calendar Kit 提供的跳转式日程创建 API，从 API 12 开始支持在元服务中使用。

```typescript
calendarMgr.editEvent(event: Event): Promise<number>
```

### 与 addEvent 的区别

| 特性 | addEvent | editEvent |
|-----|---------|-----------|
| API 版本 | API 11+ | API 12+ |
| 创建方式 | 直接添加到日历 | 跳转到系统日历页面 |
| 用户确认 | 无需确认 | 需要用户确认 |
| 返回值 | 日程 ID (>0 成功) | >0 成功, <0 用户取消 |
| 权限要求 | WRITE_CALENDAR | WRITE_CALENDAR |
| 元服务支持 | ✅ | ✅ |

### 核心调用方式

```typescript
import { calendarManager } from '@kit.CalendarKit';

// 获取 CalendarManager（不需要 Calendar）
const calendarMgr = calendarManager.getCalendarManager(context);

// 构建 Event 对象（不填 id）
const event: calendarManager.Event = {
  title: '会议标题',
  type: calendarManager.EventType.NORMAL,
  startTime: Date.now(),
  endTime: Date.now() + 3600000
};

// 跳转到系统日历创建页面
const eventId = await calendarMgr.editEvent(event);

// 返回值判断
if (eventId > 0) {
  // 创建成功
} else if (eventId < 0) {
  // 用户取消
}
```

### 开发注意事项

1. **不需要获取 Calendar 对象**：editEvent 是 CalendarManager 的方法，直接使用即可
2. **不填 Event.id**：创建新日程时不需要填写 id 字段
3. **处理返回值**：返回值 < 0 表示用户取消，需要正确处理这种情况
4. **支持的功能**：支持设置地点、一键服务等扩展功能
5. **系统日历可编辑**：通过 editEvent 创建的日程可以在系统日历中查看和修改

### 适用场景

- 需要用户确认的日程创建场景
- 希望用户可以在系统日历中进一步编辑日程
- 元服务中需要跳转到系统应用完成操作

### 编译问题解决

编译环境需要配置：
- DevEco Studio 环境
- ohpm 依赖管理工具
- API 12+ 的 SDK
