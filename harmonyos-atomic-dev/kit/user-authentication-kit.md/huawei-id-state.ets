import { authentication } from '@kit.AccountKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

interface IdTypeOption {
  value: authentication.IdType;
  label: string;
}

@Entry
@ComponentV2
struct HuaweiIdState {
  @Local idType: authentication.IdType = authentication.IdType.UNION_ID;
  @Local idValue: string = '';
  @Local loginState: authentication.State = authentication.State.UNLOGGED_IN;
  @Local stateText: string = '未登录';
  @Local isLoading: boolean = false;
  @Local stateResult: string = '';

  private idTypeOptions: IdTypeOption[] = [
    { value: authentication.IdType.UNION_ID, label: 'UNION_ID' },
    { value: authentication.IdType.OPEN_ID, label: 'OPEN_ID' }
  ];

  private checkLoginState(): void {
    if (!this.idValue) {
      hilog.error(0x0000, 'HuaweiIdState', 'ID value is required');
      return;
    }

    this.isLoading = true;
    this.stateResult = '查询中...';

    try {
      const provider = new authentication.HuaweiIDProvider();
      const stateRequest: authentication.StateRequest = {
        idType: this.idType,
        idValue: this.idValue
      };

      provider.getHuaweiIDState(stateRequest).then((result: authentication.StateResult) => {
        this.isLoading = false;
        this.loginState = result.state;

        switch (result.state) {
          case authentication.State.UNLOGGED_IN:
            this.stateText = '华为账号未登录';
            break;
          case authentication.State.AUTHORIZED:
            this.stateText = '已登录且账号一致';
            break;
          case authentication.State.UNAUTHORIZED:
            this.stateText = '已登录但账号不一致';
            break;
          default:
            this.stateText = '未知状态';
        }

        this.stateResult = `查询成功: ${this.stateText}`;
        hilog.info(0x0000, 'HuaweiIdState', `State result: ${result.state}`);
      }).catch((error: BusinessError) => {
        this.isLoading = false;
        this.stateResult = `查询失败: ${error.code}`;
        this.handleError(error.code);
      });
    } catch (error) {
      this.isLoading = false;
      const err = error as BusinessError;
      this.stateResult = `异常: ${err.code}`;
    }
  }

  private handleError(code: number): void {
    let errorMsg = '';
    switch (code) {
      case authentication.AuthenticationErrorCode.PARAMETER_INVALID:
        errorMsg = '参数无效，请检查ID值';
        break;
      case authentication.AuthenticationErrorCode.NETWORK_ERROR:
        errorMsg = '网络异常';
        break;
      case authentication.AuthenticationErrorCode.INTERNAL_ERROR:
        errorMsg = '内部错误';
        break;
      case 12300001:
        errorMsg = '系统服务异常';
        break;
      default:
        errorMsg = `未知错误: ${code}`;
    }
    hilog.error(0x0000, 'HuaweiIdState', errorMsg);
  }

  build() {
    Column() {
      Text('查询华为账号登录状态')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      Column() {
        Text('参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('ID类型:')
          .fontSize(14)
          .width('100%')
          .margin({ top: 8, bottom: 4 })

        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.idTypeOptions, (option: IdTypeOption) => {
            Text(option.label)
              .fontSize(12)
              .padding({ left: 8, right: 8, top: 4, bottom: 4 })
              .margin({ right: 8, bottom: 8 })
              .borderRadius(4)
              .backgroundColor(this.idType === option.value ? '#007dff' : '#e0e0e0')
              .fontColor(this.idType === option.value ? '#ffffff' : '#333333')
              .onClick(() => {
                this.idType = option.value;
              })
          })
        }
        .width('100%')

        TextInput({ placeholder: '请输入 UnionID 或 OpenID' })
          .width('100%')
          .height(40)
          .margin({ top: 8 })
          .onChange((value: string) => {
            this.idValue = value;
          })
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .margin({ bottom: 16 })
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Button('查询登录状态')
        .width('100%')
        .height(44)
        .fontSize(16)
        .enabled(!this.isLoading)
        .onClick(() => {
          this.checkLoginState();
        })
        .margin({ bottom: 16 })

      if (this.isLoading) {
        LoadingProgress()
          .width(40)
          .height(40)
          .margin({ bottom: 16 })
      }

      Column() {
        Text('查询结果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text(this.stateResult)
          .fontSize(14)
          .width('100%')
          .lineHeight(20)

        if (this.stateResult.includes('成功')) {
          Row() {
            Circle()
              .width(12)
              .height(12)
              .fill(this.loginState === authentication.State.AUTHORIZED ? '#52c41a' :
                this.loginState === authentication.State.UNAUTHORIZED ? '#faad14' : '#ff4d4f')
              .margin({ right: 8 })

            Text(this.stateText)
              .fontSize(14)
              .fontColor(this.loginState === authentication.State.AUTHORIZED ? '#52c41a' :
                this.loginState === authentication.State.UNAUTHORIZED ? '#faad14' : '#ff4d4f')
          }
          .margin({ top: 8 })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Column() {
        Text('状态说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Row() {
          Circle().width(10).height(10).fill('#52c41a').margin({ right: 6 })
          Text('AUTHORIZED: 已登录且账号一致').fontSize(12)
        }
        .margin({ bottom: 4 })

        Row() {
          Circle().width(10).height(10).fill('#faad14').margin({ right: 6 })
          Text('UNAUTHORIZED: 已登录但账号不一致').fontSize(12)
        }
        .margin({ bottom: 4 })

        Row() {
          Circle().width(10).height(10).fill('#ff4d4f').margin({ right: 6 })
          Text('UNLOGGED_IN: 华为账号未登录').fontSize(12)
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#fff9e6')
      .margin({ top: 16 })

      Column() {
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('• HuaweiIDProvider.getHuaweiIDState()')
          .fontSize(12)
          .width('100%')
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .maxLines(1)
          .margin({ bottom: 4 })

        Text('• 不依赖网络连接，本地查询')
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
}import { authentication } from '@kit.AccountKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

interface IdTypeOption {
  value: authentication.IdType;
  label: string;
}

@Entry
@ComponentV2
struct HuaweiIdState {
  @Local idType: authentication.IdType = authentication.IdType.UNION_ID;
  @Local idValue: string = '';
  @Local loginState: authentication.State = authentication.State.UNLOGGED_IN;
  @Local stateText: string = '未登录';
  @Local isLoading: boolean = false;
  @Local stateResult: string = '';

  private idTypeOptions: IdTypeOption[] = [
    { value: authentication.IdType.UNION_ID, label: 'UNION_ID' },
    { value: authentication.IdType.OPEN_ID, label: 'OPEN_ID' }
  ];

  private checkLoginState(): void {
    if (!this.idValue) {
      hilog.error(0x0000, 'HuaweiIdState', 'ID value is required');
      return;
    }

    this.isLoading = true;
    this.stateResult = '查询中...';

    try {
      const provider = new authentication.HuaweiIDProvider();
      const stateRequest: authentication.StateRequest = {
        idType: this.idType,
        idValue: this.idValue
      };

      provider.getHuaweiIDState(stateRequest).then((result: authentication.StateResult) => {
        this.isLoading = false;
        this.loginState = result.state;

        switch (result.state) {
          case authentication.State.UNLOGGED_IN:
            this.stateText = '华为账号未登录';
            break;
          case authentication.State.AUTHORIZED:
            this.stateText = '已登录且账号一致';
            break;
          case authentication.State.UNAUTHORIZED:
            this.stateText = '已登录但账号不一致';
            break;
          default:
            this.stateText = '未知状态';
        }

        this.stateResult = `查询成功: ${this.stateText}`;
        hilog.info(0x0000, 'HuaweiIdState', `State result: ${result.state}`);
      }).catch((error: BusinessError) => {
        this.isLoading = false;
        this.stateResult = `查询失败: ${error.code}`;
        this.handleError(error.code);
      });
    } catch (error) {
      this.isLoading = false;
      const err = error as BusinessError;
      this.stateResult = `异常: ${err.code}`;
    }
  }

  private handleError(code: number): void {
    let errorMsg = '';
    switch (code) {
      case authentication.AuthenticationErrorCode.PARAMETER_INVALID:
        errorMsg = '参数无效，请检查ID值';
        break;
      case authentication.AuthenticationErrorCode.NETWORK_ERROR:
        errorMsg = '网络异常';
        break;
      case authentication.AuthenticationErrorCode.INTERNAL_ERROR:
        errorMsg = '内部错误';
        break;
      case 12300001:
        errorMsg = '系统服务异常';
        break;
      default:
        errorMsg = `未知错误: ${code}`;
    }
    hilog.error(0x0000, 'HuaweiIdState', errorMsg);
  }

  build() {
    Column() {
      Text('查询华为账号登录状态')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .margin({ bottom: 16 })

      Column() {
        Text('参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('ID类型:')
          .fontSize(14)
          .width('100%')
          .margin({ top: 8, bottom: 4 })

        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(this.idTypeOptions, (option: IdTypeOption) => {
            Text(option.label)
              .fontSize(12)
              .padding({ left: 8, right: 8, top: 4, bottom: 4 })
              .margin({ right: 8, bottom: 8 })
              .borderRadius(4)
              .backgroundColor(this.idType === option.value ? '#007dff' : '#e0e0e0')
              .fontColor(this.idType === option.value ? '#ffffff' : '#333333')
              .onClick(() => {
                this.idType = option.value;
              })
          })
        }
        .width('100%')

        TextInput({ placeholder: '请输入 UnionID 或 OpenID' })
          .width('100%')
          .height(40)
          .margin({ top: 8 })
          .onChange((value: string) => {
            this.idValue = value;
          })
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .margin({ bottom: 16 })
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Button('查询登录状态')
        .width('100%')
        .height(44)
        .fontSize(16)
        .enabled(!this.isLoading)
        .onClick(() => {
          this.checkLoginState();
        })
        .margin({ bottom: 16 })

      if (this.isLoading) {
        LoadingProgress()
          .width(40)
          .height(40)
          .margin({ bottom: 16 })
      }

      Column() {
        Text('查询结果')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text(this.stateResult)
          .fontSize(14)
          .width('100%')
          .lineHeight(20)

        if (this.stateResult.includes('成功')) {
          Row() {
            Circle()
              .width(12)
              .height(12)
              .fill(this.loginState === authentication.State.AUTHORIZED ? '#52c41a' :
                this.loginState === authentication.State.UNAUTHORIZED ? '#faad14' : '#ff4d4f')
              .margin({ right: 8 })

            Text(this.stateText)
              .fontSize(14)
              .fontColor(this.loginState === authentication.State.AUTHORIZED ? '#52c41a' :
                this.loginState === authentication.State.UNAUTHORIZED ? '#faad14' : '#ff4d4f')
          }
          .margin({ top: 8 })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#f9f9f9')

      Column() {
        Text('状态说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Row() {
          Circle().width(10).height(10).fill('#52c41a').margin({ right: 6 })
          Text('AUTHORIZED: 已登录且账号一致').fontSize(12)
        }
        .margin({ bottom: 4 })

        Row() {
          Circle().width(10).height(10).fill('#faad14').margin({ right: 6 })
          Text('UNAUTHORIZED: 已登录但账号不一致').fontSize(12)
        }
        .margin({ bottom: 4 })

        Row() {
          Circle().width(10).height(10).fill('#ff4d4f').margin({ right: 6 })
          Text('UNLOGGED_IN: 华为账号未登录').fontSize(12)
        }
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(12)
      .borderRadius(8)
      .backgroundColor('#fff9e6')
      .margin({ top: 16 })

      Column() {
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .width('100%')
          .margin({ bottom: 8 })

        Text('• HuaweiIDProvider.getHuaweiIDState()')
          .fontSize(12)
          .width('100%')
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .maxLines(1)
          .margin({ bottom: 4 })

        Text('• 不依赖网络连接，本地查询')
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