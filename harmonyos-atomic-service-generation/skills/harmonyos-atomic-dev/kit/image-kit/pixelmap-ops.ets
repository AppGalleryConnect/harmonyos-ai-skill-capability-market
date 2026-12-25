import { image } from '@kit.ImageKit';
import { BusinessError } from '@kit.BasicServicesKit';

/**
 * PixelMap 位图操作场景演示
 * 元服务支持: ⚠️ 有限支持
 * 主要操作: 读写像素、获取信息
 * 限制: 不支持 createPixelMapSync、scale/crop/rotate/flip 等操作受限
 */

@ObservedV2
class PixelMapOpsModel {
  @Trace originalPixelMap: image.PixelMap | null = null;
  @Trace modifiedPixelMap: image.PixelMap | null = null;
  @Trace imageInfo: string = '';
  @Trace pixelInfo: string = '';
  @Trace operation: string = 'brightness';
  @Trace operationValue: number = 50;
  @Trace processing: boolean = false;
}

@Entry
@ComponentV2
struct PixelMapOps {
  @Local viewModel: PixelMapOpsModel = new PixelMapOpsModel();

  // 操作选项
  private operationOptions: string[] = [
    'brightness', // 亮度调整
    'grayscale',   // 灰度化
    'invert'      // 反色
    // scale/crop/rotate/flip 在元服务中受限，暂时不支持
  ];

  // 创建测试 PixelMap（通过解码方式，不支持 createPixelMapSync）
  async createTestPixelMap(): Promise<void> {
    try {
      // 最小 JPEG 数据（1x1 红色像素）
      const jpegHex: number[] = [
        0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
        0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
        0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
        0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
        0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x2A,
        0x20, 0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37,
        0x29, 0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27, 0x39, 0x3D, 0x38,
        0x32, 0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00,
        0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00,
        0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x09, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05,
        0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x10, 0x00,
        0x02, 0x01, 0x03, 0x03, 0x02, 0x04, 0x03, 0x05, 0x05, 0x04, 0x04, 0x00,
        0x00, 0x01, 0x7D, 0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21,
        0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81,
        0x91, 0xA1, 0x08, 0x23, 0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0, 0x24,
        0x33, 0x62, 0x72, 0x82, 0x09, 0x0A, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x25,
        0x26, 0x27, 0x28, 0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A,
        0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x53, 0x54, 0x55, 0x56,
        0x57, 0x58, 0x59, 0x5A, 0x63, 0x00, 0x01, 0x11, 0x21, 0x31, 0x41, 0x51,
        0x61, 0x71, 0x81, 0x91, 0xA1, 0xB1, 0xC1, 0xD1, 0xE1, 0xF1, 0x00, 0x01,
        0x01, 0x03, 0x02, 0x04, 0x07, 0x05, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00, 0x00, 0xFF, 0xD9
      ];

      const buffer = new ArrayBuffer(jpegHex.length);
      const view = new Uint8Array(buffer);
      for (let i = 0; i < jpegHex.length; i++) {
        view[i] = jpegHex[i];
      }

      const imageSource = image.createImageSource(buffer);
      this.viewModel.originalPixelMap = await imageSource.createPixelMap({
        editable: true,
        desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
        desiredSize: { width: 300, height: 200 }
      });

      const info = this.viewModel.originalPixelMap.getImageInfoSync();
      this.viewModel.imageInfo =
        `尺寸: ${info.size.width}x${info.size.height}\n` +
          `像素格式: RGBA_8888\n` +
          `像素密度: ${this.viewModel.originalPixelMap.getDensity()}x\n` +
          `像素总数: ${this.viewModel.originalPixelMap.getPixelBytesNumber() / 4}`;

      console.info('[PixelMapOps] Create PixelMap success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[PixelMapOps] Create PixelMap failed: ${err.code}, ${err.message}`);
    }
  }

  // 初始化
  async init(): Promise<void> {
    await this.createTestPixelMap();
  }

  // 读取像素数据
  readPixels(): void {
    if (!this.viewModel.modifiedPixelMap) return;

    try {
      const buffer = new ArrayBuffer(this.viewModel.modifiedPixelMap.getPixelBytesNumber());
      this.viewModel.modifiedPixelMap.readPixelsToBuffer(buffer);

      const data = new Uint8Array(buffer);
      const sampleIndex = Math.floor(data.length / 2);
      this.viewModel.pixelInfo =
        `采样像素 (${sampleIndex}):\n` +
          `R: ${data[sampleIndex]}, G: ${data[sampleIndex + 1]}\n` +
          `B: ${data[sampleIndex + 2]}, A: ${data[sampleIndex + 3]}\n` +
          `行字节数: ${this.viewModel.modifiedPixelMap.getBytesNumberPerRow()}`;

      console.info('[PixelMapOps] Read pixels success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[PixelMapOps] Read pixels failed: ${err.code}, ${err.message}`);
    }
  }

  // 亮度调整（直接修改像素）
  async adjustBrightness(): Promise<void> {
    try {
      this.viewModel.processing = true;

      const original = this.viewModel.originalPixelMap!;
      const info = original.getImageInfoSync();

      const buffer = new ArrayBuffer(original.getPixelBytesNumber());
      await original.readPixelsToBuffer(buffer);

      const data = new Uint8Array(buffer);
      const brightness = (this.viewModel.operationValue - 50) * 2; // -100 到 100

      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.max(0, Math.min(255, data[i] + brightness));     // R
        data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + brightness)); // G
        data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + brightness)); // B
      }

      // 元服务不支持 createPixelMapSync，改用 ImageSource
      const imageSource = image.createImageSource(buffer);
      this.viewModel.modifiedPixelMap = await imageSource.createPixelMap({
        editable: true,
        desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
        desiredSize: info.size
      });

      this.readPixels();

      console.info('[PixelMapOps] Adjust brightness success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[PixelMapOps] Adjust brightness failed: ${err.code}, ${err.message}`);
    } finally {
      this.viewModel.processing = false;
    }
  }

  // 灰度化
  async convertToGrayscale(): Promise<void> {
    try {
      this.viewModel.processing = true;

      const original = this.viewModel.originalPixelMap!;
      const info = original.getImageInfoSync();

      const buffer = new ArrayBuffer(original.getPixelBytesNumber());
      await original.readPixelsToBuffer(buffer);

      const data = new Uint8Array(buffer);

      for (let i = 0; i < data.length; i += 4) {
        const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }

      const imageSource = image.createImageSource(buffer);
      this.viewModel.modifiedPixelMap = await imageSource.createPixelMap({
        editable: true,
        desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
        desiredSize: info.size
      });

      this.readPixels();

      console.info('[PixelMapOps] Grayscale success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[PixelMapOps] Grayscale failed: ${err.code}, ${err.message}`);
    } finally {
      this.viewModel.processing = false;
    }
  }

  // 反色
  async invertColors(): Promise<void> {
    try {
      this.viewModel.processing = true;

      const original = this.viewModel.originalPixelMap!;
      const info = original.getImageInfoSync();

      const buffer = new ArrayBuffer(original.getPixelBytesNumber());
      await original.readPixelsToBuffer(buffer);

      const data = new Uint8Array(buffer);

      for (let i = 0; i < data.length; i += 4) {
        data[i] = 255 - data[i];     // R
        data[i + 1] = 255 - data[i + 1]; // G
        data[i + 2] = 255 - data[i + 2]; // B
      }

      const imageSource = image.createImageSource(buffer);
      this.viewModel.modifiedPixelMap = await imageSource.createPixelMap({
        editable: true,
        desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
        desiredSize: info.size
      });

      this.readPixels();

      console.info('[PixelMapOps] Invert colors success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[PixelMapOps] Invert colors failed: ${err.code}, ${err.message}`);
    } finally {
      this.viewModel.processing = false;
    }
  }

  // 执行操作
  async executeOperation(): Promise<void> {
    switch (this.viewModel.operation) {
      case 'brightness':
        await this.adjustBrightness();
        break;
      case 'grayscale':
        await this.convertToGrayscale();
        break;
      case 'invert':
        await this.invertColors();
        break;
      default:
        break;
    }
  }

  // 获取参数描述
  getOperationLabel(): string {
    switch (this.viewModel.operation) {
      case 'brightness':
        return `亮度调整 (${this.viewModel.operationValue - 50 > 0 ? '+' : ''}${this.viewModel.operationValue - 50})`;
      case 'grayscale':
        return '灰度化';
      case 'invert':
        return '反色';
      default:
        return this.viewModel.operation;
    }
  }

  build() {
    Column() {
      // 标题
      Text('PixelMap 位图操作')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .width('100%')
        .padding(10)

      // 参数控制区
      Column() {
        Text('操作参数')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        Row() {
          Text('操作类型:')
            .fontSize(14)

          Select(this.operationOptions.map(op => ({ value: this.getOperationName(op) } as SelectOption)))
            .selected(this.operationOptions.indexOf(this.viewModel.operation))
            .onSelect((index: number) => {
              this.viewModel.operation = this.operationOptions[index];
            })
        }
        .width('100%')
        .justifyContent(FlexAlign.SpaceBetween)
        .margin({ top: 8 })

        if (this.viewModel.operation === 'brightness') {
          Column() {
            Row() {
              Text(`参数值: ${this.viewModel.operationValue}`)
                .fontSize(14)
            }

            Slider({
              value: this.viewModel.operationValue,
              min: 0,
              max: 100,
              step: 1,
              style: SliderStyle.OutSet
            })
              .showSteps(true)
              .margin({ top: 8 })
              .onChange((value: number) => {
                this.viewModel.operationValue = value;
              })
          }
          .width('100%')
          .margin({ top: 8 })
        }

        Button(this.getOperationLabel())
          .width('100%')
          .margin({ top: 12 })
          .enabled(!this.viewModel.processing)
          .onClick(() => {
            this.executeOperation();
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)
      .margin({ left: 10, right: 10, top: 8 })

      // 结果展示区
      Column() {
        Text('处理结果')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        Row() {
          Column() {
            Text('原图')
              .fontSize(12)
              .margin({ bottom: 4 })

            if (this.viewModel.originalPixelMap) {
              Image(this.viewModel.originalPixelMap)
                .width(130)
                .height(90)
                .objectFit(ImageFit.Contain)
                .border({ width: 1, color: '#CCCCCC' })
            }
          }

          Column() {
            Text('处理后')
              .fontSize(12)
              .margin({ bottom: 4 })

            if (this.viewModel.processing) {
              LoadingProgress()
                .width(50)
                .height(50)
                .margin({ top: 20, bottom: 20 })
            } else if (this.viewModel.modifiedPixelMap) {
              Image(this.viewModel.modifiedPixelMap)
                .width(130)
                .height(90)
                .objectFit(ImageFit.Contain)
                .border({ width: 1, color: '#CCCCCC' })
            } else {
              Text('未处理')
                .fontSize(12)
                .fontColor('#999999')
                .width(130)
                .height(90)
                .textAlign(TextAlign.Center)
            }
          }
        }
        .width('100%')
        .justifyContent(FlexAlign.SpaceEvenly)
        .margin({ top: 10 })

        if (this.viewModel.imageInfo) {
          Column() {
            Text('图片信息:')
              .fontSize(12)
              .margin({ top: 8, bottom: 4 })

            Text(this.viewModel.imageInfo)
              .fontSize(10)
              .fontColor('#666666')
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }

        if (this.viewModel.pixelInfo) {
          Column() {
            Text('像素数据:')
              .fontSize(12)
              .margin({ top: 8, bottom: 4 })

            Text(this.viewModel.pixelInfo)
              .fontSize(10)
              .fontColor('#666666')
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)
      .margin({ left: 10, right: 10, top: 8 })
      .layoutWeight(1)

      // API 说明区
      Column() {
        Text('API 说明 (元服务)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        Text('• 元服务支持部分 PixelMap 位图操作')
          .fontSize(12)
          .margin({ top: 4 })

        Text('• ✅ readPixelsToBuffer/readPixels: 读取像素数据')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ❌ 不支持 createPixelMapSync，需用 ImageSource')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ❌ 不支持 scale/crop/rotate/flip 操作')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ✅ getImageInfoSync/getDensity: 获取图片信息')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• 像素操作可通过解码→处理→编码实现')
          .fontSize(12)
          .margin({ top: 2 })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF9C4')
      .borderRadius(8)
      .margin({ left: 10, right: 10, top: 8, bottom: 8 })
    }
    .width('100%')
    .height('100%')
  }

  private getOperationName(op: string): string {
    const names: Record<string, string> = {
      'brightness': '亮度调整',
      'grayscale': '灰度化',
      'invert': '反色'
    };
    return names[op] || op;
  }

  async aboutToAppear(): Promise<void> {
    await this.init();
  }

  aboutToDisappear(): void {
    // 元服务不支持 release() 方法
    this.viewModel.originalPixelMap = null;
    this.viewModel.modifiedPixelMap = null;
  }
}