/**
 * camera-kit-video-duration — 视频录制时长控制
 * 演示使用 PickerProfile.videoDuration 控制视频录制最大时长
 * 元服务API: 从API version 12开始支持在元服务中使用
 */
import { cameraPicker } from '@kit.CameraKit'
import { camera } from '@kit.CameraKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct CameraKitVideoDuration {
  @Local resultText: string = '选择时长限制后启动录像'
  @Local resultCode: string = '--'
  @Local resultUri: string = '--'
  @Local resultMediaType: string = '--'
  @Local durationLimit: number = 30
  @Local recordCount: number = 0

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('视频录制时长控制')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('使用 PickerProfile.videoDuration 限制录制时长')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('录制结果')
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
            Text('媒体类型: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.resultMediaType)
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
            Text('累计录制: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(`${this.recordCount} 次`)
              .fontSize(12)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 时长限制选择
        Text('录制时长限制（秒）')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button('不限')
            .layoutWeight(1)
            .backgroundColor(this.durationLimit === 0 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.durationLimit = 0 })
          Button('10秒')
            .layoutWeight(1)
            .backgroundColor(this.durationLimit === 10 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.durationLimit = 10 })
          Button('15秒')
            .layoutWeight(1)
            .backgroundColor(this.durationLimit === 15 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.durationLimit = 15 })
        }
        .width('90%')

        Row({ space: 8 }) {
          Button('30秒')
            .layoutWeight(1)
            .backgroundColor(this.durationLimit === 30 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.durationLimit = 30 })
          Button('60秒')
            .layoutWeight(1)
            .backgroundColor(this.durationLimit === 60 ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.durationLimit = 60 })
        }
        .width('90%')
        .margin({ top: -8 })

        // 当前选择展示
        Text(`当前设置: ${this.durationLimit === 0 ? '不限时长' : this.durationLimit + '秒'}`)
          .fontSize(13)
          .fontColor('#007DFF')
          .margin({ top: 8 })

        // 操作按钮
        Button('启动相机录像')
          .width('80%')
          .backgroundColor('#007DFF')
          .borderRadius(8)
          .onClick(() => this.doVideoPick())

        // 说明
        Column() {
          Text('videoDuration 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. videoDuration 为 0 时，不限制录制时长')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 设置时长后，系统相机会显示倒计时')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. 适用于短视频拍摄、限时视频等场景')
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
          Text('PickerProfile.videoDuration: number')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('单位：秒，默认为0（不限制）')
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

  private doVideoPick(): void {
    try {
      let context = getContext(this) as common.Context

      let pickerProfile: cameraPicker.PickerProfile = {
        cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK,
        videoDuration: this.durationLimit
      }

      this.resultText = '相机启动中...'

      cameraPicker.pick(context, [cameraPicker.PickerMediaType.VIDEO], pickerProfile)
        .then((result: cameraPicker.PickerResult) => {
          this.resultCode = result.resultCode === 0 ? '成功(0)' : '失败(-1)'
          this.resultUri = result.resultUri
          this.resultMediaType = result.mediaType
          if (result.resultCode === 0) {
            this.recordCount++
            this.resultText = `录制成功，视频已保存 (${this.recordCount}次)`
          } else {
            this.resultText = '录制失败或用户取消'
          }
        })
        .catch((error: BusinessError) => {
          this.resultText = `录制失败: [${error.code}] ${error.message}`
        })
    } catch (error) {
      const err = error as BusinessError
      this.resultText = `启动相机异常: [${err.code}] ${err.message}`
    }
  }
}