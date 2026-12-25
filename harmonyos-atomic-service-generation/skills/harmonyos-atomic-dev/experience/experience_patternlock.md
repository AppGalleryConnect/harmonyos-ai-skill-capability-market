# PatternLock 开发经验

## 可用 API 清单（元服务兼容性）

### 元服务 API 12+ 可用

| API | 类型 | 说明 |
|-----|------|------|
| `PatternLock(controller?)` | 组件 | 图案密码锁（3x3 九宫格） |
| `.sideLength(Length)` | 属性 | 宽高（相同值，默认 288vp） |
| `.circleRadius(Length)` | 属性 | 圆点半径（默认 6vp） |
| `.regularColor(ResourceColor)` | 属性 | 未选中圆点颜色（默认 '#ff182431'） |
| `.selectedColor(ResourceColor)` | 属性 | 选中圆点颜色 |
| `.activeColor(ResourceColor)` | 属性 | 激活圆点颜色（手指经过） |
| `.pathColor(ResourceColor)` | 属性 | 连线颜色（默认 '#33182431'） |
| `.pathStrokeWidth(Length)` | 属性 | 连线宽度（默认 12vp） |
| `.autoReset(boolean)` | 属性 | 输入完成后自动重置（默认 true） |
| `.onPatternComplete(callback)` | 事件 | 密码输入完成回调，参数 Array\<number\> |
| `.onDotConnect(callback)` | 事件 | 圆点被选中回调（API 11+） |
| `.backgroundColor(ResourceColor)` | 属性 | 背景颜色 |

### PatternLockController

| 方法 | 说明 |
|------|------|
| `reset()` | 重置组件状态 |
| `setChallengeResult(result)` | 设置验证结果（CORRECT=1 / WRONG=2） |

### 受限 API

| API | 最低版本 | 说明 |
|-----|---------|------|
| `activateCircleStyle` | API 12+ | 激活状态背景环样式 |
| `skipUnselectedPoint` | API 15+ | 自动选中未选中的圆点 |

## 核心调用方式

### 基本密码验证

```typescript
private controller: PatternLockController = new PatternLockController()

PatternLock(this.controller)
  .sideLength(250)
  .circleRadius(8)
  .regularColor('#CCCCCC')
  .selectedColor('#007DFF')
  .activeColor('#66AAFF')
  .pathColor('#33007DFF')
  .onPatternComplete((input: Array<number>) => {
    if (input.length < 4) {
      this.controller.setChallengeResult(PatternLockChallengeResult.WRONG)
    } else {
      this.controller.setChallengeResult(PatternLockChallengeResult.CORRECT)
    }
  })
```

## 注意事项

- **元服务 API 12+**：API 11 环境不可用，需使用 Canvas 自定义实现替代
- **圆点索引**：0-8 对应 3x3 九宫格，从左到右、从上到下
- **aspectRatio**：组件设置非1的宽高比时，九宫格仍绘制为正方形
- **子组件**：无
- **通用属性**：支持
