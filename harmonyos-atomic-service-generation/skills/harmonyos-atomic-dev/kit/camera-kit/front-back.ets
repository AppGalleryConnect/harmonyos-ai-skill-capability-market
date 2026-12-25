/**
 * camera-kit-front-back — 前后相机切换
 * 演示使用 PickerProfile.cameraPosition 在前后相机之间切换
 * 元服务API: 从API version 12开始支持在元服务中使用
 */
import { cameraPicker } from '@kit.CameraKit'
import { camera } from '@kit.CameraKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CameraKitFrontBack {
  @Local resultText: string = '选择相机位置后启动'
  @Local resultCode: string = '--'
  @Local selectedCamera: camera.CameraPosition = camera.CameraPosition.CAMERA_POSITION_BACK
  @Local photoUri: string = ''

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('前后相机切换')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('使用 PickerProfile.cameraPosition 指定前后相机')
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
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 照片预览
        if (this.photoUri) {
          Image(this.photoUri)
            .width(200)
            .height(200)
            .objectFit(ImageFit.Cover)
            .borderRadius(8)
            .margin({ top: -8 })
        }

        // 相机选择
        Text('选择相机')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 12 }) {
          Row({ space: 16 }) {
            Circle()
              .width(60)
              .height(60)
              .fill(this.selectedCamera === camera.CameraPosition.CAMERA_POSITION_BACK ? '#007DFF' : '#E0E0E0')
              .onClick(() => { this.selectedCamera = camera.CameraPosition.CAMERA_POSITION_BACK })
            Column({ space: 4 }) {
              Text('后置相机')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Text('CAMERA_POSITION_BACK')
                .fontSize(10)
                .fontColor('#999999')
            }
            .alignItems(HorizontalAlign.Start)
          }

          Row({ space: 16 }) {
            Circle()
              .width(60)
              .height(60)
              .fill(this.selectedCamera === camera.CameraPosition.CAMERA_POSITION_FRONT ? '#007DFF' : '#E0E0E0')
              .onClick(() => { this.selectedCamera = camera.CameraPosition.CAMERA_POSITION_FRONT })
            Column({ space: 4 }) {
              Text('前置相机')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
              Text('CAMERA_POSITION_FRONT')
                .fontSize(10)
                .fontColor('#999999')
            }
            .alignItems(HorizontalAlign.Start)
          }
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F8F8F8')
        .borderRadius(12)

        // 当前选择展示
        Row() {
          Text('当前选择: ')
            .fontSize(13)
            .fontColor('#999999')
          Text(this.selectedCamera === camera.CameraPosition.CAMERA_POSITION_BACK ? '后置相机' : '前置相机')
            .fontSize(13)
            .fontColor('#007DFF')
        }
        .margin({ top: -8 })

        // 操作按钮
        Button('启动相机')
          .width('80%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .onClick(() => this.doPick())

        // 说明
        Column() {
          Text('cameraPosition 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. CAMERA_POSITION_BACK — 后置摄像头')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. CAMERA_POSITION_FRONT — 前置摄像头（自拍）')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 首次启动时系统相机仍会请求权限')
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
          Text('pickerProfile.cameraPosition = camera.CameraPosition.CAMERA_POSITION_BACK')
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
        cameraPosition: this.selectedCamera
      }

      this.resultText = '相机启动中...'

      cameraPicker.pick(context, [cameraPicker.PickerMediaType.PHOTO], pickerProfile)
        .then((result: cameraPicker.PickerResult) => {
          this.resultCode = result.resultCode === 0 ? '成功(0)' : '失败(-1)'
          if (result.resultCode === 0) {
            this.photoUri = result.resultUri
            this.resultText = '拍摄成功'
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