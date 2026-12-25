# Image Kit 元服务开发经验

## 概述

Image Kit 提供图片编解码、图片处理、码图生成与识别能力。元服务对 Image Kit 的支持存在一定限制，本文档总结开发过程中的经验和注意事项。

## 元服务兼容性清单

### ✅ 完整支持的 API

| API | 说明 | 备注 |
|-----|------|------|
| `image.createImageSource()` | 创建 ImageSource 对象 | 支持多种数据源 |
| `ImageSource.createPixelMap()` | 解码图片获取 PixelMap | 支持多种解码参数 |
| `ImageSource.getImageInfo()` | 获取图片信息 | 异步和同步版本均可用 |
| `image.createImagePacker()` | 创建 ImagePacker 对象 | 用于图片编码 |
| `ImagePacker.packToData()` | 编码到 ArrayBuffer | 支持多种格式 |
| `PixelMap.readPixelsToBuffer()` | 读取像素数据 | 支持批量读取 |
| `PixelMap.writeBufferToPixels()` | 写入像素数据 | 支持批量写入 |
| `PixelMap.getImageInfoSync()` | 获取图片信息 | 同步方法可用 |
| `PixelMap.getDensity()` | 获取像素密度 | 获取图片 DPI |
| `PixelMap.getBytesNumberPerRow()` | 获取行字节数 | 像素数据处理 |

### ⚠️ 部分支持或受限的 API

| API | 限制说明 | 降级方案 |
|-----|---------|---------|
| `ImagePacker.packToFile()` | 不支持，无法直接编码到文件 | 使用 `packToData()` + `fs.writeSync()` |
| `PixelMap.createPixelMapSync()` | 不支持同步创建 | 使用 `ImageSource.createPixelMap()` 异步方式 |
| `image.PixelMapFormat.ARGB_8888` | 不支持此格式 | 使用 `RGBA_8888` 代替 |
| `PixelMap.scale()` | 返回类型受限，操作受限 | 通过解码→处理→编码实现 |
| `PixelMap.crop()` | 返回类型受限，操作受限 | 通过解码→处理→编码实现 |
| `PixelMap.rotate()` | 返回类型受限，操作受限 | 通过解码→处理→编码实现 |
| `PixelMap.flip()` | 返回类型受限，操作受限 | 通过解码→处理→编码实现 |
| `image.ScaleMode.LANCZOS3` | 枚举值不支持 | 改用其他缩放模式 |

### ❌ 不支持的 API

| API | 原因 | 影响 |
|-----|------|------|
| `release()` 方法 | 元服务自动管理资源 | 无需手动释放 |
| `ImageReceiver` | 元服务场景需求少 | 使用 CameraPicker 替代 |
| `Native C API` | 元服务仅支持 ArkTS | 无法使用底层 C 接口 |
| `PixelMap.setDensity()` | 方法不存在 | 无法设置像素密度 |

## 支持的图片格式

### 解码支持

元服务支持解码以下格式的图片文件：
- JPEG
- PNG
- GIF
- WebP
- BMP
- SVG
- ICO
- DNG
- HEIF

### 编码支持

元服务支持编码为以下格式：
- JPEG
- WebP
- PNG

## 核心调用方式和参数说明

### 图片解码

```typescript
import { image } from '@kit.ImageKit';

// 1. 从 ArrayBuffer 创建 ImageSource
const imageSource = image.createImageSource(buffer);

// 2. 设置解码参数
const decodingOptions: image.DecodingOptions = {
  editable: true,
  desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
  desiredSize: { width: 100, height: 100 }
};

// 3. 解码获取 PixelMap
const pixelMap = await imageSource.createPixelMap(decodingOptions);

// 4. 获取图片信息
const imageInfo = pixelMap.getImageInfoSync();

// 注意：元服务不支持 imageSource.release()
// 资源会自动释放
```

### 图片编码

```typescript
import { image } from '@kit.ImageKit';

// 1. 创建 ImagePacker
const imagePacker = image.createImagePacker();

// 2. 设置编码参数
// 元服务中 format 使用字符串而非枚举
const packOpts: image.PackingOption = {
  format: 'image/jpeg',  // 或 'image/webp', 'image/png'
  quality: 90  // 0-100，PNG 忽略此参数
};

// 3. 编码到内存
const data = await imagePacker.packToData(imageSource, packOpts);

// 4. 如需保存到文件，手动写入
const file = fs.openSync(filePath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
fs.writeSync(file.fd, data);
fs.closeSync(file);

// 注意：元服务不支持 packToFile() 和 release()
```

### 像素数据操作

```typescript
import { image } from '@kit.ImageKit';

// 读取像素数据
const buffer = new ArrayBuffer(pixelMap.getPixelBytesNumber());
await pixelMap.readPixelsToBuffer(buffer);
const data = new Uint8Array(buffer);

// 修改像素数据
for (let i = 0; i < data.length; i += 4) {
  data[i] = 255;     // R
  data[i + 1] = 0;   // G
  data[i + 2] = 0;   // B
  data[i + 3] = 255; // A
}

// 创建新 PixelMap（通过 ImageSource）
const imageSource = image.createImageSource(buffer);
const newPixelMap = await imageSource.createPixelMap({
  editable: true,
  desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
  desiredSize: { width, height }
});

// 注意：元服务不支持 createPixelMapSync()
```

## 编译过程中遇到的问题和解决方案

### 问题 1：release() 方法不支持

**错误信息：** `'release' can't support atomicservice application`

**原因：** 元服务采用自动资源管理机制，不支持手动释放资源。

**解决方案：** 删除所有 `release()` 调用，依赖系统自动释放资源。

```typescript
// 错误写法
imageSource.release();
pixelMap.release();

// 正确写法
// 资源自动释放，无需手动调用
```

### 问题 2：createPixelMapSync() 不支持

**错误信息：** `'createPixelMapSync' can't support atomicservice application`

**原因：** 元服务不支持同步创建 PixelMap 的方法。

**解决方案：** 使用异步方式或通过 ImageSource 创建。

```typescript
// 错误写法
const pixelMap = image.createPixelMapSync(buffer, options);

// 正确写法
const imageSource = image.createImageSource(buffer);
const pixelMap = await imageSource.createPixelMap(options);
```

### 问题 3：ARGB_8888 格式不支持

**错误信息：** `'ARGB_8888' can't support atomicservice application`

**原因：** 元服务不支持 ARGB_8888 像素格式。

**解决方案：** 使用 RGBA_8888 代替，代码中移除 ARGB_8888 的引用。

```typescript
// 错误写法
const format = image.PixelMapFormat.ARGB_8888;

// 正确写法
const format = image.PixelMapFormat.RGBA_8888;
```

### 问题 4：packToFile() 不支持

**错误信息：** `'packToFile' can't support atomicservice application`

**原因：** 元服务不支持直接编码到文件。

**解决方案：** 使用 `packToData()` 编码到内存，然后手动写入文件。

```typescript
// 错误写法
await imagePacker.packToFile(filePath, pixelMap, packOpts);

// 正确写法
const data = await imagePacker.packToData(pixelMap, packOpts);
const file = fs.openSync(filePath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
fs.writeSync(file.fd, data);
fs.closeSync(file);
```

### 问题 5：ImageFormat 枚举使用受限

**错误信息：** `'ImageFormat' can't support atomicservice application`

**原因：** 元服务中 ImageFormat 枚举的部分成员不支持。

**解决方案：** 使用字符串形式的格式名称。

```typescript
// 错误写法
const format: image.ImageFormat = image.ImageFormat.JPEG;

// 正确写法
const format = 'image/jpeg';
```

### 问题 6：PixelMap 变换操作返回类型问题

**错误信息：** `Type 'Promise<void>' is missing the following properties from type 'PixelMap'`

**原因：** 元服务中 scale/crop/rotate/flip 等方法的返回类型与标准 API 不同。

**解决方案：** 通过解码→像素处理→编码的方式实现图像变换，避免直接使用受限的变换方法。

### 问题 7：AlphaType 枚举值名称错误

**错误信息：** `Property 'IMAGE_ALPHA_TYPE_UNPREMUL' does not exist`

**原因：** 枚举值名称不正确，应去掉 `IMAGE_` 前缀。

**解决方案：** 使用正确的枚举值名称。

```typescript
// 错误写法
alphaType: image.AlphaType.IMAGE_ALPHA_TYPE_UNPREMUL

// 正确写法
alphaType: image.AlphaType.UNPREMUL
```

### 问题 8：Select 组件类型错误

**错误信息：** `Type 'string' is not assignable to type 'SelectOption'`

**原因：** Select 组件期望 `SelectOption[]` 类型数组。

**解决方案：** 将字符串数组映射为 `SelectOption` 类型。

```typescript
// 错误写法
Select(this.formatOptions)
  .value(this.viewModel.format)

// 正确写法
Select(this.formatOptions.map(f => ({ value: f } as SelectOption)))
  .selected(this.formatOptions.indexOf(this.viewModel.format))
```

## 降级处理策略

### 1. PixelMap 创建降级

当需要创建 PixelMap 时，如果 `createPixelMapSync()` 不可用：
- 降级到 `ImageSource.createPixelMap()` 异步方式
- 或先解码一张图片，通过解码结果获取 PixelMap

### 2. 图像变换降级

当 scale/crop/rotate/flip 等变换操作不可用时：
- 读取原始像素数据
- 直接操作像素数组实现变换效果
- 通过 ImageSource 重新创建 PixelMap

### 3. 编码保存降级

当 `packToFile()` 不可用时：
- 使用 `packToData()` 编码到内存
- 使用文件系统 API 手动写入文件

## 最佳实践

1. **使用异步 API**：优先使用异步 API，避免依赖同步方法。
2. **资源管理**：无需手动调用 `release()`，系统自动管理资源。
3. **格式选择**：解码时使用 RGBA_8888 等元服务支持的格式，避免使用 ARGB_8888。
4. **错误处理**：对所有图片操作使用 try-catch 捕获 `BusinessError`。
5. **测试兼容性**：在真机上测试，不同设备的格式支持可能不同。

## Demo 场景

已实现的 Image Kit 元服务 Demo 包括：
- `image-kit/decoding.ets` - 图片解码场景演示
- `image-kit/encoding.ets` - 图片编码场景演示（含限制说明）
- `image-kit/pixelmap-ops.ets` - PixelMap 位图操作场景演示（含限制说明）
- `image-kit/unsupported.ets` - 不支持功能说明汇总

所有 Demo 均使用 `@ComponentV2` 和 `@Local` 装饰器实现状态管理。