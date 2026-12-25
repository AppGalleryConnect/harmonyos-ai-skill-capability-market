# 动画 (Animation) — 开发经验总结

## 能力概述

HarmonyOS ArkUI 提供多层次的动画体系：显式动画 (animateTo)、属性动画 (animation)、关键帧动画 (keyframeAnimateTo)、转场动画 (TransitionEffect)、共享元素转场 (geometryTransition)、弹簧曲线 (curves.springMotion)、路径动画 (motionPath)、粒子动画 (Particle) 等。

## 元服务兼容性

| API | 元服务起始版本 | 说明 |
|-----|---------------|------|
| `UIContext.animateTo()` | API 11+ | 显式动画（推荐替代全局 animateTo） |
| `animateTo()` 全局 | API 7+, API 18 废弃 | 已废弃，需改用 UIContext 版本 |
| `animateToImmediately()` | API 12+ | 显式动画立即下发(绕过vsync) |
| `.animation()` | 元服务可用 | 属性动画，属性变化自动过渡 |
| `UIContext.keyframeAnimateTo()` | API 12+ | 关键帧多段连续动画 |
| `.transition(TransitionEffect)` | API 10+ | 出现/消失转场动画 |
| `TransitionEffect.asymmetric()` | API 11+ | 非对称出现/消失转场 |
| `TransitionEffect.move(edge)` | API 11+ | 边缘滑入滑出转场 |
| `TransitionEffect.SLIDE_SWITCH` | API 10+ | 收缩滑入滑出转场 |
| `.geometryTransition(id)` | 元服务可用 | 共享元素转场 |
| `.motionPath(MotionPathOptions)` | API 11+ | 路径动画(SVG路径) |
| `curves.springMotion()` | API 11+ | 弹簧物理曲线(离手) |
| `curves.responsiveSpringMotion()` | API 11+ | 弹簧物理曲线(跟手) |
| `Particle` | API 11+ | 粒子动画 |
| `@AnimatableExtend` | 元服务可用 | 自定义可动画属性装饰器 |
| `PageTransitionEnter/Exit` | 不推荐 | 元服务中页面路由受限，不推荐使用 |

## 核心 API 用法

### 1. UIContext.animateTo — 显式动画

在闭包内改变属性值，系统自动产生过渡动画。

```typescript
@Local boxWidth: number = 100

Button('缩放')
  .onClick(() => {
    this.getUIContext()?.animateTo({
      duration: 1000,
      curve: Curve.EaseInOut,
      delay: 0,
      iterations: 1,
      playMode: PlayMode.Normal,
      onFinish: () => { /* 完成 */ }
    }, () => {
      this.boxWidth = this.boxWidth === 100 ? 200 : 100
    })
  })
```

**AnimateParam 参数：**
- `duration` — 动画持续时间(ms)，默认1000
- `tempo` — 播放速度，默认1.0
- `curve` — 动画曲线 (Curve 枚举或 ICurve)
- `delay` — 延迟时间(ms)
- `iterations` — 播放次数，-1 无限循环
- `playMode` — PlayMode.Normal/Reverse/Alternate
- `onFinish` — 完成回调

### 2. .animation() — 属性动画

在组件属性后链式调用，属性变化时自动产生动画过渡。

```typescript
@Local boxWidth: number = 80

Column()
  .width(this.boxWidth)
  .height(80)
  .backgroundColor('#4CAF50')
  .animation({ duration: 800, curve: Curve.EaseInOut })

Button('切换').onClick(() => {
  this.boxWidth = this.boxWidth === 80 ? 160 : 80
})
```

与 animateTo 的区别：animation 不需要闭包，属性变化时自动过渡；animateTo 更精确控制动画时序。

### 3. UIContext.keyframeAnimateTo — 关键帧动画

实现多段连续动画，每段可独立设置持续时间和曲线。

```typescript
this.getUIContext()?.keyframeAnimateTo({
  iterations: 1,
  onFinish: () => { /* 完成 */ }
}, [
  { duration: 500, curve: Curve.EaseOut, event: () => { this.scale = 1.5 } },
  { duration: 300, curve: Curve.EaseIn, event: () => { this.scale = 0.8 } },
  { duration: 500, curve: Curve.EaseOut, event: () => { this.scale = 1.0 } }
])
```

**KeyframeState 参数：**
- `duration` — 该段动画持续时间(ms)
- `curve` — 该段动画曲线
- `event` — 关键帧闭包，设置目标属性值

### 4. TransitionEffect — 出现/消失转场

组件挂载/卸载时的过渡动画，需配合 animateTo 触发。

```typescript
@Local isPresent: boolean = true

if (this.isPresent) {
  Column()
    .width(100).height(100)
    .backgroundColor('#E91E63')
    .transition(
      TransitionEffect.OPACITY
        .combine(TransitionEffect.scale({ x: 0, y: 0 }))
        .combine(TransitionEffect.rotate({ angle: 90 }))
        .animation({ duration: 600, curve: Curve.EaseInOut })
    )
}

Button('切换').onClick(() => {
  this.getUIContext()?.animateTo({ duration: 600 }, () => {
    this.isPresent = !this.isPresent
  })
})
```

**内置转场效果：**
- `TransitionEffect.OPACITY` — 透明度（默认）
- `TransitionEffect.SLIDE` — 滑动
- `TransitionEffect.SLIDE_SWITCH` — 收缩滑入滑出
- `TransitionEffect.translate({x/y})` — 平移
- `TransitionEffect.rotate({angle})` — 旋转
- `TransitionEffect.scale({x/y})` — 缩放
- `TransitionEffect.move(TransitionEdge)` — 边缘滑入滑出 (TOP/BOTTOM/START/END)
- `.combine(effect)` — 组合多个效果
- `.animation(AnimateParam)` — 设置动画参数
- `TransitionEffect.asymmetric(appear, disappear)` — 非对称出现/消失
- `transition(effect, onFinish)` — 转场完成回调 (API 12+)

### 5. geometryTransition — 共享元素转场

相同 id 的组件之间自动做位置和大小过渡动画。

```typescript
@Local isExpanded: boolean = false

if (!this.isExpanded) {
  Column().width(60).height(60)
    .geometryTransition('sharedIcon')
    .transition(TransitionEffect.OPACITY)
} else {
  Column().width('85%').height(180)
    .geometryTransition('sharedIcon')
    .transition(TransitionEffect.OPACITY)
}

Button('切换').onClick(() => {
  this.getUIContext()?.animateTo({ duration: 400, curve: Curve.FastOutSlowIn }, () => {
    this.isExpanded = !this.isExpanded
  })
})
```

### 6. curves.springMotion — 弹簧曲线

物理弹簧动画曲线，提供自然的弹性效果。

```typescript
import { curves } from '@kit.ArkUI'

// 离手弹簧 — 松手后回到目标位置
this.getUIContext()?.animateTo({
  curve: curves.springMotion(0.6, 0.8)
}, () => {
  this.scale = 1.5
})

// 跟手弹簧 — 手指移动时跟手
this.getUIContext()?.animateTo({
  curve: curves.responsiveSpringMotion(0.6, 0.8)
}, () => {
  this.posX = touchX
})
```

**参数：**
- `stiffness` (0.0~1.0) — 弹簧刚度，越大回弹越快
- `damping` (0.0~1.0) — 阻尼系数，越大振荡越少

也可配合 `.animation()` 使用：
```typescript
.animation({ curve: curves.springMotion(0.6, 0.8) })
```

### 7. motionPath — 路径动画

组件沿 SVG 路径字符串运动。关键：motionPath 只声明路径，**必须通过 `animateTo` 闭包内改变组件的实际位置才能触发动画**。

```typescript
@Local toggle: boolean = true

// 子组件声明 motionPath
Column() {
  Button('click me')
    .motionPath({
      path: 'Mstart.x start.y L280 40 L30 130 L280 220',
      from: 0.0,
      to: 1.0,
      rotatable: true
    })
    .onClick(() => {
      this.getUIContext()?.animateTo({ duration: 3000, curve: Curve.Linear }, () => {
        this.toggle = !this.toggle  // 闭包内改变 toggle
      })
    })
}
.alignItems(this.toggle ? HorizontalAlign.Start : HorizontalAlign.End)
// ↑ toggle 变化 → alignItems 变化 → 子组件位置变化 → motionPath 触发
```

**触发原理：** `animateTo` 闭包内改变 `toggle` → 父容器 `alignItems` 切换 → 子组件位置发生实际变化 → motionPath 沿定义的 SVG 路径插值运动。

**MotionPathOptions 参数：**
- `path` — SVG 路径字符串 (M/L/C/Q/A 等指令)，支持 start.x/start.y/end.x/end.y 占位符
- `from` — 路径起点 (0.0~1.0)，默认 0.0
- `to` — 路径终点 (0.0~1.0)，默认 1.0
- `rotatable` — 是否跟随路径方向旋转，默认 false

**SVG path 指令格式（motionPath 中常用）：**
- `M x y` — 移动到起点
- `L x y` — 直线到 (x,y)
- `Q cx cy x y` — 二次贝塞尔曲线，(cx,cy) 为控制点，(x,y) 为终点
- `C cx1 cy1 cx2 cy2 x y` — 三次贝塞尔曲线
- `A rx ry rotation large-arc sweep x y` — 弧线

**注意：** Q 指令需要完整的 4 个参数（控制点 cx,cy + 终点 x,y），不能与 L 混写在同一段。每段 Q 或 C 必须自成完整指令。

### 8. animateToImmediately — 显式动画立即下发

绕过 vsync 立即发送动画命令到渲染层，适用于主线程忙碌时仍需立即更新 UI 的场景。

```typescript
// 立即下发: 透明度动画马上执行
animateToImmediately({
  duration: 800,
  curve: Curve.EaseInOut,
  onFinish: () => { /* 完成 */ }
}, () => {
  this.boxOpacity = 1.0
})

// 可与普通 animateTo 组合: 立即下发 + 延迟执行
animateToImmediately({ duration: 800 }, () => {
  this.boxOpacity = 1.0
})
this.getUIContext()?.animateTo({ delay: 800, duration: 800 }, () => {
  this.boxWidth = 120
})
```

**注意：**
- 仅支持全局调用，无 UIContext 版本
- 仅支持属性动画，不支持帧动画
- 推荐优先使用 `animateTo`，仅在必要时使用此 API
- 可能因状态不完整导致渲染异常，需谨慎使用

## 编译问题与解决方案

### 1. 全局 animateTo 废弃警告

**警告：** `'animateTo' has been deprecated`

全局 `animateTo()` 在 API 18 废弃。必须使用 `this.getUIContext()?.animateTo()` 替代。在 `@ComponentV2` 中 `this.getUIContext()` 可直接调用。

### 2. animateToImmediately 无 UIContext 版本

`animateToImmediately` 只有全局函数版本，不支持 `this.getUIContext()?.animateToImmediately()` 调用。只能直接使用 `animateToImmediately(value, event)`。

### 3. motionPath SVG 路径中 Q 和 L 不能混写

**问题：** 弧线路径 `Q200 0 L200 120 Q200 240 end.x end.y` 不生效，动画不执行。

**原因：** SVG 的 Q（二次贝塞尔）指令格式为 `Q cx cy x y`，需要 4 个参数。将 Q 和 L 交叉拼接会导致路径解析失败，motionPath 静默失败不报错。

**正确写法：** 每个 Q 指令必须包含完整的控制点和终点，中间用空格分隔：
```typescript
// 错误：Q 和 L 混写
path: 'Mstart.x start.y Q200 0 L200 120 Q200 240 end.x end.y'

// 正确：两段独立的 Q 指令
path: 'Mstart.x start.y Q150 50 280 120 Q150 190 end.x end.y'
```

## 注意事项

1. **不要在 aboutToAppear/aboutToDisappear 中调用动画** — 可能产生异常效果，使用 onAppear 回调或事件触发替代
2. **ArkTS 卡片动画时长限制** — 最大 1000ms，超过会被截断
3. **属性动画 vs 转场动画** — 属性动画用于始终存在的组件；出现/消失场景使用转场动画
4. **性能优化** — 推荐用 scale 代替改变宽高，避免触发布局重计算
5. **弹簧曲线参数** — stiffness 越大弹簧越硬，damping 越大阻尼越大；典型值 stiffness=0.6, damping=0.8
6. **motionPath 触发方式** — motionPath 只声明路径，需配合 animateTo 在闭包内改变组件的实际位置（如父容器 Column.alignItems 切换）才能触发路径运动。不能使用 Stack.alignContent 切换方式
7. **animateToImmediately 使用时机** — 仅在主线程有耗时操作且需立即更新 UI 时使用，常规场景用 animateTo
