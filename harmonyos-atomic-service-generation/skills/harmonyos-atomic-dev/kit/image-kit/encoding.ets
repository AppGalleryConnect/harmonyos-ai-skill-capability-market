import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

/**
 * 图片编码场景演示
 * 元服务支持: ⚠️ 有限支持
 * 支持格式: JPEG、WebP、PNG
 * 限制: 不支持 createPixelMap 异步方法、不支持 packToFile、不支持 ImageFormat 枚举
 */

@ObservedV2
class ImageEncodingModel {
  @Trace encodedData: ArrayBuffer | null = null;
  @Trace fileSize: string = '';
  @Trace format: string = 'image/jpeg';
  @Trace quality: number = 90;
  @Trace savedPath: string = '';
  @Trace processing: boolean = false;
}

@Entry
@ComponentV2
struct ImageEncoding {
  @Local viewModel: ImageEncodingModel = new ImageEncodingModel();

  private context = getContext(this) as common.UIAbilityContext;

  // 格式选项
  private formatOptions: string[] = [
    'image/jpeg',
    'image/webp',
    'image/png'
  ];

  // 获取测试图片数据（最小 JPEG）
  private getTestImageData(): ArrayBuffer {
    // 最小 JPEG 文件头 + 数据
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
    return buffer;
  }

  // 编码为 ArrayBuffer（通过 ImageSource）
  async encodeToBuffer(): Promise<void> {
    try {
      this.viewModel.processing = true;

      // 通过 ImageSource 编码
      const imageData = this.getTestImageData();
      const imageSource = image.createImageSource(imageData);

      // 创建 ImagePacker
      const imagePacker = image.createImagePacker();

      // 设置编码参数（元服务中 format 使用字符串）
      const packOpts: image.PackingOption = {
        format: this.viewModel.format,
        quality: this.viewModel.quality
      };

      // 编码
      const data = await imagePacker.packToData(imageSource, packOpts);
      this.viewModel.encodedData = data;

      // 计算文件大小
      const sizeKB = (data.byteLength / 1024).toFixed(2);
      this.viewModel.fileSize = `${data.byteLength} 字节 (${sizeKB} KB)`;

      console.info(`[ImageEncoding] Encode success, size: ${sizeKB} KB`);
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[ImageEncoding] Encode failed: ${err.code}, ${err.message}`);
      this.viewModel.fileSize = `编码失败: ${err.message}`;
    } finally {
      this.viewModel.processing = false;
    }
  }

  // 编码并保存为文件（元服务不支持 packToFile，改用 packToData + 写文件）
  async encodeAndSave(): Promise<void> {
    try {
      this.viewModel.processing = true;
      this.viewModel.savedPath = '';

      const imageData = this.getTestImageData();
      const imageSource = image.createImageSource(imageData);

      const imagePacker = image.createImagePacker();

      // 设置编码参数（元服务中 format 使用字符串）
      const packOpts: image.PackingOption = {
        format: this.viewModel.format,
        quality: this.viewModel.quality
      };

      // 确定文件扩展名
      const extMap: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/webp': '.webp',
        'image/png': '.png'
      };
      const ext = extMap[this.viewModel.format] || '.jpg';
      const filePath = this.context.cacheDir + `/encoded_image${ext}`;

      // 编码到内存
      const data = await imagePacker.packToData(imageSource, packOpts);

      // 写入文件
      const file = fs.openSync(filePath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
      fs.writeSync(file.fd, data);
      fs.closeSync(file);

      this.viewModel.savedPath = filePath;

      // 获取文件大小
      const stat = fs.statSync(filePath);
      const sizeKB = (stat.size / 1024).toFixed(2);
      this.viewModel.fileSize = `${stat.size} 字节 (${sizeKB} KB)`;

      console.info(`[ImageEncoding] Encode and save success: ${filePath}`);
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[ImageEncoding] Encode and save failed: ${err.code}, ${err.message}`);
      this.viewModel.savedPath = '';
      this.viewModel.fileSize = `保存失败: ${err.message}`;
    } finally {
      this.viewModel.processing = false;
    }
  }

  // 批量编码不同质量
  async batchEncode(): Promise<void> {
    try {
      this.viewModel.processing = true;
      this.viewModel.fileSize = '';

      const imageData = this.getTestImageData();
      const imageSource = image.createImageSource(imageData);
      const imagePacker = image.createImagePacker();

      const qualities = [30, 60, 90];
      const sizes: string[] = [];

      for (const quality of qualities) {
        // 设置编码参数（元服务中 format 使用字符串）
        const packOpts: image.PackingOption = {
          format: this.viewModel.format,
          quality: quality
        };

        const data = await imagePacker.packToData(imageSource, packOpts);
        const sizeKB = (data.byteLength / 1024).toFixed(2);
        sizes.push(`质量 ${quality}%: ${sizeKB} KB`);
      }

      this.viewModel.fileSize = sizes.join('\n');

      console.info('[ImageEncoding] Batch encode success');
    } catch (error) {
      const err = error as BusinessError;
      console.error(`[ImageEncoding] Batch encode failed: ${err.code}, ${err.message}`);
      this.viewModel.fileSize = `批量编码失败: ${err.message}`;
    } finally {
      this.viewModel.processing = false;
    }
  }

  build() {
    Column() {
      // 标题
      Text('图片编码')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .width('100%')
        .padding(10)

      // 参数控制区
      Column() {
        Text('编码参数')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        Row() {
          Text('格式:')
            .fontSize(14)

          Select(this.formatOptions.map(f => ({ value: f } as SelectOption)))
            .selected(this.formatOptions.indexOf(this.viewModel.format))
            .onSelect((index: number) => {
              this.viewModel.format = this.formatOptions[index];
            })
        }
        .width('100%')
        .justifyContent(FlexAlign.SpaceBetween)
        .margin({ top: 8 })

        Column() {
          Row() {
            Text(`质量: ${this.viewModel.quality}%`)
              .fontSize(14)

            Text(`(0-100, ${this.viewModel.format === 'image/png' ? 'PNG忽略此参数' : '100最佳'})`)
              .fontSize(10)
              .fontColor('#999999')
          }

          Slider({
            value: this.viewModel.quality,
            min: 0,
            max: 100,
            step: 1,
            style: SliderStyle.OutSet
          })
            .showSteps(true)
            .margin({ top: 8 })
            .onChange((value: number) => {
              this.viewModel.quality = value;
            })
        }
        .width('100%')
        .margin({ top: 8 })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)
      .margin({ left: 10, right: 10, top: 8 })

      // 操作按钮
      Column() {
        Text('编码方式')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        Button('编码到 ArrayBuffer')
          .width('100%')
          .margin({ top: 8 })
          .enabled(!this.viewModel.processing)
          .onClick(() => {
            this.encodeToBuffer();
          })

        Button('编码并保存为文件')
          .width('100%')
          .margin({ top: 8 })
          .enabled(!this.viewModel.processing)
          .onClick(() => {
            this.encodeAndSave();
          })

        Button('批量编码不同质量')
          .width('100%')
          .margin({ top: 8 })
          .enabled(!this.viewModel.processing)
          .onClick(() => {
            this.batchEncode();
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#F5F5F5')
      .borderRadius(8)
      .margin({ left: 10, right: 10, top: 8 })

      // 结果展示区
      Column() {
        Text('编码结果')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .width('100%')

        if (this.viewModel.processing) {
          LoadingProgress()
            .width(50)
            .height(50)
            .margin({ top: 20, bottom: 20 })
        } else {
          if (this.viewModel.fileSize) {
            Text(this.viewModel.fileSize)
              .fontSize(12)
              .fontColor('#666666')
              .margin({ top: 10 })
              .width('100%')
          }

          if (this.viewModel.savedPath) {
            Text(`保存路径: ${this.viewModel.savedPath}`)
              .fontSize(11)
              .fontColor('#666666')
              .margin({ top: 5 })
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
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

        Text('• 支持图片编码，但有限制')
          .fontSize(12)
          .margin({ top: 4 })

        Text('• 支持格式: JPEG, WebP, PNG')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ❌ 不支持 packToFile()，需改用 packToData + 写文件')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ImageFormat 枚举受限，使用数字 (JPEG=0, WEBP=1, PNG=2)')
          .fontSize(12)
          .margin({ top: 2 })

        Text('• ❌ 不支持 release() 方法，资源自动释放')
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
}