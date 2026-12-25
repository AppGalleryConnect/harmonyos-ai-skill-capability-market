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
import { cloudDatabase } from '@kit.CloudFoundationKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

// 定义数据对象类型
class DemoData extends cloudDatabase.DatabaseObject {
  public naturalbase_ClassName(): string {
    return 'DemoData';
  }
  public id: string | undefined;
  public title: string | undefined;
  public content: string | undefined;
  public numberValue: number | undefined;
  public createTime: Date | undefined;
}

// 定义查询条件接口
interface QueryCondition {
  field: string;
  operator: string;
  value: string;
}

// 定义排序接口
interface OrderInfo {
  field: string;
  order: string;
}

// 定义数据项接口
interface DataItem {
  id: string | undefined;
  title: string | undefined;
  numberValue: number | undefined;
  createTime: string | undefined;
}

@Entry
@ComponentV2
struct CloudFoundationKitDatabase {
  @Local zoneName: string = 'defaultZone';
  @Local operationType: string = 'query';
  @Local queryField: string = 'title';
  @Local queryValue: string = '';
  @Local queryOperator: string = 'equalTo';
  @Local limitCount: string = '10';
  @Local orderBy: string = 'none';
  @Local sortOrder: string = 'asc';
  @Local upsertData: string = JSON.stringify({
    id: 'demo-001',
    title: '测试标题',
    content: '测试内容',
    numberValue: 100,
    createTime: new Date().toISOString()
  });
  @Local calculateField: string = 'numberValue';
  @Local calculateType: string = 'COUNT';
  @Local result: string = '';
  @Local isLoading: boolean = false;

  build() {
    Column() {
      // 标题
      Text('云数据库操作')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 20 })

      // 参数控制区
      Column() {
        Text('存储区名称')
          .fontSize(16)
          .margin({ bottom: 8 })
        TextInput({ placeholder: 'defaultZone' })
          .width('100%')
          .onChange(value => {
            this.zoneName = value || 'defaultZone';
          })

        Text('操作类型')
          .fontSize(16)
          .margin({ top: 16, bottom: 8 })
        Select([
          { value: 'query' },
          { value: 'upsert' },
          { value: 'delete' },
          { value: 'calculateQuery' }
        ])
          .width('100%')
          .selected(0)
          .onSelect((index: number) => {
            const types = ['query', 'upsert', 'delete', 'calculateQuery'];
            this.operationType = types[index];
          })

        if (this.operationType === 'query') {
          Text('查询字段')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'title' })
            .width('100%')
            .onChange(value => {
              this.queryField = value || 'title';
            })

          Text('查询条件')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          Select([
            { value: 'equalTo' },
            { value: 'notEqualTo' },
            { value: 'greaterThan' },
            { value: 'lessThan' },
            { value: 'contains' },
            { value: 'beginsWith' },
            { value: 'endsWith' }
          ])
            .width('100%')
            .selected(0)
            .onSelect((index: number) => {
              const operators = ['equalTo', 'notEqualTo', 'greaterThan', 'lessThan', 'contains', 'beginsWith', 'endsWith'];
              this.queryOperator = operators[index];
            })

          Text('查询值')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: '请输入查询值' })
            .width('100%')
            .onChange(value => {
              this.queryValue = value;
            })

          Text('返回数量限制')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: '10' })
            .width('100%')
            .type(InputType.Number)
            .onChange(value => {
              this.limitCount = value || '10';
            })

          Text('排序字段')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          Select([
            { value: 'none' },
            { value: 'numberValue' },
            { value: 'createTime' }
          ])
            .width('100%')
            .selected(0)
            .onSelect((index: number) => {
              const fields = ['none', 'numberValue', 'createTime'];
              this.orderBy = fields[index];
            })

          if (this.orderBy !== 'none') {
            Text('排序方式')
              .fontSize(16)
              .margin({ top: 16, bottom: 8 })
            Select([
              { value: 'asc' },
              { value: 'desc' }
            ])
              .width('100%')
              .selected(0)
              .onSelect((index: number) => {
                const orders = ['asc', 'desc'];
                this.sortOrder = orders[index];
              })
          }
        } else if (this.operationType === 'upsert') {
          Text('数据(JSON格式)')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextArea({ placeholder: '{"id":"...", "title":"..."}' })
            .width('100%')
            .height(120)
            .backgroundColor('#f5f5f5')
            .onChange(value => {
              this.upsertData = value || '{}';
            })
        } else if (this.operationType === 'calculateQuery') {
          Text('计算字段')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          TextInput({ placeholder: 'numberValue' })
            .width('100%')
            .onChange(value => {
              this.calculateField = value || 'numberValue';
            })

          Text('计算类型')
            .fontSize(16)
            .margin({ top: 16, bottom: 8 })
          Select([
            { value: 'COUNT' },
            { value: 'SUM' },
            { value: 'AVERAGE' },
            { value: 'MAXIMUM' },
            { value: 'MINIMUM' }
          ])
            .width('100%')
            .selected(0)
            .onSelect((index: number) => {
              const types = ['COUNT', 'SUM', 'AVERAGE', 'MAXIMUM', 'MINIMUM'];
              this.calculateType = types[index];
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

        Text('• cloudDatabase.zone() - 初始化数据库实例')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• query() - 查询数据，支持多种条件')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• upsert() - 插入或更新数据')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• delete() - 删除数据')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• calculateQuery() - 聚合计算(COUNT/SUM/AVG/MAX/MIN)')
          .fontSize(12)
          .fontColor('#999')
          .margin({ left: 8 })

        Text('• 支持条件：equalTo, notEqualTo, greaterThan, lessThan等')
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

    try {
      const databaseZone = cloudDatabase.zone(this.zoneName);

      switch (this.operationType) {
        case 'query':
          await this.handleQuery(databaseZone);
          break;
        case 'upsert':
          await this.handleUpsert(databaseZone);
          break;
        case 'delete':
          await this.handleDelete(databaseZone);
          break;
        case 'calculateQuery':
          await this.handleCalculateQuery(databaseZone);
          break;
      }
    } catch (err) {
      console.error('Cloud database operation failed:', err);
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

  private async handleQuery(databaseZone: cloudDatabase.DatabaseZone) {
    const condition = new cloudDatabase.DatabaseQuery(DemoData);

    // 添加查询条件
    if (this.queryValue) {
      switch (this.queryOperator) {
        case 'equalTo':
          condition.equalTo(this.queryField, this.queryValue);
          break;
        case 'notEqualTo':
          condition.notEqualTo(this.queryField, this.queryValue);
          break;
        case 'greaterThan':
          condition.greaterThan(this.queryField, Number(this.queryValue));
          break;
        case 'lessThan':
          condition.lessThan(this.queryField, Number(this.queryValue));
          break;
        case 'contains':
          condition.contains(this.queryField, this.queryValue);
          break;
        case 'beginsWith':
          condition.beginsWith(this.queryField, this.queryValue);
          break;
        case 'endsWith':
          condition.endsWith(this.queryField, this.queryValue);
          break;
      }
    }

    // 添加排序
    if (this.orderBy !== 'none') {
      if (this.sortOrder === 'asc') {
        condition.orderByAsc(this.orderBy);
      } else {
        condition.orderByDesc(this.orderBy);
      }
    }

    // 添加限制
    const limitNum = parseInt(this.limitCount) || 10;
    if (limitNum > 0) {
      condition.limit(limitNum);
    }

    let results: DemoData[];
    try {
      results = await databaseZone.query(condition);
    } catch (e) {
      throw e as Error;
    }

    const queryCondition: QueryCondition = {
      field: this.queryField,
      operator: this.queryOperator,
      value: this.queryValue
    };
    const orderInfo: OrderInfo | undefined = this.orderBy === 'none' ? undefined : { field: this.orderBy, order: this.sortOrder };

    this.result = JSON.stringify({
      success: true,
      operation: 'query',
      zone: this.zoneName,
      condition: queryCondition,
      orderBy: orderInfo,
      limit: limitNum,
      count: results.length,
      data: results.map((item: DemoData): DataItem => ({
        id: item.id,
        title: item.title,
        numberValue: item.numberValue,
        createTime: item.createTime?.toISOString()
      }))
    }, null, 2);
  }

  private async handleUpsert(databaseZone: cloudDatabase.DatabaseZone) {
    let data: Object;
    try {
      data = JSON.parse(this.upsertData);
    } catch (e) {
      throw new Error('数据必须是有效的JSON格式');
    }

    const demoData = new DemoData();
    const dataObj = data as Record<string, Object>;
    if (dataObj.id) demoData.id = dataObj.id as string;
    if (dataObj.title) demoData.title = dataObj.title as string;
    if (dataObj.content) demoData.content = dataObj.content as string;
    if (dataObj.numberValue) demoData.numberValue = dataObj.numberValue as number;
    if (dataObj.createTime) demoData.createTime = new Date(dataObj.createTime as string);

    let count: number;
    try {
      count = await databaseZone.upsert([demoData]);
    } catch (e) {
      throw e as Error;
    }

    this.result = JSON.stringify({
      success: true,
      operation: 'upsert',
      zone: this.zoneName,
      affected: count,
      message: '数据插入/更新成功'
    }, null, 2);
  }

  private async handleDelete(databaseZone: cloudDatabase.DatabaseZone) {
    // 先查询要删除的数据
    const condition = new cloudDatabase.DatabaseQuery(DemoData);
    if (this.queryValue) {
      condition.equalTo(this.queryField, this.queryValue);
    }

    let results: DemoData[];
    try {
      results = await databaseZone.query(condition);
    } catch (e) {
      throw e as Error;
    }

    if (results.length === 0) {
      this.result = JSON.stringify({
        success: true,
        operation: 'delete',
        zone: this.zoneName,
        count: 0,
        message: '没有找到匹配的数据'
      }, null, 2);
      return;
    }

    let count: number;
    try {
      count = await databaseZone.delete(results);
    } catch (e) {
      throw e as Error;
    }

    this.result = JSON.stringify({
      success: true,
      operation: 'delete',
      zone: this.zoneName,
      count: count,
      message: `成功删除 ${count} 条数据`
    }, null, 2);
  }

  private async handleCalculateQuery(databaseZone: cloudDatabase.DatabaseZone) {
    const condition = new cloudDatabase.DatabaseQuery(DemoData);
    if (this.queryValue) {
      condition.equalTo(this.queryField, this.queryValue);
    }

    let calculateType: cloudDatabase.QueryCalculate = cloudDatabase.QueryCalculate.COUNT;
    switch (this.calculateType) {
      case 'COUNT':
        calculateType = cloudDatabase.QueryCalculate.COUNT;
        break;
      case 'SUM':
        calculateType = cloudDatabase.QueryCalculate.SUM;
        break;
      case 'AVERAGE':
        calculateType = cloudDatabase.QueryCalculate.AVERAGE;
        break;
      case 'MAXIMUM':
        calculateType = cloudDatabase.QueryCalculate.MAXIMUM;
        break;
      case 'MINIMUM':
        calculateType = cloudDatabase.QueryCalculate.MINIMUM;
        break;
    }

    let result: number;
    try {
      result = await databaseZone.calculateQuery(condition, this.calculateField, calculateType);
    } catch (e) {
      throw e as Error;
    }

    this.result = JSON.stringify({
      success: true,
      operation: 'calculateQuery',
      zone: this.zoneName,
      field: this.calculateField,
      type: this.calculateType,
      result: result
    }, null, 2);
  }
}
