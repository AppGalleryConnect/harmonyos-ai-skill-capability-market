/*
 * Copyright (c) 2024 Huawei Device Co., Ltd.
 * Licensed under Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with License.
 * You may obtain a copy of License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See License for the specific language governing permissions and
 * limitations under License.
 */
import { cloudStorage } from '@kit.CloudFoundationKit';
import { BusinessError, request } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { common } from '@kit.AbilityKit';

interface OperationResult {
  success: boolean;
  code?: number;
  message: string;
  timestamp?: string;
  operation?: string;
  cloudPath?: string;
  localPath?: string;
  taskId?: string;
  downloadURL?: string;
  data?: Object;
  metadata?: Record<string, Object>;
  updated?: Record<string, Object>;
}

interface ListData {
  path: string;
  directories: Object[];
  files: Object[];
  count: Record<string, number>;
}

interface ErrorResult {
  success: boolean;
  code: number;
  message: string;
  timestamp: string;
}

interface UploadTaskResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  message: string;
  taskId: string;
}

interface DownloadTaskResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  localPath: string;
  message: string;
  taskId: string;
}

interface DeleteResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  message: string;
}

interface DownloadURLResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  downloadURL: string;
}

interface GetMetadataResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  metadata: Record<string, Object>;
}

interface SetMetadataResult {
  success: boolean;
  operation: string;
  cloudPath: string;
  updated: Record<string, Object>;
}

@Entry
@ComponentV2
struct CloudFoundationKitStorage {
  @Local bucketName: string = '';
  @Local operationType: string = 'upload';
  @Local cloudPath: string = 'demo/file.txt';
  @Local localPath: string = '';
  @Local downloadPath: string = 'downloaded_file.txt';
  @Local customMetadata: string = '';
  @Local result: string = '';
  @Local isLoading: boolean = false;
  @Local uploadProgress: number = 0;

  build() {
    Column() {
      // 标题
      Text('云存储操作')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 20 })

      // 参数控制区
      Column() {
        Text('存储桶名称(可选)')
          .fontSize(16)
          .margin({ bottom: 8 })
        TextInput({ placeholder: '留空使用默认桶' })
          .width('100%')
          .onChange(value => {
            this.bucketName = value;
          })

        Text('操作类型')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        Select([
          { value: 'upload' },
          { value: 'download' },
          { value: 'list' },
          { value: 'delete' },
          { value: 'getDownloadURL' },
          { value: 'getMetadata' },
          { value: 'setMetadata' }
        ])
          .width('100%')
          .selected(0)
          .onSelect((index: number) => {
            const types = ['upload', 'download', 'list', 'delete', 'getDownloadURL', 'getMetadata', 'setMetadata'];
            this.operationType = types[index];
          })

        if (this.operationType === 'upload') {
          Text('云侧路径')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'demo/file.txt' })
            .width('100%')
            .onChange(value => {
              this.cloudPath = value || 'demo/file.txt';
            })

          Text('自定义元数据(JSON)')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: '{"key1": "value1"}' })
            .width('100%')
            .onChange(value => {
              this.customMetadata = value;
            })
        } else if (this.operationType === 'download') {
          Text('云侧路径')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'demo/file.txt' })
            .width('100%')
            .onChange(value => {
              this.cloudPath = value || 'demo/file.txt';
            })

          Text('本地保存路径')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'downloaded_file.txt' })
            .width('100%')
            .onChange(value => {
              this.downloadPath = value || 'downloaded_file.txt';
            })
        } else if (this.operationType === 'delete' || this.operationType === 'getDownloadURL' || this.operationType === 'getMetadata') {
          Text('云侧路径')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'demo/file.txt' })
            .width('100%')
            .onChange(value => {
              this.cloudPath = value || 'demo/file.txt';
            })
        } else if (this.operationType === 'setMetadata') {
          Text('云侧路径')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'demo/file.txt' })
            .width('100%')
            .onChange(value => {
              this.cloudPath = value || 'demo/file.txt';
            })

          Text('自定义元数据(JSON)')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: '{"key1": "value1"}' })
            .width('100%')
            .onChange(value => {
              this.customMetadata = value;
            })
        }
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#f9f9f9')
      .borderRadius(8)
      .margin({ bottom: 20 })

      // 上传进度
      if (this.operationType === 'upload' && this.uploadProgress > 0) {
        Column() {
          Text('上传进度')
            .fontSize(16)
            .margin({ bottom: 8 })
          Progress({ value: this.uploadProgress, total: 100, type: ProgressType.Linear })
            .width('100%')
          Text(`${this.uploadProgress}%`)
            .fontSize(14)
            .margin({ top: 8 })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#f9f9f9')
        .borderRadius(8)
        .margin({ bottom: 20 })
      }

      // 操作按钮
      Button(this.isLoading ? '处理中...' : '执行操作')
        .width('90%')
        .height(48)
        .backgroundColor('#007DFF')
        .enabled(!this.isLoading)
        .onClick(() => {
          this.executeOperation();
        })
        .margin({ bottom: 20 })

      // 结果展示区
      if (this.result) {
        Column() {
          Text('操作结果')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)

          Scroll() {
            Text(this.result)
              .fontSize(14)
              .fontColor('#333')
              .backgroundColor('#f5f5f5')
              .padding(12)
              .borderRadius(4)
          }
          .width('100%')
          .height(200)
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#f9f9f9')
        .borderRadius(8)
        .margin({ bottom: 20 })
      }

      // API 说明区
      Column() {
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Bold)
          .margin({ bottom: 12 })

        Text('支持在元服务中使用')
          .fontSize(14)
          .fontColor('#666')
          .margin({ bottom: 8 })

        Text('• cloudStorage.bucket() - 初始化云存储实例')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• uploadFile/downloadFile - 上传/下载文件')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• list - 获取文件列表')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• deleteFile - 删除文件')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• getDownloadURL - 获取下载链接')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• getMetadata/setMetadata - 元数据操作')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• 需要网络权限：ohos.permission.INTERNET')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#fffbe6')
      .borderRadius(8)
    }
    .width('100%')
    .height('100%')
    .padding(20)
  }

  private async executeOperation() {
    this.isLoading = true;
    this.result = '';
    this.uploadProgress = 0;

    try {
      let bucket: cloudStorage.StorageBucket;
      if (this.bucketName) {
        bucket = cloudStorage.bucket(this.bucketName);
      } else {
        bucket = cloudStorage.bucket();
      }

      const context = getContext(this) as common.UIAbilityContext;

      switch (this.operationType) {
        case 'upload':
          await this.handleUpload(bucket, context);
          break;
        case 'download':
          await this.handleDownload(bucket, context);
          break;
        case 'list':
          await this.handleList(bucket);
          break;
        case 'delete':
          await this.handleDelete(bucket);
          break;
        case 'getDownloadURL':
          await this.handleGetDownloadURL(bucket);
          break;
        case 'getMetadata':
          await this.handleGetMetadata(bucket);
          break;
        case 'setMetadata':
          await this.handleSetMetadata(bucket);
          break;
      }
    } catch (err) {
      console.error('Cloud storage operation failed:', err);
      const error = err as BusinessError;
      const errResult: ErrorResult = {
        success: false,
        code: error.code,
        message: error.message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
    } finally {
      this.isLoading = false;
    }
  }

  private async handleUpload(bucket: cloudStorage.StorageBucket, context: common.UIAbilityContext) {
    // 创建测试文件
    const testFile = context.cacheDir + '/test_upload.txt';
    try {
      // 这里简化处理，实际应该创建真实文件
      hilog.info(0x0000, 'CloudStorage', `Upload file to ${this.cloudPath}`);
    } catch (e) {
      const failResult: ErrorResult = {
        success: false,
        code: 401,
        message: '无法创建测试文件',
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(failResult, null, 2);
      return;
    }

    let metadata: cloudStorage.MetadataUpdatable = {};
    if (this.customMetadata) {
      try {
        metadata = JSON.parse(this.customMetadata);
      } catch (e) {
        const metaErr: ErrorResult = {
          success: false,
          code: 401,
          message: '自定义元数据必须是有效的JSON格式',
          timestamp: new Date().toISOString()
        };
        this.result = JSON.stringify(metaErr, null, 2);
        return;
      }
    }

    let task: request.agent.Task;
    try {
      task = await bucket.uploadFile(context, {
        localPath: testFile,
        cloudPath: this.cloudPath,
        metadata: metadata
      });
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '上传失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    task.on('progress', (progress) => {
      this.uploadProgress = progress.processed;
      hilog.info(0x0000, 'CloudStorage', `Upload progress: ${progress.processed}%`);
    });

    task.on('completed', () => {
      hilog.info(0x0000, 'CloudStorage', 'Upload completed');
    });

    task.on('failed', (err) => {
      hilog.error(0x0000, 'CloudStorage', `Upload failed: ${JSON.stringify(err)}`);
    });

    const uploadResult: UploadTaskResult = {
      success: true,
      operation: 'upload',
      cloudPath: this.cloudPath,
      message: '上传任务已创建',
      taskId: task.tid
    };
    this.result = JSON.stringify(uploadResult, null, 2);
  }

  private async handleDownload(bucket: cloudStorage.StorageBucket, context: common.UIAbilityContext) {
    const localPath = context.cacheDir + '/' + this.downloadPath;

    let task: request.agent.Task;
    try {
      task = await bucket.downloadFile(context, {
        cloudPath: this.cloudPath,
        localPath: localPath
      });
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '下载失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    task.on('progress', (progress) => {
      this.uploadProgress = progress.processed;
      hilog.info(0x0000, 'CloudStorage', `Download progress: ${progress.processed}%`);
    });

    const dlResult: DownloadTaskResult = {
      success: true,
      operation: 'download',
      cloudPath: this.cloudPath,
      localPath: localPath,
      message: '下载任务已创建',
      taskId: task.tid
    };
    this.result = JSON.stringify(dlResult, null, 2);
  }

  private async handleList(bucket: cloudStorage.StorageBucket) {
    const listPath = this.cloudPath.substring(0, this.cloudPath.lastIndexOf('/')) || '';

    let result: cloudStorage.ListResults;
    try {
      result = await bucket.list(listPath);
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '获取列表失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    const countData: Record<string, number> = {
      'directories': result.directories.length,
      'files': result.files.length
    } as Record<string, number>;
    const listData: ListData = {
      path: listPath || '(根目录)',
      directories: result.directories as Object[],
      files: result.files as Object[],
      count: countData
    };
    const listResult: OperationResult = {
      success: true,
      message: '',
      operation: 'list',
      data: listData as Object
    };
    this.result = JSON.stringify(listResult, null, 2);
  }

  private async handleDelete(bucket: cloudStorage.StorageBucket) {
    try {
      await bucket.deleteFile(this.cloudPath);
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '删除失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    const delResult: DeleteResult = {
      success: true,
      operation: 'delete',
      cloudPath: this.cloudPath,
      message: '文件删除成功'
    };
    this.result = JSON.stringify(delResult, null, 2);
  }

  private async handleGetDownloadURL(bucket: cloudStorage.StorageBucket) {
    let url: string;
    try {
      url = await bucket.getDownloadURL(this.cloudPath);
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '获取下载链接失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    const urlResult: DownloadURLResult = {
      success: true,
      operation: 'getDownloadURL',
      cloudPath: this.cloudPath,
      downloadURL: url
    };
    this.result = JSON.stringify(urlResult, null, 2);
  }

  private async handleGetMetadata(bucket: cloudStorage.StorageBucket) {
    let metadata: cloudStorage.Metadata;
    try {
      metadata = await bucket.getMetadata(this.cloudPath);
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '获取元数据失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    const metaRecord: Record<string, Object> = {
      'name': metadata.name as Object,
      'size': metadata.size as Object,
      'createTime': (metadata.createTime?.toISOString() ?? '') as Object,
      'modifyTime': (metadata.modifyTime?.toISOString() ?? '') as Object,
      'contentType': (metadata.contentType ?? '') as Object,
      'sha256Hash': (metadata.sha256Hash ?? '') as Object
    } as Record<string, Object>;
    const getMetaResult: GetMetadataResult = {
      success: true,
      operation: 'getMetadata',
      cloudPath: this.cloudPath,
      metadata: metaRecord
    };
    this.result = JSON.stringify(getMetaResult, null, 2);
  }

  private async handleSetMetadata(bucket: cloudStorage.StorageBucket) {
    let metadata: cloudStorage.MetadataUpdatable = {};
    if (this.customMetadata) {
      try {
        metadata = JSON.parse(this.customMetadata);
      } catch (e) {
        const metaErr2: ErrorResult = {
          success: false,
          code: 401,
          message: '自定义元数据必须是有效的JSON格式',
          timestamp: new Date().toISOString()
        };
        this.result = JSON.stringify(metaErr2, null, 2);
        return;
      }
    }

    let setResult: cloudStorage.Metadata;
    try {
      setResult = await bucket.setMetadata(this.cloudPath, metadata);
    } catch (e) {
      const errResult: ErrorResult = {
        success: false,
        code: (e as BusinessError).code,
        message: '设置元数据失败: ' + (e as BusinessError).message,
        timestamp: new Date().toISOString()
      };
      this.result = JSON.stringify(errResult, null, 2);
      return;
    }

    const updatedRecord: Record<string, Object> = {
      'contentType': (setResult.contentType ?? '') as Object,
      'cacheControl': (setResult.cacheControl ?? '') as Object,
      'contentDisposition': (setResult.contentDisposition ?? '') as Object,
      'contentEncoding': (setResult.contentEncoding ?? '') as Object,
      'contentLanguage': (setResult.contentLanguage ?? '') as Object,
      'customMetadata': (setResult.customMetadata ?? '') as Object
    } as Record<string, Object>;
    const setMetaResult: SetMetadataResult = {
      success: true,
      operation: 'setMetadata',
      cloudPath: this.cloudPath,
      updated: updatedRecord
    };
    this.result = JSON.stringify(setMetaResult, null, 2);
  }
}
