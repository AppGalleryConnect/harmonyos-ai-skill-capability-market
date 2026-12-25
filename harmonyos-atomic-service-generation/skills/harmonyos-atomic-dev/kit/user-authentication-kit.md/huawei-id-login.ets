import { authentication } from '@kit.AccountKit';
import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Entry
@ComponentV2
struct HuaweiIdLogin {
  @Local requestState: string = '未登录';
  @Local openID: string = '';
  @Local unionID: string = '';
  @Local idToken: string = '';
  @Local authCode: string = '';
  @Local forceLogin: boolean = true;
  @Local isLoading: boolean = false;

  private login(): void {
    this.isLoading = true;
    this.requestState = '登录中...';

    try {
      const provider = new authentication.HuaweiIDProvider();
      const loginRequest = provider.createLoginWithHuaweiIDRequest();
      loginRequest.forceLogin = this.forceLogin;
      loginRequest.idTokenSignAlgorithm = authentication.IdTokenSignAlgorithm.PS256;
      loginRequest.state = util.generateRandomUUID();

      const controller = new authentication.AuthenticationController(this.getUIContext().getHostContext());

      controller.executeRequest(loginRequest, (error: BusinessError<Object>, data) => {
        this.isLoading = false;

        if (error) {
          this.requestState = `登录失败: ${error.code}`;
          this.handleError(error.code);
          return;
        }

        const response = data as authentication.LoginWithHuaweiIDResponse;

        if (response.state && response.state !== loginRequest.state) {
          this.requestState = 'state 校验失败';
          hilog.error(0x0000, 'HuaweiIdLogin', 'State mismatch');
          return;
        }

        const credential = response.data;
        if (credential) {
          this.openID = credential.openID || '';
          this.unionID = credential.unionID || '';
          this.idToken = credential.idToken || '';
          this.authCode = credential.authorizationCode || '';
          this.requestState = '登录成功';
        }
      });
    } catch (error) {
      this.isLoading = false;
      const err = error as BusinessError;
      this.requestState = `异常: ${err.code}`;
    }
  }

  private handleError(code: number): void {
    let errorMsg = '';
    switch (code) {
      case authentication.AuthenticationErrorCode.ACCOUNT_NOT_LOGGED_IN:
        errorMsg = '用户未登录华为账号';
        break;
      case authentication.AuthenticationErrorCode.APP_NOT_AUTHORIZED:
        errorMsg = '应用未授权';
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
      case authentication.AuthenticationErrorCode.SCOPE_OR_PERMISSION_NOT_REQUESTED:
        errorMsg = '未申请scope或permission';
        break;
      default:
        errorMsg = `未知错误: ${code}`;
    }
    hilog.error(0x0000, 'HuaweiIdLogin', errorMsg);
  }

  build() {
    Column() {
      Text('华为账号登录')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      Column() {
        Text('参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Row() {
          Text('强制登录:')
          Toggle({ type: ToggleType.Switch, isOn: this.forceLogin })
            .onChange((isOn: boolean) => {
              this.forceLogin = isOn;
            })
        }
        .justifyContent(FlexAlign.SpaceBetween)
        .width('100%')
        .padding({ left: 12, right: 12 })
        .height(40)
        .backgroundColor('#f0f0f0')
        .borderRadius(8)
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .margin({ bottom: 16 })
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Button('发起登录')
        .width('100%')
        .height(44)
        .fontSize(16)
        .enabled(!this.isLoading)
        .onClick(() => {
          this.login();
        })
        .margin({ bottom: 16 })

      if (this.isLoading) {
        LoadingProgress()
          .width(40)
          .height(40)
          .margin({ bottom: 16 })
      }

      Column() {
        Text('登录结果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text(`状态: ${this.requestState}`)
          .fontSize(14)
          .width('100%')
          .margin({ bottom: 4 })

        if (this.openID) {
          Text(`OpenID: ${this.openID}`)
            .fontSize(12)
            .width('100%')
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .maxLines(1)
            .margin({ bottom: 4 })
        }

        if (this.unionID) {
          Text(`UnionID: ${this.unionID}`)
            .fontSize(12)
            .width('100%')
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .maxLines(1)
            .margin({ bottom: 4 })
        }

        if (this.idToken) {
          Text(`ID Token: ${this.idToken.substring(0, 20)}...`)
            .fontSize(12)
            .width('100%')
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .maxLines(1)
            .margin({ bottom: 4 })
        }

        if (this.authCode) {
          Text(`Auth Code: ${this.authCode.substring(0, 20)}...`)
            .fontSize(12)
            .width('100%')
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .maxLines(1)
        }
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

        Text('• HuaweiIDProvider.createLoginWithHuaweiIDRequest()')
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

        Text('• 元服务支持: API 4.1.0(11) +')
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