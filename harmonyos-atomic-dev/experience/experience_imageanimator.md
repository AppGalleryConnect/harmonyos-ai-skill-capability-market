# ImageAnimator 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 11+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `ImageAnimator()` | 组件 | 帧动画组件，支持通用属性和通用事件 |
| `.images(Array<ImageFrameInfo>)` | 属性 | 设置图片帧信息集合（不支持动态更新） |
| `.state(AnimationStatus)` | 属性 | 播放状态控制（Initial/Running/Paused/Stopped） |
| `.duration(number)` | 属性 | 播放时长（默认 1000ms） |
| `.reverse(boolean)` | 属性 | 播放方向（默认 false 正序） |
| `.fixedSize(boolean)` | 属性 | 图片大小是否固定为组件大小（默认 true） |
| `.fillMode(FillMode)` | 属性 | 动画前后状态（Forwards/None） |
| `.iterations(number)` | 属性 | 播放次数（-1 为无限循环） |
| `.onStart(() => void)` | 事件 | 动画开始回调 |
| `.onPause(() => void)` | 事件 | 动画暂停回调 |
| `.onRepeat(() => void)` | 事件 | 动画重复回调 |
| `.onCancel(() => void)` | 事件 | 动画取消回调 |
| `.onFinish(() => void)` | 事件 | 动画完成/停止回调 |

### ImageFrameInfo 对象

| 属性 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `src` | Resource | 是 | 图片资源（Resource 或 PixelMap） |
| `width` | number \| string | 否 | 图片宽度（vp） |
| `height` | number \| string | 否 | 图片高度（vp） |
| `top` | number \| string | 否 | 纵向坐标偏移 |
| `left` | number \| string | 否 | 横向坐标偏移 |
| `duration` | number | 否 | 单帧播放时长（ms），设置后覆盖全局 duration |

### 受限 API

| API | 最低版本 | 说明 |
|-----|---------|------|
| `monitorInvisibleArea` | API 17+ | 可见性自动停播控制 |

### 已废弃

| API | 废弃版本 | 说明 |
|-----|---------|------|
| `preDecode` | API 9 | 预解码图片数量，无替代接口 |

## 核心调用方式

### Resource 帧动画

```typescript
ImageAnimator()
  .images([
    { src: $r('app.media.frame1') },
    { src: $r('app.media.frame2') },
    { src: $r('app.media.frame3') },
    { src: $r('app.media.frame4') }
  ])
  .duration(2000)
  .state(AnimationStatus.Running)
  .reverse(false)
  .fillMode(FillMode.None)
  .iterations(-1)
  .fixedSize(true)
  .width(200)
  .height(200)
  .onStart(() => { /* 开始 */ })
  .onFinish(() => { /* 完成 */ })
```

### PixelMap 帧动画

```typescript
import { image } from '@kit.ImageKit'

// 在 aboutToAppear 中加载 PixelMap
this.images.push({ src: pixelMap1 })
this.images.push({ src: pixelMap2 })

ImageAnimator()
  .images(this.images)
  .duration(2000)
  .state(this.state)
```

### 单帧时长控制

```typescript
ImageAnimator()
  .images([
    { src: $r('app.media.frame1'), duration: 500 },  // 500ms
    { src: $r('app.media.frame2'), duration: 1000 }, // 1000ms
    { src: $r('app.media.frame3'), duration: 200 }   // 200ms
  ])
  // 全局 duration 在此情况下无效
```

### fixedSize 控制布局

```typescript
// fixedSize: true（默认）— 图片拉伸为组件大小
ImageAnimator().fixedSize(true).width(200).height(200)

// fixedSize: false — 使用每帧的 width/height/top/left 定位
ImageAnimator().fixedSize(false)
  .images([
    { src: $r('app.media.frame1'), width: 100, height: 100, top: 0, left: 0 },
    { src: $r('app.media.frame2'), width: 150, height: 150, top: 25, left: 25 }
  ])
  .width(200).height(200)
```

## 注意事项

- **images 不支持动态更新**：设置后不可修改数组内容，如需变化需重新渲染组件
- **duration 负数**：设置为负数时取默认值 1000ms
- **iterations 负数**：-1 表示无限循环，小于 -1 取默认值 1
- **duration 生效时机**：duration 的改变只会在下一次循环开始时生效
- **单帧 duration 优先**：当任一帧设置了单独 duration，全局 duration 无效
- **单帧 duration 不支持负数**：负数会导致图片在该帧长时间停留
- **子组件**：无
- **支持通用属性和通用事件**
