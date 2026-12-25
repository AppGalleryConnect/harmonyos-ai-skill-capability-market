import { authentication } from '@kit.AccountKit';
import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Entry
@ComponentV2
struct HuaweiIdCancelAuthorization {
  @Local requestState: string = '未操作';
  @Local isLoading: boolean = false;

  private cancelAuthorization(): void {
    this.isLoading = true;
    this.requestState = '取消授权中...';

    try {
      const provider = new authentication.HuaweiIDProvider();
      const cancelRequest = provider.createCancelAuthorizationRequest();
      cancelRequest.state = util.generateRandomUUID();

      const controller = new authentication.AuthenticationController(this.getUIContext().getHostContext());

      controller.executeRequest(cancelRequest, (error: BusinessError<Object>, data) => {
        this.isLoading = false;

        if (error) {
          this.requestState = `取消失败: ${error.code}`;
          this.handleError(error.code);
          return;
        }

        const response = data as authentication.CancelAuthorizationResponse;

        if (response.state && response.state !== cancelRequest.state) {
          this.requestState = 'state 校验失败';
          hilog.error(0x0000, 'HuaweiIdCancelAuthorization', 'State mismatch');
          return;
        }

        this.requestState = '取消授权成功';
        hilog.info(0x0000, 'HuaweiIdCancelAuthorization', 'Cancel authorization succeeded');
      });
    } catch (error) {
      this.isLoading = false;
      const err = error as BusinessError;
      this.requestState = `异常: ${err.code}`;
      hilog.error(0x0000, 'HuaweiIdCancelAuthorization', `Exception: ${err.code} - ${err.message}`);
    }
  }

  private handleError(code: number): void {
    let errorMsg = '';
    switch (code) {
      case authentication.AuthenticationErrorCode.ACCOUNT_NOT_LOGGED_IN:
        errorMsg = '用户未登录华为账号';
        break;
      case authentication.AuthenticationErrorCode.APP_NOT_AUTHORIZED:
        errorMsg = '应用未授权或已取消授权';
        break;
      case authentication.AuthenticationErrorCode.PARAMETER_INVALID:
        errorMsg = '参数无效';
        break;
      case authentication.AuthenticationErrorCode.NETWORK_ERROR:
        errorMsg = '网络异常';
        break;
      case authentication.AuthenticationErrorCode.INTERNAL_ERROR:
        errorMsg = '内部错误';
        break;
      case authentication.AuthenticationErrorCode.USER_CANCELED:
        errorMsg = '用户取消';
        break;
      case authentication.AuthenticationErrorCode.DUPLICATE_REQUEST_REJECTED:
        errorMsg = '重复请求';
        break;
      default:
        errorMsg = `未知错误: ${code}`;
    }
    hilog.error(0x0000, 'HuaweiIdCancelAuthorization', errorMsg);
  }

  build() {
    Column() {
      Text('取消华为账号授权')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      Column() {
        Text('功能说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('取消应用对华为账号的授权关系，用户下次使用需要重新授权。')
          .fontSize(14)
          .width('100%')
          .lineHeight(20)
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .margin({ bottom: 16 })
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#fff9e6')

      Button('取消授权')
        .width('100%')
        .height(44)
        .fontSize(16)
        .enabled(!this.isLoading)
        .backgroundColor('#ff4d4f')
        .onClick(() => {
          this.cancelAuthorization();
        })
        .margin({ bottom: 16 })

      if (this.isLoading) {
        LoadingProgress()
          .width(40)
          .height(40)
          .margin({ bottom: 16 })
      }

      Column() {
        Text('操作结果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text(`状态: ${this.requestState}`)
          .fontSize(14)
          .width('100%')
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Column() {
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('• HuaweiIDProvider.createCancelAuthorizationRequest()')
          .fontSize(12)
          .width('100%')
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .maxLines(1)
          .margin({ bottom: 4 })

        Text('• AuthenticationController.executeRequest()')
          .fontSize(12)
          .width('100%')
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .maxLines(1)

        Text('• 元服务支持: API 5.0.0(12) +')
          .fontSize(11)
          .fontColor('#ff6b00')
          .width('100%')
          .margin({ top: 8 })
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#e8f4e8')
      .margin({ top: 16 })
    }
    .width('100%')
    .padding(16)
  }
}