# Toubo (投播) 元服务开发经验文档

## 概述

投播 (AVCast) 是 HarmonyOS 提供的音视频跨设备投播能力，通过 Cast+ 协议或 DLNA 协议将媒体资源投放到远端设备。

## 可用 API 清单 (元服务 API 12+)

### 完全支持的基础 API

| API | 说明 | API 版本 |
|-----|------|----------|
| `AVCastPicker` | 投播设备选择器组件 | 12+ |
| `getAVCastController()` | 获取投播控制器 | 12+ |
| `getAVPlaybackState()` | 获取远端播放状态 | 12+ |
| `sendControlCommand()` | 发送控制命令 | 12+ |
| `prepare()` | 准备播放（加载和缓冲） | 12+ |
| `start()` | 开始播放 | 12+ |
| `getCurrentItem()` | 获取当前播放资源 | 12+ |
| `processMediaKeyResponse()` | 处理 DRM 许可证 | 12+ |
| `release()` | 释放控制器 | 12+ |
| `on('playbackStateChange')` | 播放状态变化 | 12+ |
| `off('playbackStateChange')` | 取消状态监听 | 12+ |
| `on('mediaItemChange')` | 播放内容变化 | 12+ |
| `off('mediaItemChange')` | 取消内容监听 | 12+ |
| `on('playNext')` | 下一首事件 | 12+ |
| `on('playPrevious')` | 上一首事件 | 12+ |
| `on('seekDone')` | 进度跳转完成 | 12+ |
| `on('error')` | 通用错误 | 12+ |
| `off('error')` | 取消错误监听 | 12+ |
| `on('keyRequest')` | DRM 密钥请求 | 12+ |
| `off('keyRequest')` | 取消密钥请求监听 | 12+ |

### 需要高版本 API 的功能

| API | 说明 | API 版本 |
|-----|------|----------|
| `getSupportedDecoders()` | 获取支持的解码方式 | 19+ |
| `getRecommendedResolutionLevel()` | 获取推荐分辨率 | 19+ |
| `getSupportedHdrCapabilities()` | 获取 HDR 能力 | 19+ |
| `getSupportedPlaySpeeds()` | 获取支持的倍速 | 19+ |
| `on('castControlGenericError')` | 控制通用错误 | 13+ |
| `off('castControlGenericError')` | 取消控制错误监听 | 13+ |
| `on('castControlIoError')` | IO 错误 | 13+ |
| `off('castControlIoError')` | 取消 IO 错误监听 | 13+ |
| `on('castControlParsingError')` | 解析错误 | 13+ |
| `off('castControlParsingError')` | 取消解析错误监听 | 13+ |
| `on('castControlDecodingError')` | 解码错误 | 13+ |
| `off('castControlDecodingError')` | 取消解码错误监听 | 13+ |
| `on('castControlAudioRendererError')` | 音频渲染错误 | 13+ |
| `off('castControlAudioRendererError')` | 取消渲染错误监听 | 13+ |
| `on('castControlDrmError')` | DRM 错误 | 13+ |
| `off('castControlDrmError')` | 取消 DRM 错误监听 | 13+ |

### 需要 API 20+ 的功能

| API | 说明 | API 版本 |
|-----|------|----------|
| `sendCustomData()` | 发送自定义数据 | 20+ |
| `on('customDataChange')` | 自定义数据变化 | 20+ |
| `off('customDataChange')` | 取消自定义数据监听 | 20+ |

### 元服务不支持的 API

| API | 原因 |
|-----|------|
| `AVCastPickerHelper` | 需要应用形态权限 |
| 长时任务申请 (backgroundTaskManager) | 需要应用形态权限 |

## 核心调用方式

### 1. 创建并激活 AVSession

```typescript
const session = await avSession.createAVSession(context, 'session_name', 'video')

// 必须设置 extras，告知系统支持投播
session.setExtras({
  requireAbilityList: ['url-cast']
})

// 设置元数据
const metadata: avSession.AVMetadata = {
  assetId: 'asset_001',
  title: '媒体标题',
  artist: '艺术家',
  filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM | avSession.ProtocolType.TYPE_DLNA,
  // DRM 资源需要设置 drmSchemes
  drmSchemes: ['3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c']
}
await session.setAVMetadata(metadata)

// 激活会话
await session.activate()
```

### 2. 使用 AVCastPicker 组件

```typescript
AVCastPicker({
  normalColor: Color.Red,
  activeColor: Color.Green,
  sessionType: 'video',
  onStateChange: (state: AVCastPickerState) => {
    if (state === AVCastPickerState.STATE_APPEARING) {
      // 面板显示中
    }
  }
})
.width(48)
.height(48)
```

### 3. 监听设备连接变化

```typescript
session.on('outputDeviceChange',
  (connectState: avSession.ConnectionState, device: avSession.OutputDeviceInfo) => {
    const currentDevice = device.devices?.[0]
    if (currentDevice?.castCategory === avSession.AVCastCategory.CATEGORY_REMOTE &&
        connectState === avSession.ConnectionState.STATE_CONNECTED) {
      // 设备连接成功
      const controller = await session.getAVCastController()
    }
  })
```

### 4. 播放控制

```typescript
// 播放
const playCommand: avSession.AVCastControlCommand = { command: 'play' }
await controller.sendControlCommand(playCommand)

// 暂停
const pauseCommand: avSession.AVCastControlCommand = { command: 'pause' }
await controller.sendControlCommand(pauseCommand)

// 调节音量
const volumeCommand: avSession.AVCastControlCommand = {
  command: 'setVolume',
  parameter: 0.5
}
await controller.sendControlCommand(volumeCommand)

// 进度跳转
const seekCommand: avSession.AVCastControlCommand = {
  command: 'seek',
  parameter: 30000
}
await controller.sendControlCommand(seekCommand)
```

### 5. 准备和播放媒体资源

```typescript
const playItem: avSession.AVQueueItem = {
  itemId: 0,
  description: {
    assetId: 'VIDEO-1',
    mediaUri: 'https://example.com/video.mp4',
    mediaType: 'VIDEO',
    startPosition: 0,
    duration: 100000,
    title: '视频标题',
    artist: '艺术家'
  }
}

// 准备播放（加载和缓冲，不触发真正的播放）
await controller.prepare(playItem)

// 启动播放
await controller.start(playItem)
```

### 6. 监听播放状态变化

```typescript
controller.on('playbackStateChange', 'all',
  (state: avSession.AVPlaybackState) => {
    // 播放状态
    console.info(`State: ${state.state}`)

    // 播放位置
    console.info(`Position: ${state.position?.elapsedTime}`)

    // 播放速度
    console.info(`Speed: ${state.speed}`)

    // 播放音量
    console.info(`Volume: ${state.volume}`)
  })
```

### 7. DRM 处理

```typescript
// 设置 DRM 元数据
const metadata: avSession.AVMetadata = {
  assetId: 'drm_001',
  title: 'DRM 视频',
  filter: avSession.ProtocolType.TYPE_CAST_PLUS_STREAM,
  drmSchemes: ['3d5e6d35-9b9a-41e8-b843-dd3c6e72c42c']  // ChinaDRM
}

// 注册密钥请求监听
controller.on('keyRequest', async (assetId: string, requestData: Uint8Array) => {
  // 从服务器获取许可证
  const licenseUrl = 'http://license.server.com/get'
  const licenseData = await fetchLicense(licenseUrl, requestData)

  // 处理许可证响应
  await controller.processMediaKeyResponse(assetId, licenseData)
})
```

## 编译问题与解决方案

### 问题 1: 项目需要升级

**现象**:
```
Configuration Error: The project structure and configuration need to be upgraded before use.
```

**原因**: 当前使用的 hvigor 版本与项目结构不匹配

**解决方案**: 使用 DevEco Studio 打开项目并按照提示升级项目结构

### 问题 2: AVCastPicker 组件未显示

**现象**: 界面上看不到投播选择器图标

**原因**: 未正确配置 AVSession 或未设置 `requireAbilityList`

**解决方案**:
```typescript
// 确保设置 extras
session.setExtras({
  requireAbilityList: ['url-cast']  // 必须设置
})

// 确保设置了有效的 AVMetadata
await session.setAVMetadata(metadata)

// 确保会话已激活
await session.activate()
```

### 问题 3: 控制器在设备断开后继续使用抛出异常

**现象**: 设备断开后调用控制器接口报错 6600109

**原因**: 设备断开后控制器失效

**解决方案**: 在 `outputDeviceChange` 断开时释放控制器
```typescript
session.on('outputDeviceChange', (state, device) => {
  if (state === avSession.ConnectionState.STATE_DISCONNECTED) {
    await controller?.release()
    controller = undefined
  }
})
```

## 使用限制

1. **设备限制**:
   - 本端设备: HarmonyOS 5.0.0+ 手机、平板
   - 远端设备: HarmonyOS 5.0.0+ 2in1、HarmonyOS 3.1.0+ 智慧屏、标准 DLNA 设备

2. **网络要求**: 双端设备需打开蓝牙和 WIFI，并保持网络可达

3. **必需配置**:
   - 必须设置 `setExtras({ requireAbilityList: ['url-cast'] })`
   - 必须正确设置 `AVMetadata`
   - 必须先创建并激活 `AVSession`

4. **生命周期管理**: 使用 AVCastPicker 期间需保证 avsession 对象不被销毁

5. **网络资源**: 网络媒体资源需申请 `ohos.permission.INTERNET` 权限

## Demo 场景清单

| 文件 | 场景描述 |
|------|----------|
| `toubo-cast-picker.ets` | 投播设备选择器组件使用 |
| `toubo-cast-controller.ets` | 投播控制器播放控制 |
| `toubo-device-change.ets` | 设备连接状态监听 |
| `toubo-playback-state.ets` | 播放状态监听 |
| `toubo-prepare-start.ets` | 资源准备与播放 |
| `toubo-drm-handling.ets` | DRM 资源处理 |
| `toubo-error-handling.ets` | 错误处理与监听 |

## 参考资料

- 官方文档: [投播开发指导](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides-V5/av-session-V5/av-session-instructions-V5/avsession-cast-V5.md)
- AVCastPicker API: [@kit.AVSessionKit](https://developer.huawei.com/consumer/cn/doc/harmonyos-references-V5/ts-api-AVSessionKit-V5/avsession-avcastpicker-V5.md)
- AVCastController API: [投播控制器接口](https://developer.huawei.com/consumer/cn/doc/harmonyos-references-V5/ts-api-AVSessionKit-V5/avsession-avcastcontroller-V5.md)
