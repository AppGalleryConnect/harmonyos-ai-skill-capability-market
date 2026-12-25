# Media Library Kit 元服务开发经验

## 概述

Media Library Kit 是 HarmonyOS 提供的媒体文件管理服务，为元服务提供了安全、便捷的媒体文件访问能力。元服务可通过组件和选择器安全地访问用户媒体库，无需申请额外权限。

## 可用/不可用 API 清单

### 元服务支持的 API

| API | 支持情况 | 说明 |
|-----|---------|------|
| PhotoViewPicker.select() | ✓ 支持 | 拉起系统图库选择图片/视频，无需权限 |
| PhotoPickerComponent | ✓ 支持 | 内嵌式图片选择器，提供丰富交互 |
| RecentPhotoComponent | ✓ 支持 | 最近图片组件，快速访问最新资源 |
| PickerController | ✓ 支持 | 控制PhotoPickerComponent行为 |

### 元服务受限/不支持的 API

| API | 支持情况 | 原因 |
|-----|---------|------|
| photoAccessHelper.getAssets() | 受限 | 元服务无法直接遍历媒体库资源 |
| photoAccessHelper.createAlbum() | 不支持 | 相册管理属于受限开放能力 |
| photoAccessHelper.getAlbums() | 不支持 | 相册管理属于受限开放能力 |
| AlbumPickerComponent | 不支持 | 相册选择需要受限开放能力 |
| MovingPhotoView | 受限 | 动态照片播放功能有限制 |
| MediaAssetManager | 受限 | 无法直接请求媒体资源数据 |
| 推荐图片功能 | 受限 | 依赖系统图片分析，元服务受限 |
| requestPhotoUrisReadPermission | 不适用 | 设备升级权限继承功能对元服务不适用 |

## 各场景核心调用方式和参数说明

### 场景 1: PhotoViewPicker 选择媒体资源

**导入模块:**
```typescript
import photoAccessHelper from '@ohos.file.photoAccessHelper'
import { fileIo as fs } from '@kit.CoreFileKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
```

**核心调用:**
```typescript
let photoSelectOptions = new photoAccessHelper.PhotoSelectOptions()
photoSelectOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE
photoSelectOptions.maxSelectNumber = 5

let photoViewPicker = new photoAccessHelper.PhotoViewPicker()
let result = await photoViewPicker.select(photoSelectOptions)
// result.photoUris 包含选择的文件 URI
```

**参数说明:**
- `MIMEType`: 媒体文件类型（IMAGE_TYPE、VIDEO_TYPE、IMAGE_VIDEO_TYPE、MOVING_PHOTO_IMAGE_TYPE）
- `maxSelectNumber`: 最大选择数量（1-9）
- 返回的 URI 仅具有只读权限
- 不能在回调中直接使用 URI 打开文件，需保存为全局变量

**读取文件:**
```typescript
let file = fs.openSync(uri, fs.OpenMode.READ_ONLY)
let buffer = new ArrayBuffer(4096)
let readLen = fs.readSync(file.fd, buffer)
fs.closeSync(file)
```

### 场景 2: PhotoPickerComponent 内嵌式选择器

**导入模块:**
```typescript
import {
  PhotoPickerComponent,
  PickerController,
  PickerOptions,
  BaseItemInfo,
  ItemInfo,
  PhotoBrowserInfo,
  ItemType,
  ClickType,
  PhotoBrowserRange,
  ReminderMode,
  photoAccessHelper
} from '@kit.MediaLibraryKit'
```

**核心调用:**
```typescript
// 创建配置
private pickerOptions: PickerOptions = new PickerOptions()
this.pickerOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE
this.pickerOptions.maxSelectNumber = 5
this.pickerOptions.maxSelectedReminderMode = ReminderMode.TOAST
this.pickerOptions.isSearchSupported = true
this.pickerOptions.isPhotoTakingSupported = true

// 创建控制器
private pickerController: PickerController = new PickerController()

// 使用组件
PhotoPickerComponent({
  pickerOptions: this.pickerOptions,
  onItemClicked: (itemInfo: ItemInfo, clickType: ClickType): boolean =>
    this.onItemClicked(itemInfo, clickType),
  onEnterPhotoBrowser: (photoBrowserInfo: PhotoBrowserInfo): boolean =>
    this.onEnterPhotoBrowser(photoBrowserInfo),
  onExitPhotoBrowser: (photoBrowserInfo: PhotoBrowserInfo): boolean =>
    this.onExitPhotoBrowser(photoBrowserInfo),
  onPickerControllerReady: (): void => this.onPickerControllerReady(),
  onPhotoBrowserChanged: (browserItemInfo: BaseItemInfo): boolean =>
    this.onPhotoBrowserChanged(browserItemInfo),
  pickerController: this.pickerController,
})
```

**参数说明:**
- `MIMEType`: 支持的媒体类型
- `maxSelectNumber`: 最大选择数量
- `maxSelectedReminderMode`: 超出限制时的提示模式（TOAST）
- `isSearchSupported`: 是否显示搜索框
- `isPhotoTakingSupported`: 是否显示拍照按钮
- `preselectedUris`: 预选中的 URI 数组

**回调函数:**
- `onItemClicked`: 资源点击回调，返回 true 确认选择
- `onEnterPhotoBrowser`: 进入大图浏览模式
- `onExitPhotoBrowser`: 退出大图浏览模式
- `onPickerControllerReady`: 控制器就绪回调
- `onPhotoBrowserChanged`: 大图滑动切换回调

**PickerController 核心接口:**
```typescript
// 设置大图浏览项
pickerController.setPhotoBrowserItem(uri, PhotoBrowserRange.ALL)
// PhotoBrowserRange: ALL（全部） / SELECTED_ONLY（仅已选）
```

### 场景 3: RecentPhotoComponent 最近图片组件

**导入模块:**
```typescript
import {
  RecentPhotoComponent,
  RecentPhotoOptions,
  PhotoSource,
  photoAccessHelper,
  BaseItemInfo
} from '@kit.MediaLibraryKit'
```

**核心调用:**
```typescript
private recentPhotoOptions: RecentPhotoOptions = new RecentPhotoOptions()
this.recentPhotoOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE
this.recentPhotoOptions.period = 0  // 0表示全部时间
this.recentPhotoOptions.photoSource = PhotoSource.ALL

RecentPhotoComponent({
  recentPhotoOptions: this.recentPhotoOptions,
  onRecentPhotoClick: (recentPhotoInfo: BaseItemInfo): boolean => {
    // 返回true时才能获取uri的权限
    this.recentPhotoUri = recentPhotoInfo.uri || ''
    return true
  },
  onRecentPhotoCheckResult: (recentPhotoExists: boolean): void => {
    // 检查是否存在最近资源
    this.recentPhotoExists = recentPhotoExists
  },
})
```

**参数说明:**
- `MIMEType`: 数据类型（IMAGE_VIDEO_TYPE、IMAGE_TYPE、VIDEO_TYPE、MOVING_PHOTO_IMAGE_TYPE）
- `period`: 时间范围（秒），0表示所有时间
- `photoSource`: 资源来源（ALL、CAMERA、SCREENSHOT）

**PhotoSource 枚举:**
- `PhotoSource.ALL`: 所有来源
- `PhotoSource.CAMERA`: 相机来源
- `PhotoSource.SCREENSHOT`: 截图来源

## 编译过程中遇到的问题和解决方案

### 问题 1: PhotoPickerComponent 和 RecentPhotoComponent 误解

**初始错误理解:**
- 认为 PhotoPickerComponent 和 RecentPhotoComponent 在元服务中不支持
- 将这两个场景编写为"不支持"模式

**解决方案:**
- 确认这两个组件在元服务中完全支持
- 重新编写完整的 demo 文件，包含完整的功能实现
- 通过 @kit.MediaLibraryKit 导入使用

### 问题 2: 语法错误 - 属性调用格式问题

**错误信息:**
```
Error Message: ',' expected
Error Message: Unterminated string literal
```

**原因:**
在书写 Row 组件的 Text 属性时，出现了格式错误

**解决方案:**
- 确保每个 Text 组件的属性链式调用正确
- 重新编写文件确保格式正确

## 降级处理策略

### 策略 1: 媒体库访问

**不支持:**
- `photoAccessHelper.getAssets()` 直接遍历媒体库
- `photoAccessHelper.createAlbum()` 创建相册
- `photoAccessHelper.getAlbums()` 获取相册列表
- `MediaAssetManager` 管理媒体资源

**替代方案:**
- 使用 `PhotoViewPicker.select()` 拉起系统图库选择
- 使用 `PhotoPickerComponent` 内嵌式选择
- 通过用户授权的方式获取资源访问
- 使用文件系统 API 读取获取到的 URI

### 策略 2: 相册管理

**不支持:**
- `AlbumPickerComponent` 相册选择组件
- 相册的创建、修改、删除操作

**说明:**
相册管理属于受限开放能力，需要：
1. 申请 'ohos.permission.WRITE_IMAGEVIDEO' 权限
2. 申请受限开放能力
3. 通过华为开发者平台审核

**替代方案:**
- 使用 PhotoPickerComponent 让用户选择资源
- 在应用内维护自己的资源分组

### 策略 3: 动态照片

**受限:**
- `MovingPhotoView` 动态照片播放组件
- 视频时长不能超过10秒
- 同时开启AVPlayer不建议超过3个

**替代方案:**
- 使用 `Image` 组件展示静态图片
- 使用 `Video` 组件播放视频
- 分离图片和视频资源处理

### 策略 4: 推荐图片

**受限:**
- `RecommendationType` 特定类型推荐
- `textContextInfo` 文本上下文推荐

**说明:**
推荐图片依赖于系统图片分析：
- 需要设备灭屏充电时系统自动分析图片
- 图片带有地理位置信息时需要联网解析

**替代方案:**
- 提供清晰的分类引导用户选择
- 使用搜索功能帮助用户查找
- 保存用户历史选择记录

## 注意事项

1. **权限管理**: 使用 Picker 组件访问媒体文件无需申请额外权限
2. **URI 使用**: 返回的 URI 为只读，需通过 fs.openSync() 获取文件描述符
3. **回调处理**: 不能在 picker 回调中直接使用 URI，需保存为全局变量
4. **PhotoPickerComponent**: 是元服务中功能最丰富的媒体选择组件，推荐使用
5. **RecentPhotoComponent**: 适合快速访问用户最近拍摄的图片，无需权限
6. **PickerController**: 用于控制 PhotoPickerComponent 的大图浏览行为
7. **设备兼容性**: 部分高级 API（如相册管理）需要申请受限开放能力

## 开发建议

### 选择合适的组件

1. **简单场景**: 使用 `PhotoViewPicker.select()` 快速实现
2. **自定义交互**: 使用 `PhotoPickerComponent` 实现内嵌式选择器
3. **快速访问**: 使用 `RecentPhotoComponent` 获取最近图片
4. **批量处理**: 结合 `PhotoPickerComponent` 和 `PickerController` 实现批量选择和预览

### 性能优化

1. **合理设置最大选择数量**: 避免一次性选择过多资源
2. **使用预览功能**: 通过 `PickerController` 控制大图预览
3. **及时释放资源**: 处理完 URI 后及时关闭文件描述符
4. **避免频繁更新**: 减少对 `preselectedUris` 的频繁更新

## 总结

在元服务中使用 Media Library Kit 时，主要有三种方式访问媒体资源：

1. **PhotoViewPicker**: 基础的拉起式选择器，最简单直接
2. **PhotoPickerComponent**: 内嵌式选择器，功能最丰富，可自定义交互
3. **RecentPhotoComponent**: 快速访问最近图片，适合特定场景

这三种方式都无需申请额外权限，是元服务访问媒体库的首选方案。对于更高级的功能（如相册管理、动态照片、推荐图片），需要根据实际需求和平台限制进行适配。