# Camera Kit 元服务开发经验

## API 兼容性清单

| API | 元服务支持 | 版本要求 | 说明 |
|-----|-----------|---------|------|
| `cameraPicker.pick()` | ✅ 支持 | API 12+ | 拉起系统相机拍照/录像 |
| `PickerMediaType.PHOTO` | ✅ 支持 | API 12+ | 拍照模式 |
| `PickerMediaType.VIDEO` | ✅ 支持 | API 12+ | 录像模式 |
| `PickerProfile.cameraPosition` | ✅ 支持 | API 12+ | 前置/后置相机选择 |
| `PickerProfile.saveUri` | ✅ 支持 | API 12+ | 自定义保存路径（沙箱文件URI） |
| `PickerProfile.videoDuration` | ✅ 支持 | API 12+ | 视频录制时长限制（秒，0为不限） |
| `PickerResult.resultCode` | ✅ 支持 | API 12+ | 结果码（0成功，-1失败） |
| `PickerResult.resultUri` | ✅ 支持 | API 12+ | 媒体文件URI |
| `PickerResult.mediaType` | ✅ 支持 | API 12+ | 返回的媒体类型（photo/video） |
| `camera.createCameraManager()` | ❌ 不支持 | - | 无法创建相机管理器 |
| `camera.createCaptureSession()` | ❌ 不支持 | - | 无法创建捕获会话 |
| `CameraInput` | ❌ 不支持 | - | 无法创建相机输入流 |
| `PreviewOutput` | ❌ 不支持 | - | 无法自定义取景界面 |
| `PhotoOutput` / `VideoOutput` | ❌ 不支持 | - | 无法控制输出参数 |

## 核心调用方式

### 1. 基础拍照

```typescript
import { cameraPicker } from '@kit.CameraKit'
import { camera } from '@kit.CameraKit'
import { common } from '@kit.AbilityKit'

// 仅拍照模式
let pickerProfile: cameraPicker.PickerProfile = {
  cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK
}

cameraPicker.pick(context, [cameraPicker.PickerMediaType.PHOTO], pickerProfile)
  .then((result: cameraPicker.PickerResult) => {
    if (result.resultCode === 0) {
      // result.resultUri 为照片 URI
    }
  })
```

### 2. 视频录制（带时长限制）

```typescript
// 限制录制时长为 30 秒
let pickerProfile: cameraPicker.PickerProfile = {
  cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK,
  videoDuration: 30
}

cameraPicker.pick(context, [cameraPicker.PickerMediaType.VIDEO], pickerProfile)
  .then((result: cameraPicker.PickerResult) => {
    // result.resultUri 为视频 URI
  })
```

### 3. 前后相机切换

```typescript
// 前置相机（自拍）
let pickerProfile: cameraPicker.PickerProfile = {
  cameraPosition: camera.CameraPosition.CAMERA_POSITION_FRONT
}

// 后置相机
pickerProfile = {
  cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK
}
```

### 4. 自定义保存路径

```typescript
import { fileIo, fileUri } from '@kit.CoreFileKit'

// 创建沙箱临时文件
let filePath = `${context.filesDir}/camera_${Date.now()}.tmp`
fileIo.createRandomAccessFileSync(filePath, fileIo.OpenMode.CREATE)
let saveUri = fileUri.getUriFromPath(filePath)

let pickerProfile: cameraPicker.PickerProfile = {
  cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK,
  saveUri: saveUri
}
```

### 5. 同时支持拍照和录像

```typescript
import { cameraPicker } from '@kit.CameraKit';
import { camera } from '@kit.CameraKit';
import { BusinessError } from '@kit.BasicServicesKit';

// 请在组件内获取context，确保this.getUIContext().getHostContext()返回结果为UIAbilityContext
async function cameraPick(context: Context) {
  try {
    let pickerProfile: cameraPicker.PickerProfile = {
      cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK
    };
    let pickerResult: cameraPicker.PickerResult = await cameraPicker.pick(context,
      [cameraPicker.PickerMediaType.PHOTO, cameraPicker.PickerMediaType.VIDEO], pickerProfile);
    // result.resultCode === 0 → 成功，result.resultUri → 文件路径
    console.info("the pick pickerResult is:" + JSON.stringify(pickerResult));
  } catch (error) {
    let err = error as BusinessError;
    console.error(`the pick call failed. error code: ${err.code}`);
  }
}
```

## 参数说明

### PickerProfile

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| cameraPosition | `CameraPosition` | 是 | `CAMERA_POSITION_FRONT` / `CAMERA_POSITION_BACK` |
| saveUri | `string` | 否 | 自定义保存 URI，为空则存入公共媒体库 |
| videoDuration | `number` | 否 | 录制最大时长（秒），0 为不限制 |

### PickerResult

| 参数 | 类型 | 说明 |
|------|------|------|
| resultCode | `number` | 成功返回 0，失败返回 -1 |
| resultUri | `string` | 媒体文件 URI |
| mediaType | `PickerMediaType` | `'photo'` 或 `'video'` |

## 编译问题与解决方案

### 1. getContext 废弃警告

**问题：** 使用 `getContext(this)` 时编译器警告已废弃

**解决方案：** 继续使用 `getContext(this)` 作为组件内获取 Context 的标准方式，警告不影响功能。新版本 API 可能需要使用 `this.getUIContext().getHostContext()`。

### 2. 沙箱文件权限

**问题：** `saveUri` 指向的文件必须是已存在且可写的

**解决方案：** 使用 `fileIo.createRandomAccessFileSync(path, fileIo.OpenMode.CREATE)` 预创建文件

```typescript
let filePath = `${context.filesDir}/temp.tmp`
fileIo.createRandomAccessFileSync(filePath, fileIo.OpenMode.CREATE)
let uri = fileUri.getUriFromPath(filePath)
```

### 3. 折叠设备行为

**问题：** 折叠设备在展开态启动相机 picker 后切换到折叠态，picker 被推至后台

**解决方案：** 无需特别处理，系统自动管理，重新进入应用时会恢复

## 降级处理策略

| 原应用功能 | 元服务替代方案 | 说明 |
|-----------|---------------|------|
| 自定义取景界面 | 使用系统相机界面 | cameraPicker 自带完整取景控件 |
| 实时滤镜 | 拍照后处理 | 无法预览滤镜效果，需拍摄后二次处理 |
| 连拍功能 | 多次调用 pick | 每次只能拍摄一张，需循环调用 |
| 视频截图 | Video 组件配合 | 拍摄后使用 Video 组件播放并截图 |
| 人脸检测 | Vision Kit | 相机本身不支持，但可使用 Vision Kit 识别图片 |

## 注意事项

1. **必须从 UIAbility 调用**：cameraPicker 必须在 UIAbility 界面中调用，否则无法启动
2. **无需相机权限**：使用系统相机界面，应用无需申请 `ohos.permission.CAMERA`（用户主动确认拍摄）
3. **saveUri 机制**：saveUri 为空时存入公共媒体库，为非空时保存到指定路径。具体行为：
   - saveUri 为空 → resultUri 为公共媒体路径（默认存入媒体库）
   - saveUri 有写权限 → resultUri 与 saveUri 相同（保存到沙箱）
   - saveUri 无写权限 → 无法获取 resultUri
   - 沙箱文件必须提前创建（`fileIo.createRandomAccessFileSync`），否则写入失败
   - 传入 saveUri 相当于给系统相机授权该文件的读写权限
4. **视频时长限制**：videoDuration 仅影响系统相机显示的倒计时，不影响已存在的视频文件
5. **resultUri 使用**：返回的 URI 可直接用于 Image/Video 组件展示