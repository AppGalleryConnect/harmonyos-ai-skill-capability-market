import { authentication } from '@kit.AccountKit';
import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

@Entry
@ComponentV2
struct HuaweiIdAuthorization {
  @Local requestState: string = '未授权';
  @Local nickName: string = '';
  @Local avatarUri: string = '';
  @Local authorizedScopes: string[] = [];
  @Local openID: string = '';
  @Local unionID: string = '';
  @Local isLoading: boolean = false;
  @Local forceAuthorization: boolean = false;
  @Local supportAtomicService: boolean = true;
  @Local selectedScopes: string[] = [];
  @Local selectedPermissions: string[] = [];

  private availableScopes: string[] = ['profile', 'email', 'openid'];
  private availablePermissions: string[] = ['idtoken', 'serviceauthcode'];

  aboutToAppear(): void {
    this.selectedScopes = ['openid'];
    this.selectedPermissions = ['idtoken'];
  }

  private toggleScope(scope: string): void {
    const index = this.selectedScopes.indexOf(scope);
    if (index >= 0) {
      this.selectedScopes.splice(index, 1);
    } else {
      this.selectedScopes.push(scope);
    }
  }

  private togglePermission(permission: string): void {
    const index = this.selectedPermissions.indexOf(permission);
    if (index >= 0) {
      this.selectedPermissions.splice(index, 1);
    } else {
      this.selectedPermissions.push(permission);
    }
  }

  private authorize(): void {
    this.isLoading = true;
    this.requestState = '授权中...';

    try {
      const provider = new authentication.HuaweiIDProvider();
      const authRequest = provider.createAuthorizationWithHuaweiIDRequest();

      authRequest.scopes = this.selectedScopes;
      authRequest.permissions = this.selectedPermissions;
      authRequest.forceAuthorization = this.forceAuthorization;
      authRequest.supportAtomicService = this.supportAtomicService;
      authRequest.idTokenSignAlgorithm = authentication.IdTokenSignAlgorithm.PS256;
      authRequest.state = util.generateRandomUUID();

      const controller = new authentication.AuthenticationController(this.getUIContext().getHostContext());

      controller.executeRequest(authRequest, (error: BusinessError<Object>, data) => {
        this.isLoading = false;

        if (error) {
          this.requestState = `授权失败: ${error.code}`;
          this.handleError(error.code);
          return;
        }

        const response = data as authentication.AuthorizationWithHuaweiIDResponse;

        if (response.state && response.state !== authRequest.state) {
          this.requestState = 'state 校验失败';
          hilog.error(0x0000, 'HuaweiIdAuthorization', 'State mismatch');
          return;
        }

        const credential = response.data;
        if (credential) {
          this.openID = credential.openID || '';
          this.unionID = credential.unionID || '';
          this.nickName = credential.nickName || '';
          this.avatarUri = credential.avatarUri || '';
          this.authorizedScopes = credential.authorizedScopes || [];
          this.requestState = '授权成功';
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
      case authentication.AuthenticationErrorCode.SCOPE_OR_PERRMISSION_UNSUPPORTED:
        errorMsg = '不支持的scope或permission';
        break;
      case authentication.AuthenticationErrorCode.SCOPE_OR_PERMISSION_NOT_REQUESTED:
        errorMsg = '未申请scope或permission';
        break;
      default:
        errorMsg = `未知错误: ${code}`;
    }
    hilog.error(0x0000, 'HuaweiIdAuthorization', errorMsg);
  }

  build() {
    Column() {
      Text('华为账号授权')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      Column() {
        Text('参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('Scopes (点击选择):')
          .fontSize(14)
          .width('100%')
          .margin({ top: 8, bottom: 4 })

        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.availableScopes, (scope: string) => {
            Text(scope)
              .fontSize(12)
              .padding({ left: 8, right: 8, top: 4, bottom: 4 })
              .margin({ right: 8, bottom: 8 })
              .borderRadius(4)
              .backgroundColor(this.selectedScopes.includes(scope) ? '#007dff' : '#e0e0e0')
              .fontColor(this.selectedScopes.includes(scope) ? '#ffffff' : '#333333')
              .onClick(() => {
                this.toggleScope(scope);
              })
          })
        }
        .width('100%')

        Text('Permissions (点击选择):')
          .fontSize(14)
          .width('100%')
          .margin({ top: 8, bottom: 4 })

        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.availablePermissions, (permission: string) => {
            Text(permission)
              .fontSize(12)
              .padding({ left: 8, right: 8, top: 4, bottom: 4 })
              .margin({ right: 8, bottom: 8 })
              .borderRadius(4)
              .backgroundColor(this.selectedPermissions.includes(permission) ? '#007dff' : '#e0e0e0')
              .fontColor(this.selectedPermissions.includes(permission) ? '#ffffff' : '#333333')
              .onClick(() => {
                this.togglePermission(permission);
              })
          })
        }
        .width('100%')

        Row() {
          Text('强制授权:')
          Toggle({ type: ToggleType.Switch, isOn: this.forceAuthorization })
            .onChange((isOn: boolean) => {
              this.forceAuthorization = isOn;
            })
        }
        .justifyContent(FlexAlign.SpaceBetween)
        .width('100%')
        .margin({ top: 8 })

        Row() {
          Text('元服务支持:')
          Toggle({ type: ToggleType.Switch, isOn: this.supportAtomicService })
            .onChange((isOn: boolean) => {
              this.supportAtomicService = isOn;
            })
        }
        .justifyContent(FlexAlign.SpaceBetween)
        .width('100%')
        .margin({ top: 8 })
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .margin({ bottom: 16 })
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Button('发起授权')
        .width('100%')
        .height(44)
        .fontSize(16)
        .enabled(!this.isLoading)
        .onClick(() => {
          this.authorize();
        })
        .margin({ bottom: 16 })

      if (this.isLoading) {
        LoadingProgress()
          .width(40)
          .height(40)
          .margin({ bottom: 16 })
      }

      Column() {
        Text('授权结果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text(`状态: ${this.requestState}`)
          .fontSize(14)
          .width('100%')
          .margin({ bottom: 4 })

        if (this.nickName) {
          Text(`昵称: ${this.nickName}`)
            .fontSize(14)
            .width('100%')
            .margin({ bottom: 4 })
        }

        if (this.avatarUri) {
          Text(`头像: ${this.avatarUri.substring(0, 30)}...`)
            .fontSize(12)
            .width('100%')
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .maxLines(1)
            .margin({ bottom: 4 })
        }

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

        if (this.authorizedScopes.length > 0) {
          Text(`授权Scopes: ${this.authorizedScopes.join(', ')}`)
            .fontSize(12)
            .width('100%')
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

        Text('• HuaweiIDProvider.createAuthorizationWithHuaweiIDRequest()')
          .fontSize(12)
          .width('100%')
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .maxLines(1)
          .margin({ bottom: 4 })

        Text('• supportAtomicService: 元服务模式需设为 true')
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