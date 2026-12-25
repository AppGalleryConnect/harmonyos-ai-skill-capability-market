/**
 * camera-kit-photo-only — 仅拍照模式
 * 演示单独选择拍照模式的相机选择器使用
 * 元服务API: 从API version 12开始支持在元服务中使用
 */
import { cameraPicker } from '@kit.CameraKit'
import { camera } from '@kit.CameraKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ObservedV2
class PhotoOnlyState {
  @Trace photoCount: number = 0
  @Trace resultText: string = '点击按钮启动拍照'
  @Trace resultCode: string = '--'
  @Trace resultUri: string = '--'
}

@Entry
@ComponentV2
struct CameraKitPhotoOnly {
  @Local state: PhotoOnlyState = new PhotoOnlyState()
  @Local resultText: string = '点击按钮启动拍照'
  @Local resultCode: string = '--'
  @Local resultUri: string = '--'
  @Local photoCount: number = 0

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('仅拍照模式')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('使用 PickerMediaType.PHOTO 单独选择拍照模式')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('拍摄结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
          Row() {
            Text('结果码: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.resultCode)
              .fontSize(12)
              .layoutWeight(1)
          }
          .width('100%')
          Row() {
            Text('文件URI: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.resultUri)
              .fontSize(12)
              .layoutWeight(1)
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
          .width('100%')
          Row() {
            Text('累计拍照: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.photoCount} 次`)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 操作按钮
        Button('启动相机拍照')
          .width('80%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .onClick(() => this.doPhotoPick())

        // 说明
        Column() {
          Text('仅拍照模式特点')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. mediaTypes 仅传入 PickerMediaType.PHOTO')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 相机界面仅显示拍照功能，隐藏录像按钮')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 适用于只需要拍照能力的场景')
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
          Text('cameraPicker.PickerMediaType.PHOTO')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('mediaTypes: [cameraPicker.PickerMediaType.PHOTO]')
            .fontSize(12)
            .fontColor('#666666')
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

  private doPhotoPick(): void {
    try {
      let context = getContext(this) as common.Context

      let pickerProfile: cameraPicker.PickerProfile = {
        cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK
      }

      this.resultText = '相机启动中...'

      cameraPicker.pick(context, [cameraPicker.PickerMediaType.PHOTO], pickerProfile)
        .then((result: cameraPicker.PickerResult) => {
          this.resultCode = result.resultCode === 0 ? '成功(0)' : '失败(-1)'
          this.resultUri = result.resultUri
          if (result.resultCode === 0) {
            this.photoCount++
            this.resultText = `拍照成功，已保存 (${this.photoCount}次)`
          } else {
            this.resultText = '拍照失败或用户取消'
          }
        })
        .catch((error: BusinessError) => {
          this.resultText = `拍照失败: [${error.code}] ${error.message}`
        })
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `启动相机异常: [${err.code}] ${err.message}`
    }
  }
}