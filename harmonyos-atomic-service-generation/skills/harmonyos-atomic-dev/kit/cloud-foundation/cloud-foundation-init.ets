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
import { cloudCommon } from '@kit.CloudFoundationKit';
import { cloudFunction } from '@kit.CloudFoundationKit';
import { cloudDatabase } from '@kit.CloudFoundationKit';
import { cloudStorage } from '@kit.CloudFoundationKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { cloudResPrefetch } from '@kit.CloudFoundationKit';

interface ModuleInfo {
  cloudFunction: string;
  cloudDatabase: string;
  cloudStorage: string;
  cloudResPrefetch: string;
}

interface GlobalCheckChecks {
  applicationContext: string;
  networkPermission: string;
  initialization: string;
  modules: ModuleInfo;
}

interface GlobalCheckResult {
  success: boolean;
  type: string;
  checks: GlobalCheckChecks;
  bestPractices: string[];
}

interface ZoneInfo {
  name: string;
  instance: string;
}

interface DatabaseConfigParameters {
  zoneName: string;
}

interface DatabaseConfigResult {
  success: boolean;
  type: string;
  method: string;
  parameters: DatabaseConfigParameters;
  returns: string;
  availableZones: ZoneInfo[];
  notes: string[];
}

interface StorageConfigParameters {
  name: string;
}

interface StorageUsage {
  defaultBucket: string;
  customBucket: string;
}

interface BucketNameFormatRules {
  description: string;
  rules: string[];
  example: string;
}

interface StorageConfigResult {
  success: boolean;
  type: string;
  method: string;
  parameters: StorageConfigParameters;
  returns: string;
  usage: StorageUsage;
  bucketNameFormat: BucketNameFormatRules;
  notes: string[];
}

interface FunctionConfigParameters {
  name: string;
  version: string;
  timeout: string;
  data: string;
  loadMode: string;
  localUrl: string;
}

interface LoadMode {
  NORMAL: string;
  PRELOAD: string;
}

interface ErrorType201 {
  '201': string;
}

interface ErrorType401 {
  '401': string;
}

interface ErrorType1008210001 {
  '1008210001': string;
}

interface ErrorType1008210009 {
  '1008210009': string;
}

interface ErrorType1008211001 {
  '1008211001': string;
}

interface CommonErrors extends ErrorType201, ErrorType401, ErrorType1008210001, ErrorType1008210009, ErrorType1008211001 {}

interface FunctionConfigResult {
  success: boolean;
  type: string;
  method: string;
  parameters: FunctionConfigParameters;
  loadMode: LoadMode;
  bestPractices: string[];
  commonErrors: CommonErrors;
}

@Entry
@ComponentV2
struct CloudFoundationKitInit {
  @Local configType: string = 'global';
  @Local configInfo: string = '';
  @Local result: string = '';
  @Local isLoading: boolean = false;

  build() {
    Column() {
      // 标题
      Text('云开发初始化配置')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 20 })

      // 参数控制区
      Column() {
        Text('配置类型')
          .fontSize(16)
          .margin({ bottom: 8 })
        Select([
          { value: 'global' },
          { value: 'databaseZone' },
          { value: 'storageBucket' },
          { value: 'functionConfig' }
        ])
          .width('100%')
          .selected(0)
          .onSelect((index: number) => {
            const types = ['global', 'databaseZone', 'storageBucket', 'functionConfig'];
            this.configType = types[index];
            this.showConfigInfo();
          })

        Text('配置说明')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        Text(this.configInfo)
          .fontSize(14)
          .fontColor('#666')
          .width('100%')
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#f9f9f9')
      .borderRadius(8)
      .margin({ bottom: 20 })

      // 操作按钮
      Button(this.isLoading ? '检查中...' : '检查配置')
        .width('90%')
        .height(48)
        .backgroundColor('#007DFF')
        .enabled(!this.isLoading)
        .onClick(() => {
          this.checkConfiguration();
        })
        .margin({ bottom: 20 })

      // 结果展示区
      if (this.result) {
        Column() {
          Text('检查结果')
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

        Text('• cloudCommon.initializeGlobal() - 初始化全局应用上下文')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudDatabase.zone() - 初始化云数据库实例')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudStorage.bucket() - 初始化云存储实例')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudFunction.call() - 云函数调用配置')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudResPrefetch.startPrefetch() - 启动预加载')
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

  aboutToAppear(): void {
    this.showConfigInfo();
  }

  private showConfigInfo(): void {
    switch (this.configType) {
      case 'global':
        this.configInfo = '全局应用上下文初始化是使用云开发服务的第一步。必须在调用其他云开发API之前完成初始化。';
        break;
      case 'databaseZone':
        this.configInfo = '云数据库通过zone名称初始化实例。每个zone代表一个独立的存储区，拥有相同的对象类型定义。';
        break;
      case 'storageBucket':
        this.configInfo = '云存储通过bucket名称初始化实例。可以指定自定义bucket名称，或使用默认bucket。';
        break;
      case 'functionConfig':
        this.configInfo = '云函数调用需要配置函数名称、版本、超时时间等参数。可以通过参数控制调用行为。';
        break;
    }
  }

  private async checkConfiguration() {
    this.isLoading = true;
    this.result = '';

    try {
      const context = getContext(this);

      switch (this.configType) {
        case 'global':
          await this.checkGlobalConfig(context);
          break;
        case 'databaseZone':
          await this.checkDatabaseConfig();
          break;
        case 'storageBucket':
          await this.checkStorageConfig();
          break;
        case 'functionConfig':
          await this.checkFunctionConfig();
          break;
      }
      interface BusinessErrorWithCode {
        code: number;
      }

    } catch (err) {
      console.error('Configuration check failed:', err);

      // Try to extract error information using safer approach
      let errorCode = 0;
      let errorMessage = 'Unknown error';

      // Try to access properties directly with null checks
      if (err && typeof err === 'object') {
        const businessErr = err as BusinessError;
        errorCode = typeof businessErr.code === 'number' ? businessErr.code : 0;
        errorMessage = typeof businessErr.message === 'string' ? businessErr.message : 'Unknown error';
      } else if (err instanceof Error) {
        errorMessage = err.message || 'Unknown error';
      }

      this.result = JSON.stringify({
        success: false,
        type: this.configType,
        code: errorCode,
        message: errorMessage,
        timestamp: new Date().toISOString()
      }, null, 2);
    } finally {
      this.isLoading = false;
    }
  }

  private async checkGlobalConfig(context: ESObject): Promise<void> {
    const checkResult: GlobalCheckResult = {
      success: true,
      type: 'global',
      checks: {
        applicationContext: '已获取',
        networkPermission: '需要配置ohos.permission.INTERNET',
        initialization: 'cloudCommon.initializeGlobal()应在应用启动时调用',
        modules: {
          cloudFunction: '支持',
          cloudDatabase: '支持',
          cloudStorage: '支持',
          cloudResPrefetch: '支持'
        } as ModuleInfo
      },
      bestPractices: [
        '在EntryAbility的onCreate或onWindowStageCreate中初始化',
        '使用全局唯一的上下文实例',
        '配置正确的网络权限',
        '在 HarmonyOS 开发者中心创建并配置相关服务'
      ] as string[]
    };

    this.result = JSON.stringify(checkResult, null, 2);
  }

  private async checkDatabaseConfig(): Promise<void> {
    const zones = ['defaultZone', 'userZone', 'publicZone'];
    const configResult: DatabaseConfigResult = {
      success: true,
      type: 'database',
      method: 'cloudDatabase.zone(zoneName)',
      parameters: {
        zoneName: 'string - 存储区名称'
      } as DatabaseConfigParameters,
      returns: 'DatabaseZone - 云数据库处理数据的实例',
      availableZones: zones.map<ZoneInfo>(zone => ({
        name: zone,
        instance: `cloudDatabase.zone('${zone}')`
      })),
      notes: [
        '每个zone拥有完全相同的对象类型定义',
        'zone名称需要在 HarmonyOS 开发者中心提前创建',
        '返回的DatabaseZone实例可用于查询、插入、删除等操作'
      ] as string[]
    };

    this.result = JSON.stringify(configResult, null, 2);
  }

  private async checkStorageConfig(): Promise<void> {
    const configResult: StorageConfigResult = {
      success: true,
      type: 'storage',
      method: 'cloudStorage.bucket(name?)',
      parameters: {
        name: 'string? - 可选，存储实例名称'
      } as StorageConfigParameters,
      returns: 'StorageBucket - 云存储实例',
      usage: {
        defaultBucket: 'cloudStorage.bucket() - 使用默认实例',
        customBucket: 'cloudStorage.bucket("mybucket-xxxxx") - 使用指定实例'
      } as StorageUsage,
      bucketNameFormat: {
        description: '存储实例名称格式受云侧约束',
        rules: [
          '只允许输入小写字母、数字、\'-\'',
          '以字母或数字开头和结尾',
          '长度为9-63个字符',
          '不能连续输入两个及以上\'-\''
        ],
        example: 'mybucket-duaf5'
      } as BucketNameFormatRules,
      notes: [
        'name缺省时，将启动异步任务查询云侧默认实例',
        '指定name时，请确保当前云侧存在该存储实例'
      ] as string[]
    };

    this.result = JSON.stringify(configResult, null, 2);
  }

  private async checkFunctionConfig(): Promise<void> {
    const configResult: FunctionConfigResult = {
      success: true,
      type: 'function',
      method: 'cloudFunction.call(parameters)',
      parameters: {
        name: 'string - 云函数名称 (必填)',
        version: 'string - 云函数版本，默认$latest (可选)',
        timeout: 'number - 超时时间，单位毫秒，默认70000 (可选)',
        data: 'string | Object - 函数请求体 (可选)',
        loadMode: 'LoadMode - 加载模式，默认NORMAL (可选)',
        localUrl: 'string - 本地调试地址 (可选)'
      } as FunctionConfigParameters,
      loadMode: {
        NORMAL: '0 - 普通模式，每次调用均需请求服务器拉取数据',
        PRELOAD: '1 - 预加载模式，需配合cloudResPrefetch使用'
      } as LoadMode,
      bestPractices: [
        '使用$latest获取最新版本或指定稳定版本号',
        '根据业务复杂度设置合理的超时时间',
        '使用预加载模式提升响应速度',
        '本地调试时设置localUrl参数',
        '正确处理函数返回的错误码'
      ] as string[],
      commonErrors: {
        '201': 'No Internet permission',
        '401': 'Parameter error',
        '1008210001': 'Network connection error',
        '1008210009': 'Client internal error',
        '1008211001': 'Server error'
      } as CommonErrors
    };

    this.result = JSON.stringify(configResult, null, 2);
  }
}
