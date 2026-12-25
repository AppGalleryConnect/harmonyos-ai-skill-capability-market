# XComponent 开发经验

## 能力概述

XComponent 是 HarmonyOS 提供的自绘组件，用于图形绘制和媒体数据写入的 Surface 嵌入视图。支持 SURFACE、TEXTURE、COMPONENT 三种类型。**元服务从 API 12 开始支持核心功能**。

## API 兼容性清单

### 可用 API (元服务 API 12+)

| API | 说明 | 元服务支持 |
|-----|------|-----------|
| `XComponent(options: XComponentOptions)` | 推荐创建方式 | API 12+ |
| `XComponent(value: {id, type, libraryname?, controller?})` | 旧版创建方式 (API 10+) | API 12+ |
| `XComponentController` | 控制器 | API 12+ |
| `getXComponentSurfaceId()` | 获取 Surface ID | API 12+ |
| `getXComponentContext()` | 获取 Native Context | API 12+ |
| `setXComponentSurfaceRect(rect)` | 设置 Surface 显示区域 | API 12+ |
| `getXComponentSurfaceRect()` | 获取 Surface 显示区域 | API 12+ |
| `setXComponentSurfaceRotation(options)` | 设置旋转锁定 | API 12+ |
| `getXComponentSurfaceRotation()` | 获取旋转锁定设置 | API 12+ |
| `onLoad` 事件 | Surface 创建回调 | API 12+ |
| `onDestroy` 事件 | Surface 销毁回调 | API 12+ |
| `enableAnalyzer(enable)` | AI 图像分析开关 | API 12+ |
| `startImageAnalyzer(config)` | 启动 AI 分析 | API 12+ |
| `stopImageAnalyzer()` | 停止 AI 分析 | API 12+ |
| Controller 生命周期回调 | onSurfaceCreated/Changed/Destroyed | API 12+ |

### 可用 API (更高版本)

| API | 说明 | 元服务支持 |
|-----|------|-----------|
| `enableSecure(isSecure)` | 防截屏录屏 | API 13+ |

### 不可用 API (元服务当前版本)

| API | 说明 | 最低版本 | 降级方案 |
|------|------|----------|----------|
| `lockCanvas()` | 获取画布对象 | API 20+ | 使用 Canvas 组件或 NDK NativeWindow |
| `unlockCanvasAndPost(canvas)` | 提交绘制释放画布 | API 20+ | 同上 |
| `hdrBrightness(brightness)` | HDR 亮度调节 | API 20+ | 无替代, 系统默认处理 |
| `setXComponentSurfaceConfig(config)` | Surface 不透明设置 | API 22+ | 使用默认透明渲染 |
| `XComponent(params: NativeXComponentParameters)` | NDK 侧构造 | API 19+ | 使用 XComponentOptions (API 12+) |

## 核心调用方式

### 1. 基础 SURFACE 创建

```typescript
private xComponentController: XComponentController = new XComponentController()

XComponent({
  type: XComponentType.SURFACE,
  controller: this.xComponentController
})
  .width(300)
  .height(300)
  .backgroundColor('#000000')
  .onLoad(() => {
    const surfaceId = this.xComponentController.getXComponentSurfaceId()
    console.info(`SurfaceId: ${surfaceId}`)
  })
  .onDestroy(() => {
    console.info('Surface destroyed')
  })
```

**注意**: SURFACE 类型默认黑色背景；推荐在 `onLoad` 回调中获取 SurfaceId。

### 2. Controller 生命周期回调 (推荐)

```typescript
class MyController extends XComponentController {
  onSurfaceCreated(surfaceId: string): void {
    // Surface 创建, 可在此初始化绘制
  }
  onSurfaceChanged(surfaceId: string, rect: SurfaceRect): void {
    // Surface 大小变化
  }
  onSurfaceDestroyed(surfaceId: string): void {
    // Surface 销毁, 释放资源
  }
}
```

### 3. SurfaceRect 区域控制

```typescript
// 设置 Surface 显示区域 (px)
this.xComponentController.setXComponentSurfaceRect({
  surfaceWidth: 300,
  surfaceHeight: 300,
  offsetX: 0,
  offsetY: 0
})

// 获取当前 Rect
const rect = this.xComponentController.getXComponentSurfaceRect()
```

**注意**: `surfaceWidth`/`surfaceHeight` 最大 8192px，为 0 或负数时不生效。`offsetX`/`offsetY` 异常值时默认居中。

### 4. Surface 旋转锁定

```typescript
this.xComponentController.setXComponentSurfaceRotation({ lock: true })
const rotation = this.xComponentController.getXComponentSurfaceRotation()
```

**注意**: 仅 SURFACE 类型有效；仅屏幕旋转 90°（横竖屏切换）时生效；锁定后 Buffer 宽高需保持不变。

### 5. 旧版创建方式 (仍可用)

```typescript
XComponent({
  id: 'xcomponent1',
  type: XComponentType.SURFACE,
  libraryname: 'nativerender',  // 可选, 指定 Native so 库
  controller: this.xComponentController
})
```

此方式从 API 12 开始不再演进，推荐使用 `XComponentOptions` 版本。

## XComponentType 枚举

| 类型 | 说明 |
|------|------|
| `SURFACE` | 独立 Surface, 用于 EGL/OpenGLES 和媒体数据写入 |
| `TEXTURE` | 与组件树共享渲染上下文的 Surface |
| `COMPONENT` | 容器组件模式, 可在其中执行非 UI 逻辑 |

## SURFACE 类型属性限制

- **不支持**: `foregroundColor`, `obscured`, `pixelStretchEffect`
- **API 17 及之前**: 不支持动态属性设置、自定义绘制、背景设置(除 backgroundColor)、图像效果(除 shadow)、maskShape、foregroundEffect
- **API 18+**: 不支持 background、foregroundColor、animation、gesture、renderGroup 等一系列属性
- **renderFit 默认值**: `RESIZE_FILL` (SURFACE/TEXTURE 类型)

## 编译过程中的问题和解决方案

### 问题1: SURFACE 类型背景默认为黑色

**现象**: XComponent SURFACE 类型默认显示纯黑色区域。

**说明**: 这是预期行为。SURFACE 类型背景色设置为不透明的纯黑色。需要通过 NDK NativeWindow 或未来 lockCanvas API 进行实际绘制后才会有内容。

### 问题2: onLoad 中获取 SurfaceId 的时机

**说明**: 官方文档提示使用自定义组件节点创建 XComponent 时，`onLoad` 回调触发早于 `onSurfaceCreated`，在 `onLoad` 中调用 `getXComponentSurfaceId` 可能失败。建议在 `onSurfaceCreated` 回调中获取。

### 问题3: enableAnalyzer 依赖设备能力

**说明**: AI 图像分析功能依赖设备硬件支持。不支持的设备调用 `startImageAnalyzer` 会返回错误码 110001。代码中需做好错误处理。
