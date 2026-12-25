/**
 * media-library-kit.md-recent-photo — 最近图片组件
 * RecentPhotoComponent 获取最近一张图片/视频
 * 元服务API: RecentPhotoComponent 元服务支持，无需权限
 */
import {
  RecentPhotoComponent,
  RecentPhotoOptions,
  PhotoSource,
  photoAccessHelper,
  BaseItemInfo
} from '@kit.MediaLibraryKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct MediaLibraryKitRecentPhoto {
  @Local resultText: string = '点击最近图片获取URI'
  @Local recentPhotoUri: string = ''
  @Local recentPhotoExists: boolean = true
  @Local period: number = 0
  @Local photoSource: string = 'ALL'

  private recentPhotoOptions: RecentPhotoOptions = new RecentPhotoOptions()

  aboutToAppear(): void {
    this.updateRecentPhotoOptions()
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('最近图片组件')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('RecentPhotoComponent 获取最近一张图片/视频')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('组件状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') ? '#E84026' : '#333333'))
            .width('100%')
          if (this.recentPhotoUri) {
            Text('已获取最近图片URI')
              .fontSize(12)
              .fontColor('#00B578')
              .width('100%')
          } else if (this.recentPhotoExists) {
            Text('存在最近图片资源')
              .fontSize(12)
              .fontColor('#999999')
              .width('100%')
          } else {
            Text('不存在最近图片资源')
              .fontSize(12)
              .fontColor('#E84026')
              .width('100%')
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 最近图片展示
        if (this.recentPhotoUri) {
          Column() {
            Text('最近图片预览')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .width('100%')
              .margin({ bottom: 8 })
              .textAlign(TextAlign.Center)

            Image(this.recentPhotoUri)
              .width('100%')
              .height(300)
              .objectFit(ImageFit.Contain)
              .borderRadius(12)
              .backgroundColor('#F0F0F0')
          }
          .width('90%')
        }

        // 参数控制
        Text(`时间范围: ${this.period === 0 ? '全部时间' : `最近 ${this.period} 天`}`)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('全部')
            .layoutWeight(1)
            .backgroundColor(this.period === 0 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.period = 0
              this.updateRecentPhotoOptions()
            })
          Button('7天')
            .layoutWeight(1)
            .backgroundColor(this.period === 7 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.period = 7
              this.updateRecentPhotoOptions()
            })
          Button('30天')
            .layoutWeight(1)
            .backgroundColor(this.period === 30 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.period = 30
              this.updateRecentPhotoOptions()
            })
        }
        .width('90%')

        Text('图片来源')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('全部')
            .layoutWeight(1)
            .backgroundColor(this.photoSource === 'ALL' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.photoSource = 'ALL'
              this.updateRecentPhotoOptions()
            })
          Button('相机')
            .layoutWeight(1)
            .backgroundColor(this.photoSource === 'CAMERA' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.photoSource = 'CAMERA'
              this.updateRecentPhotoOptions()
            })
          Button('截图')
            .layoutWeight(1)
            .backgroundColor(this.photoSource === 'SCREENSHOT' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.photoSource = 'SCREENSHOT'
              this.updateRecentPhotoOptions()
            })
        }
        .width('90%')

        // 操作按钮
        Button('清除预览')
          .width('90%')
          .backgroundColor('#FF9800')
          .borderRadius(8)
          .onClick(() => this.doClear())

        // RecentPhotoComponent
        Column() {
          Text('最近图片组件')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 8 })
            .textAlign(TextAlign.Center)

          RecentPhotoComponent({
            recentPhotoOptions: this.recentPhotoOptions,
            onRecentPhotoClick: (recentPhotoInfo: BaseItemInfo): boolean => this.onRecentPhotoClick(recentPhotoInfo),
            onRecentPhotoCheckResult: (recentPhotoExists: boolean): void => this.onRecentPhotoCheckResult(recentPhotoExists),
          })
            .width(200)
            .height(200)
        }
        .width('90%')

        // 提示信息
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. RecentPhotoComponent 仅显示最近一张图片/视频')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 支持按时间范围和图片来源过滤')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 点击返回true时才能获取uri的权限')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 通过onRecentPhotoCheckResult判断是否存在资源')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('import { RecentPhotoComponent, ... } from "@kit.MediaLibraryKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('RecentPhotoOptions: MIMEType, period, photoSource')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('PhotoSource: ALL / CAMERA / SCREENSHOT')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('onRecentPhotoClick(recentPhotoInfo) - 点击回调，返回true授权')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('onRecentPhotoCheckResult(exists) - 检查是否存在资源')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: RecentPhotoComponent 元服务支持，无需权限')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
        }
        .alignItems(HorizontalAlign.Start)
        .margin({ left: 16, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }

  private updateRecentPhotoOptions(): void {
    this.recentPhotoOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE
    this.recentPhotoOptions.period = this.period
    switch (this.photoSource) {
      case 'CAMERA':
        this.recentPhotoOptions.photoSource = PhotoSource.CAMERA
        break
      case 'SCREENSHOT':
        this.recentPhotoOptions.photoSource = PhotoSource.SCREENSHOT
        break
      default:
        this.recentPhotoOptions.photoSource = PhotoSource.ALL
        break
    }
  }

  private onRecentPhotoClick(recentPhotoInfo: BaseItemInfo): boolean {
    if (!recentPhotoInfo) {
      return false
    }
    this.recentPhotoUri = recentPhotoInfo.uri || ''
    this.resultText = '成功获取最近图片URI'
    return true
  }

  private onRecentPhotoCheckResult(recentPhotoExists: boolean): void {
    this.recentPhotoExists = recentPhotoExists
    if (!recentPhotoExists) {
      this.resultText = '不存在最近图片资源'
    } else {
      this.resultText = '存在最近图片资源，点击组件获取URI'
    }
  }

  private doClear(): void {
    this.recentPhotoUri = ''
    this.resultText = '已清除预览，点击组件重新获取'
  }
}