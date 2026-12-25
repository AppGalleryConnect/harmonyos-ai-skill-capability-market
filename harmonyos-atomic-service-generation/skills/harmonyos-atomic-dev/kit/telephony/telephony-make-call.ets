/**
 * Telephony Kit - 拨打电话场景
 * 元服务支持 API: call.makeCall() - 从 API 11 开始支持
 *
 * 功能说明：
 * - 跳转到拨号界面并显示待拨出的号码
 * - 不需要系统权限
 * - 支持标准电话号码和 tel: 格式号码
 */
import { call } from '@kit.TelephonyKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Builder
function WarningCard(message: string) {
  Column() {
    Text(message)
      .fontSize(14)
      .fontColor('#FF6B00')
      .padding(12)
  }
  .width('100%')
  .backgroundColor('#FFF8E6')
  .borderRadius(8)
  .margin({ bottom: 12 })
}

@Builder
function ResultCard(title: string, content: string) {
  Column() {
    Text(title)
      .fontSize(14)
      .fontColor('#666666')
      .margin({ bottom: 4 })
    Text(content)
      .fontSize(16)
      .fontColor('#333333')
      .fontWeight(FontWeight.Medium)
  }
  .width('100%')
  .padding(12)
  .backgroundColor('#F5F5F5')
  .borderRadius(8)
  .margin({ bottom: 12 })
}

@Builder
function ApiInfoCard() {
  Column() {
    Text('API 说明')
      .fontSize(14)
      .fontColor('#333333')
      .fontWeight(FontWeight.Medium)
      .margin({ bottom: 8 })
    Text('call.makeCall(phoneNumber: string): Promise<void>')
      .fontSize(12)
      .fontColor('#007DFF')
      .margin({ bottom: 4 })
    Text('• 元服务支持：是（API 11+）')
      .fontSize(12)
      .fontColor('#009900')
      .margin({ bottom: 4 })
    Text('• 权限要求：无需特殊权限')
      .fontSize(12)
      .fontColor('#009900')
      .margin({ bottom: 4 })
    Text('• 功能：跳转到系统拨号界面')
      .fontSize(12)
      .fontColor('#666666')
      .margin({ bottom: 4 })
    Text('• 支持 tel: 格式号码（API 15+）')
      .fontSize(12)
      .fontColor('#666666')
  }
  .width('100%')
  .padding(12)
  .backgroundColor('#E8F4FF')
  .borderRadius(8)
}

@Entry
@ComponentV2
 struct TelephonyMakeCall {
  @Local phoneNumber: string = '13800138000';
  @Local resultMessage: string = '';
  @Local isSuccess: boolean = false;
  @Local isLoading: boolean = false;

  async makeCall() {
    if (!this.phoneNumber || this.phoneNumber.trim().length === 0) {
      this.resultMessage = '请输入有效的电话号码';
      this.isSuccess = false;
      return;
    }

    this.isLoading = true;
    this.resultMessage = '';

    try {
      // 使用 call.makeCall 跳转到拨号界面
      await call.makeCall(this.phoneNumber.trim());
      this.resultMessage = '已跳转到拨号界面';
      this.isSuccess = true;
    } catch (err) {
      const error = err as BusinessError;
      this.resultMessage = `拨号失败: ${error.message}`;
      this.isSuccess = false;
    } finally {
      this.isLoading = false;
    }
  }

  build() {
    Column() {
      // 标题区
      Text('拨打电话')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      // API 说明区
      ApiInfoCard()

      // 参数控制区
      Column() {
        Text('电话号码')
          .fontSize(14)
          .fontColor('#333333')
          .margin({ bottom: 8 })
          .alignSelf(ItemAlign.Start)

        TextInput({ placeholder: '请输入电话号码', text: this.phoneNumber })
          .type(InputType.PhoneNumber)
          .onChange((value: string) => {
            this.phoneNumber = value;
          })
          .margin({ bottom: 12 })

        // 快速填入按钮
        Row() {
          Button('填入示例号码')
            .fontSize(14)
            .backgroundColor('#F5F5F5')
            .fontColor('#007DFF')
            .onClick(() => {
              this.phoneNumber = '13800138000';
            })
          Button('填入紧急号码')
            .fontSize(14)
            .backgroundColor('#F5F5F5')
            .fontColor('#007DFF')
            .margin({ left: 8 })
            .onClick(() => {
              this.phoneNumber = '110';
            })
        }
        .margin({ bottom: 12 })
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFFFFF')
      .borderRadius(8)
      .margin({ bottom: 12 })

      // 操作按钮区
      Button(this.isLoading ? '处理中...' : '拨打电话')
        .width('100%')
        .height(44)
        .fontSize(16)
        .backgroundColor(this.isLoading ? '#CCCCCC' : '#007DFF')
        .enabled(!this.isLoading)
        .onClick(() => {
          this.makeCall();
        })

      // 结果展示区
      if (this.resultMessage) {
        ResultCard('执行结果', this.resultMessage)
      }

      // API 说明扩展
      Column() {
        Text('错误码说明')
          .fontSize(14)
          .fontColor('#333333')
          .fontWeight(FontWeight.Medium)
          .margin({ bottom: 8 })
          .alignSelf(ItemAlign.Start)

        Text('8300001 - 参数错误')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ bottom: 4 })
          .alignSelf(ItemAlign.Start)

        Text('8300002 - 无法连接服务')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ bottom: 4 })
          .alignSelf(ItemAlign.Start)

        Text('8300003 - 系统内部错误')
          .fontSize(12)
          .fontColor('#666666')
          .margin({ bottom: 4 })
          .alignSelf(ItemAlign.Start)

        Text('8300999 - 未知错误')
          .fontSize(12)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
      }
      .width('100%')
      .padding(12)
      .backgroundColor('#FFF8E6')
      .borderRadius(8)
      .margin({ top: 12 })
    }
    .width('100%')
    .height('100%')
    .padding(16)
    .backgroundColor('#F9F9F9')
  }
}
