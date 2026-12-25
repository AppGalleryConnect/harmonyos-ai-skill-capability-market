/**
 * media-library-kit.md-picker-component — 内嵌式图片选择组件
 * PhotoPickerComponent 内嵌式媒体选择器，提供丰富的选择交互
 * 元服务API: PhotoPickerComponent 元服务支持
 */
import {
  PhotoPickerComponent,
  PickerController,
  PickerOptions,
  BaseItemInfo,
  ItemInfo,
  PhotoBrowserInfo,
  ItemType,
  ClickType,
  PhotoBrowserRange,
  ReminderMode,
  photoAccessHelper
} from '@kit.MediaLibraryKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct MediaLibraryKitPickerComponent {
  @Local resultText: string = '选择图片/视频进行操作'
  @Local selectedUris: string[] = []
  @Local currentUri: string = ''
  @Local isBrowserShow: boolean = false
  @Local maxSelectNumber: number = 5
  @Local showSearch: boolean = true
  @Local allowPhotoTaking: boolean = true
  @Local pickerController: PickerController = new PickerController()

  private pickerOptions: PickerOptions = new PickerOptions()

  aboutToAppear(): void {
    this.pickerOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE
    this.pickerOptions.maxSelectNumber = this.maxSelectNumber
    this.pickerOptions.maxSelectedReminderMode = ReminderMode.TOAST
    this.pickerOptions.isSearchSupported = this.showSearch
    this.pickerOptions.isPhotoTakingSupported = this.allowPhotoTaking
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('内嵌式图片选择组件')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('PhotoPickerComponent 内嵌式媒体选择器')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('选择状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') ? '#E84026' : '#333333'))
            .width('100%')
          Text(`已选择 ${this.selectedUris.length} / ${this.maxSelectNumber} 个资源`)
            .fontSize(12)
            .fontColor('#999999')
            .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 参数控制
        Text(`最大选择数量: ${this.maxSelectNumber}`)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('1')
            .layoutWeight(1)
            .backgroundColor(this.maxSelectNumber === 1 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.maxSelectNumber = 1
              this.updatePickerOptions()
            })
          Button('3')
            .layoutWeight(1)
            .backgroundColor(this.maxSelectNumber === 3 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.maxSelectNumber = 3
              this.updatePickerOptions()
            })
          Button('5')
            .layoutWeight(1)
            .backgroundColor(this.maxSelectNumber === 5 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.maxSelectNumber = 5
              this.updatePickerOptions()
            })
          Button('9')
            .layoutWeight(1)
            .backgroundColor(this.maxSelectNumber === 9 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => {
              this.maxSelectNumber = 9
              this.updatePickerOptions()
            })
        }
        .width('90%')

        Text('功能开关')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.showSearch })
            .onChange((isOn: boolean) => {
              this.showSearch = isOn
              this.updatePickerOptions()
            })
          Text('显示搜索框')
            .fontSize(14)
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 12 }) {
          Toggle({ type: ToggleType.Switch, isOn: this.allowPhotoTaking })
            .onChange((isOn: boolean) => {
              this.allowPhotoTaking = isOn
              this.updatePickerOptions()
            })
          Text('显示拍照按钮')
            .fontSize(14)
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // 操作按钮
        Row({ space: 12 }) {
          Button('预览已选')
            .layoutWeight(1)
            .backgroundColor('#007DFF')
            .borderRadius(8)
            .enabled(this.selectedUris.length > 0)
            .onClick(() => {
              if (this.selectedUris.length > 0) {
                this.pickerController.setPhotoBrowserItem(this.selectedUris[0], PhotoBrowserRange.SELECTED_ONLY)
              }
            })
          Button('清除选择')
            .layoutWeight(1)
            .backgroundColor('#FF9800')
            .borderRadius(8)
            .onClick(() => this.doClear())
        }
        .width('90%')

        // PhotoPickerComponent
        Column() {
          Text('图片选择器')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
            .margin({ bottom: 8 })
            .textAlign(TextAlign.Center)

          PhotoPickerComponent({
            pickerOptions: this.pickerOptions,
            onItemClicked: (itemInfo: ItemInfo, clickType: ClickType): boolean =>
            this.onItemClicked(itemInfo, clickType),
            onEnterPhotoBrowser: (photoBrowserInfo: PhotoBrowserInfo): boolean =>
            this.onEnterPhotoBrowser(photoBrowserInfo),
            onExitPhotoBrowser: (photoBrowserInfo: PhotoBrowserInfo): boolean =>
            this.onExitPhotoBrowser(photoBrowserInfo),
            onPickerControllerReady: (): void => this.onPickerControllerReady(),
            onPhotoBrowserChanged: (browserItemInfo: BaseItemInfo): boolean =>
            this.onPhotoBrowserChanged(browserItemInfo),
            pickerController: this.pickerController,
          })
            .width('100%')
            .height(400)
        }
        .width('90%')

        // 已选资源预览
        if (this.isBrowserShow && this.selectedUris.length > 0) {
          Text('当前预览')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .alignSelf(ItemAlign.Start)
            .margin({ left: 16, top: 8 })

          Row({ space: 8 }) {
            ForEach(this.selectedUris, (uri: string, index: number) => {
              Column({ space: 4 }) {
                Image(uri)
                  .width(60)
                  .height(60)
                  .borderRadius(8)
                  .objectFit(ImageFit.Cover)
                  .border({
                    width: uri === this.currentUri ? 3 : 1,
                    color: uri === this.currentUri ? '#007DFF' : '#CCCCCC'
                  })
                  .onClick(() => {
                    this.pickerController.setPhotoBrowserItem(uri, PhotoBrowserRange.ALL)
                  })
                Text(`#${index + 1}`)
                  .fontSize(10)
                  .fontColor('#999999')
              }
            }, (uri: string, index: number) => `${index}_${uri}`)
          }
          .width('90%')
          .justifyContent(FlexAlign.Start)
        }

        // 提示信息
        Column() {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. PhotoPickerComponent 为内嵌式组件，可自定义交互')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 通过PickerController可控制大图浏览行为')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 支持预选uri、搜索、拍照等多种功能')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 选择结果通过onItemClicked回调获取')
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
          Text('import { PhotoPickerComponent, PickerController, ... } from "@kit.MediaLibraryKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('PickerOptions: MIMEType, maxSelectNumber, isSearchSupported')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('onItemClicked(uri, clickType) - 资源点击回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('onEnterPhotoBrowser/ExitPhotoBrowser - 大图浏览回调')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('pickerController.setPhotoBrowserItem(uri, range) - 设置预览项')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: PhotoPickerComponent 元服务支持')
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

  private updatePickerOptions(): void {
    this.pickerOptions.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE
    this.pickerOptions.maxSelectNumber = this.maxSelectNumber
    this.pickerOptions.maxSelectedReminderMode = ReminderMode.TOAST
    this.pickerOptions.isSearchSupported = this.showSearch
    this.pickerOptions.isPhotoTakingSupported = this.allowPhotoTaking
  }

  private onItemClicked(itemInfo: ItemInfo, clickType: ClickType): boolean {
    if (!itemInfo) {
      return false
    }
    let type: ItemType | undefined = itemInfo.itemType
    let uri: string | undefined = itemInfo.uri

    if (type === ItemType.CAMERA) {
      this.resultText = '点击了相机按钮，将拉起系统相机'
      return true
    } else {
      if (clickType === ClickType.SELECTED) {
        if (uri) {
          if (this.selectedUris.length < this.maxSelectNumber) {
            this.selectedUris.push(uri)
            this.pickerOptions.preselectedUris = [...this.selectedUris]
            this.resultText = `已选择 ${this.selectedUris.length} 个资源`
          } else {
            this.resultText = `已达到最大选择数量 ${this.maxSelectNumber}`
          }
        }
        return true
      } else {
        if (uri) {
          this.selectedUris = this.selectedUris.filter((item: string) => {
            return item != uri
          })
          this.pickerOptions.preselectedUris = [...this.selectedUris]
          this.resultText = `取消选择，剩余 ${this.selectedUris.length} 个资源`
        }
        return true
      }
    }
  }

  private onEnterPhotoBrowser(photoBrowserInfo: PhotoBrowserInfo): boolean {
    this.isBrowserShow = true
    this.resultText = '进入大图浏览模式'
    return true
  }

  private onExitPhotoBrowser(photoBrowserInfo: PhotoBrowserInfo): boolean {
    this.isBrowserShow = false
    this.resultText = '退出大图浏览模式'
    return true
  }

  private onPickerControllerReady(): void {
    this.resultText = 'PhotoPicker组件控制器已就绪'
  }

  private onPhotoBrowserChanged(browserItemInfo: BaseItemInfo): boolean {
    this.currentUri = browserItemInfo.uri ?? ''
    return true
  }

  private doClear(): void {
    this.selectedUris = []
    this.pickerOptions.preselectedUris = []
    this.resultText = '已清除所有选择'
    this.currentUri = ''
    this.isBrowserShow = false
  }
}