/*
 * Copyright (c) 2024 Huawei Device Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { cloudFunction } from '@kit.CloudFoundationKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

@Entry
@ComponentV2
struct CloudFoundationKitFunction {
  @Local functionName: string = 'test-function';
  @Local functionVersion: string = '$latest';
  @Local timeout: number = 10000;
  @Local inputData: string = JSON.stringify({ key1: 'value1', key2: 'value2' });
  @Local result: string = '';
  @Local isLoading: boolean = false;

  build() {
    Column() {
      // 标题
      Text('云函数调用')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 20 })

      // 参数控制区
      Column() {
        Text('函数名称')
          .fontSize(16)
          .margin({ bottom: 8 })
        TextInput({ placeholder: '请输入函数名称' })
          .width('100%')
          .onChange(value => {
            this.functionName = value || 'test-function';
          })

        Text('函数版本')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        TextInput({ placeholder: '$latest 或具体版本号' })
          .width('100%')
          .onChange(value => {
            this.functionVersion = value || '$latest';
          })

        Text('超时时间(ms)')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        TextInput({ placeholder: '10000' })
          .width('100%')
          .type(InputType.Number)
          .onChange(value => {
            this.timeout = Number(value) || 10000;
          })

        Text('输入数据')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        TextInput({ placeholder: '请输入JSON格式的数据' })
          .width('100%')
          .height(100)
          .backgroundColor('#f5f5f5')
          .onChange(value => {
            this.inputData = value || '{}';
          })
      }
      .width('90%')
      .padding(16)
      .backgroundColor('#f9f9f9')
      .borderRadius(8)
      .margin({ bottom: 20 })

      // 操作按钮
      Button(this.isLoading ? '调用中...' : '调用云函数')
        .width('90%')
        .height(48)
        .backgroundColor('#007DFF')
        .enabled(!this.isLoading)
        .onClick(() => {
          this.callCloudFunction();
        })
        .margin({ bottom: 20 })

      // 结果展示区
      if (this.result) {
        Column() {
          Text('调用结果')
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

        Text('• cloudFunction.call() - 调用云函数')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• 支持Promise和Callback两种回调方式')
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

  private async callCloudFunction() {
    this.isLoading = true;
    this.result = '';

    try {
      // 解析输入数据
      let data: Object | string;
      try {
        data = JSON.parse(this.inputData);
      } catch (e) {
        this.result = JSON.stringify({
          success: false,
          code: 401,
          message: '输入数据必须是有效的JSON格式',
          timestamp: new Date().toISOString()
        }, null, 2);
        return;
      }

      // 调用云函数
      const result = await cloudFunction.call({
        name: this.functionName,
        version: this.functionVersion,
        timeout: this.timeout,
        data: data
      });

      this.result = JSON.stringify({
        success: true,
        result: result.result,
        message: '调用成功'
      }, null, 2);
    } catch (err) {
      console.error('Failed to call cloud function:', err);
      const error = err as BusinessError;
      this.result = JSON.stringify({
        success: false,
        code: error.code,
        message: error.message,
        timestamp: new Date().toISOString()
      }, null, 2);
    } finally {
      this.isLoading = false;
    }
  }
}