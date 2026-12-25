# TextTimer 组件开发经验

## 组件概述

TextTimer 是 HarmonyOS 提供的文本计时器组件，支持正计时（从0开始递增）和倒计时模式。组件不可见时时间变动停止（基于 onVisibleAreaChange 判断）。

## 元服务 API 兼容性

### API 11+ 可用（元服务最低版本）

| API | 说明 | 类型 |
|-----|------|------|
| `TextTimer(options?: TextTimerOptions)` | 组件接口 | 接口 |
| `TextTimerOptions.isCountDown` | 倒计时开关，默认 false | 参数 |
| `TextTimerOptions.count` | 倒计时总时长(毫秒)，范围 0~86400000，默认 60000 | 参数 |
| `TextTimerOptions.controller` | TextTimerController 控制器 | 参数 |
| `format(value: string)` | 自定义格式，需包含 HH/mm/ss/SS 至少一个 | 属性 |
| `fontColor(ResourceColor)` | 字体颜色 | 属性 |
| `fontSize(Length)` | 字体大小 | 属性 |
| `fontStyle(FontStyle)` | Normal / Italic | 属性 |
| `fontWeight(FontWeight)` | Lighter / Normal / Bold / Bolder / 数值 | 属性 |
| `fontFamily(ResourceStr)` | 字体族名称 | 属性 |
| `onTimer(utc, elapsedTime)` | 计时回调，utc=时间戳, elapsedTime=经过时间 | 事件 |
| `TextTimerController.start()` | 开始计时 | 控制器 |
| `TextTimerController.pause()` | 暂停计时 | 控制器 |
| `TextTimerController.reset()` | 重置计时器 | 控制器 |

### API 12+ 可用

| API | 说明 | 类型 |
|-----|------|------|
| `textShadow(ShadowOptions \| Array<ShadowOptions>)` | 文字阴影效果，不支持 fill 和智能取色 | 属性 |
| `contentModifier(ContentModifier<TextTimerConfiguration>)` | 自定义内容区 | 属性 |
| `TextTimerConfiguration.count` | 配置中的倒计时总时长 | 配置对象 |
| `TextTimerConfiguration.isCountDown` | 配置中的倒计时标志 | 配置对象 |
| `TextTimerConfiguration.started` | 是否已开始计时 | 配置对象 |
| `TextTimerConfiguration.elapsedTime` | 经过的时长 | 配置对象 |

### 完全不可用的 API

无。TextTimer 所有 API 在元服务中均可用（仅需注意 API 版本）。

## 核心调用方式

### 1. 正计时（默认模式）

```typescript
private controller: TextTimerController = new TextTimerController()

TextTimer({ controller: this.controller })
  .format('mm:ss.SS')
  .onTimer((utc: number, elapsedTime: number) => {
    // elapsedTime 以 format 最小单位计算
  })

// 控制器调用
this.controller.start()
this.controller.pause()
this.controller.reset()
```

### 2. 倒计时模式

```typescript
TextTimer({ isCountDown: true, count: 30000, controller: this.controller })
  .format('mm:ss.SS')
  .onTimer((utc: number, elapsedTime: number) => {
    const remaining = Math.max(0, 300 - elapsedTime)  // 300 = 30秒 / 0.1秒(百分秒单位)
  })
```

### 3. 自动启动（onAppear）

```typescript
TextTimer({ controller: this.controller })
  .onAppear(() => {
    this.controller.start()
  })
```

### 4. contentModifier 自定义内容（API 12+）

```typescript
class MyModifier implements ContentModifier<TextTimerConfiguration> {
  applyContent(): WrappedBuilder<[TextTimerConfiguration]> {
    return wrapBuilder(myBuilder)
  }
}

@Builder
function myBuilder(config: TextTimerConfiguration) {
  // config.isCountDown / config.count / config.started / config.elapsedTime
  Column() {
    Text(config.isCountDown ? '倒计时' : '正计时')
  }
}
```

## 关键参数说明

### format 格式

- `HH` — 小时，`mm` — 分钟，`ss` — 秒，`SS` — 百分秒
- 默认值：`HH:mm:ss.SS`
- 更新频率取决于 format 中最小单位（如 `mm:ss` 按分钟更新，`ss.SS` 按百分秒更新）
- 使用 yy/MM/dd 等日期格式时会回退到默认值

### count 参数

- 仅 `isCountDown: true` 时生效
- 范围：`0 < count < 86400000`（24小时），超出范围使用默认值 60000
- 修改 count 后需要调用 `reset()` 才能生效

### Controller 约束

- 一个 TextTimer 仅支持绑定一个 Controller
- 一个 Controller 只能控制最后一个绑定它的 TextTimer
- Controller 相关指令需在组件创建完成后调用

### onTimer 事件

- 时间文本变化时触发
- 锁屏状态和应用后台状态不触发
- 高精度 format（含 SS）时回调间隔可能波动
- utc 和 elapsedTime 的单位取决于 format 中最小单位

## 降级策略

textShadow（API 12+）和 contentModifier（API 12+）在低版本 SDK 上不可用时：

- **textShadow 降级**：不使用文字阴影，仅使用基础字体属性（fontColor/fontSize/fontWeight）
- **contentModifier 降级**：使用标准 TextTimer 配合 @Builder 在外部构建自定义布局包裹
