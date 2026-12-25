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
import { cloudResPrefetch } from '@kit.CloudFoundationKit';
import { cloudFunction } from '@kit.CloudFoundationKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Entry
@ComponentV2
struct CloudFoundationKitPrefetch {
  @Local prefetchType: string = 'installPrefetch';
  @Local functionName: string = 'prefetch-function';
  @Local functionVersion: string = '$latest';
  @Local result: string = '';
  @Local isLoading: boolean = false;
  @Local prefetchStatus: string = '未启动';

  build() {
    Column() {
      // 标题
      Text('云开发预加载功能')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 20 })

      // 预加载状态
      Column() {
        Text('预加载状态')
          .fontSize(16)
          .margin({ bottom: 8 })
        Text(this.prefetchStatus)
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.getPrefetchStatusColor())
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#f0f8ff')
      .borderRadius(8)
      .margin({ bottom: 20 })

      // 参数控制区
      Column() {
        Text('操作类型')
          .fontSize(16)
          .margin({ bottom: 8 })
        Select([
          { value: 'installPrefetch' },
          { value: 'periodicPrefetch' },
          { value: 'callWithPreload' }
        ])
          .width('100%')
          .selected(0)
          .onSelect((index: number) => {
            const types = ['installPrefetch', 'periodicPrefetch', 'callWithPreload'];
            this.prefetchType = types[index];
          })

        if (this.prefetchType === 'callWithPreload') {
          Text('云函数名称')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'prefetch-function' })
            .width('100%')
            .onChange(value => {
              this.functionName = value || 'prefetch-function';
            })

          Text('函数版本')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: '$latest' })
            .width('100%')
            .onChange(value => {
              this.functionVersion = value || '$latest';
            })
        }
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#f9f9f9')
      .borderRadius(8)
      .margin({ bottom: 20 })

      // 操作按钮
      Button(this.isLoading ? '处理中...' : '执行操作')
        .width('90%')
        .height(48)
        .backgroundColor('#007DFF')
        .enabled(!this.isLoading)
        .onClick(() => {
          this.executePrefetchOperation();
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

        Text('• cloudResPrefetch.getPrefetchResult(INSTALL_PREFETCH) - 获取安装预加载数据')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudResPrefetch.getPrefetchResult(PERIODIC_PREFETCH) - 获取周期性预加载数据')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudResPrefetch.registerPrefetchTask() - 注册周期性预加载任务')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• cloudFunction.call(loadMode: LoadMode.PRELOAD) - 调用时使用预加载数据')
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

  private getPrefetchStatusColor(): string {
    switch (this.prefetchStatus) {
      case '获取成功':
        return '#00C853';
      case '获取失败':
        return '#FF5252';
      case '调用成功':
        return '#00BFA5';
      default:
        return '#666666';
    }
  }

  private async executePrefetchOperation() {
    this.isLoading = true;
    this.result = '';

    try {
      switch (this.prefetchType) {
        case 'installPrefetch':
          await this.handleInstallPrefetch();
          break;
        case 'periodicPrefetch':
          await this.handlePeriodicPrefetch();
          break;
        case 'callWithPreload':
          await this.handleCallWithPreload();
          break;
      }
    } catch (err) {
      const error = err as BusinessError;
      const errObj: Record<string, Object> = {
        'success': false as Object,
        'type': this.prefetchType as Object,
        'code': error.code as Object,
        'message': error.message as Object,
        'timestamp': new Date().toISOString() as Object
      } as Record<string, Object>;
      this.result = JSON.stringify(errObj, null, 2);
      this.prefetchStatus = '获取失败';
    } finally {
      this.isLoading = false;
    }
  }

  private async handleInstallPrefetch(): Promise<void> {
    const data = await cloudResPrefetch.getPrefetchResult(cloudResPrefetch.PrefetchMode.INSTALL_PREFETCH);
    this.prefetchStatus = '获取成功';

    const resObj: Record<string, Object> = {
      'success': true as Object,
      'operation': 'installPrefetch' as Object,
      'result': data.result as Object,
      'message': '安装预加载数据获取成功' as Object
    } as Record<string, Object>;
    this.result = JSON.stringify(resObj, null, 2);
  }

  private async handlePeriodicPrefetch(): Promise<void> {
    const data = await cloudResPrefetch.getPrefetchResult(cloudResPrefetch.PrefetchMode.PERIODIC_PREFETCH);
    this.prefetchStatus = '获取成功';

    const resObj: Record<string, Object> = {
      'success': true as Object,
      'operation': 'periodicPrefetch' as Object,
      'result': data.result as Object,
      'message': '周期性预加载数据获取成功' as Object
    } as Record<string, Object>;
    this.result = JSON.stringify(resObj, null, 2);
  }

  private async handleCallWithPreload(): Promise<void> {
    const startTime = Date.now();

    const functionResult = await cloudFunction.call({
      name: this.functionName,
      version: this.functionVersion,
      timeout: 10000,
      data: { 'preloadTest': true },
      loadMode: cloudFunction.LoadMode.PRELOAD
    });

    const endTime = Date.now();
    const duration = endTime - startTime;
    this.prefetchStatus = '调用成功';

    const resObj: Record<string, Object> = {
      'success': true as Object,
      'operation': 'callWithPreload' as Object,
      'result': functionResult.result as Object,
      'duration': `${duration}ms` as Object,
      'message': '使用预加载数据调用成功' as Object
    } as Record<string, Object>;
    this.result = JSON.stringify(resObj, null, 2);
  }
}
