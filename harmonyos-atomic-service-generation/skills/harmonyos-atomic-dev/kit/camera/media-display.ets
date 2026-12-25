/**
 * camera-kit-media-display — 媒体结果展示
 * 演示使用 PickerResult 获取的 URI 在 Image/Video 组件中展示
 * 元服务API: 从API version 12开始支持在元服务中使用
 */
import { cameraPicker } from '@kit.CameraKit'
import { camera } from '@kit.CameraKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CameraKitMediaDisplay {
  @Local resultText: string = '选择模式后启动相机'
  @Local photoUri: string = ''
  @Local videoUri: string = ''
  @Local selectedMode: string = 'PHOTO'

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('媒体结果展示')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('使用 resultUri 在 Image/Video 组件中展示拍摄内容')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 照片展示区
        Column({ space: 8 }) {
          Text('照片预览')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          if (this.photoUri) {
            Image(this.photoUri)
              .width(200)
              .height(200)
              .objectFit(ImageFit.Cover)
              .borderRadius(8)
              .backgroundColor('#F0F0F0')
          } else {
            Column() {
              Text('暂无照片')
                .fontSize(13)
                .fontColor('#999999')
            }
            .width(200)
            .height(200)
            .justifyContent(FlexAlign.Center)
            .borderRadius(8)
            .backgroundColor('#F0F0F0')
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 视频展示区
        Column({ space: 8 }) {
          Text('视频预览')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          if (this.videoUri) {
            Video({ src: this.videoUri })
              .width(200)
              .height(200)
              .autoPlay(false)
              .controls(true)
              .borderRadius(8)
              .backgroundColor('#F0F0F0')
          } else {
            Column() {
              Text('暂无视频')
                .fontSize(13)
                .fontColor('#999999')
            }
            .width(200)
            .height(200)
            .justifyContent(FlexAlign.Center)
            .borderRadius(8)
            .backgroundColor('#F0F0F0')
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 模式选择
        Text('选择拍摄模式')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('拍照')
            .layoutWeight(1)
            .backgroundColor(this.selectedMode === 'PHOTO' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.selectedMode = 'PHOTO' })
          Button('录像')
            .layoutWeight(1)
            .backgroundColor(this.selectedMode === 'VIDEO' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.selectedMode = 'VIDEO' })
        }
        .width('90%')

        // 操作按钮
        Button('启动相机')
          .width('80%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .onClick(() => this.doPick())

        // 说明
        Column() {
          Text('resultUri 使用说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. saveUri 为空时，resultUri 为公共媒体路径')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 公共媒体路径可直接在 Image/Video 组件中使用')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. saveUri 有写权限时，resultUri 与 saveUri 相同')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
        }
        .width('90%')
        .backgroundColor('#FFF3CD')
        .borderRadius(8)
        .padding(12)

        // API 说明
        Column({ space: 4 }) {
          Text('API 说明')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('Image(resultUri) — 展示照片')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('Video({ src: resultUri }) — 展示视频')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
        }
        .width('90%')
        .alignItems(HorizontalAlign.Start)
        .margin({ left: 16, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }

  private doPick(): void {
    try {
      let context = getContext(this) as common.Context

      let pickerProfile: cameraPicker.PickerProfile = {
        cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK
      }

      this.resultText = '相机启动中...'

      let mediaTypes: Array<cameraPicker.PickerMediaType> =
        this.selectedMode === 'PHOTO' ? [cameraPicker.PickerMediaType.PHOTO] : [cameraPicker.PickerMediaType.VIDEO]

      cameraPicker.pick(context, mediaTypes, pickerProfile)
        .then((result: cameraPicker.PickerResult) => {
          if (result.resultCode === 0) {
            if (result.mediaType === 'photo') {
              this.photoUri = result.resultUri
              this.resultText = '照片已加载'
            } else {
              this.videoUri = result.resultUri
              this.resultText = '视频已加载'
            }
          } else {
            this.resultText = '拍摄失败或用户取消'
          }
        })
        .catch((error: BusinessError) => {
          this.resultText = `拍摄失败: [${error.code}] ${error.message}`
        })
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `启动相机异常: [${err.code}] ${err.message}`
    }
  }
}