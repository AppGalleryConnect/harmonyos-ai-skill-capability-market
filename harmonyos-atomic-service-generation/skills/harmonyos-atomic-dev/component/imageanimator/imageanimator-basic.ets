/**
 * imageanimator-basic — ImageAnimator 基础用法
 * 展示 images, state, duration, reverse, iterations, fillMode, fixedSize 及事件回调
 * 元服务兼容性：ImageAnimator 从 API 11+ 可用
 */
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ImageAnimatorBasic {
  @Local resultLog: string = '等待操作...'
  @Local animState: AnimationStatus = AnimationStatus.Initial
  @Local isReverse: boolean = false
  @Local iterationCount: number = 1
  @Local animDuration: number = 2000

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  // 使用系统图标资源模拟帧动画
  private frames: Array<ImageFrameInfo> = [
    { src: $r('sys.media.ohos_ic_public_copy') },
    { src: $r('sys.media.ohos_ic_public_edit') },
    { src: $r('sys.media.ohos_ic_public_remove') },
    { src: $r('sys.media.ohos_save_button_filled') }
  ]

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('ImageAnimator 帧动画')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultLog)
            .fontSize(13)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
            .maxLines(12)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ---- 动画区域 ----
        Column() {
          ImageAnimator()
            .images(this.frames)
            .duration(this.animDuration)
            .state(this.animState)
            .reverse(this.isReverse)
            .fillMode(FillMode.None)
            .iterations(this.iterationCount)
            .fixedSize(true)
            .width(200)
            .height(200)
            .backgroundColor('#F0F0F0')
            .borderRadius(12)
            .onStart(() => {
              this.appendLog('事件: onStart — 动画开始')
            })
            .onPause(() => {
              this.appendLog('事件: onPause — 动画暂停')
            })
            .onRepeat(() => {
              this.appendLog('事件: onRepeat — 动画重复')
            })
            .onCancel(() => {
              this.appendLog('事件: onCancel — 动画取消')
            })
            .onFinish(() => {
              this.appendLog('事件: onFinish — 动画完成')
              this.animState = AnimationStatus.Stopped
            })
        }
        .width('90%')
        .alignItems(HorizontalAlign.Center)
        .padding(12)
        .backgroundColor(Color.White)
        .borderRadius(12)

        // ---- 播放控制 ----
        Text('播放控制')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('播放')
            .fontSize(13)
            .onClick(() => {
              this.animState = AnimationStatus.Running
              this.appendLog('操作: 设置 Running')
            })
          Button('暂停')
            .fontSize(13)
            .onClick(() => {
              this.animState = AnimationStatus.Paused
              this.appendLog('操作: 设置 Paused')
            })
          Button('停止')
            .fontSize(13)
            .onClick(() => {
              this.animState = AnimationStatus.Stopped
              this.appendLog('操作: 设置 Stopped')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 方向与次数 ----
        Text('方向与次数')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button(this.isReverse ? '逆序 ✓' : '正序')
            .fontSize(13)
            .onClick(() => {
              this.isReverse = !this.isReverse
              this.appendLog(`方向: ${this.isReverse ? '逆序' : '正序'}`)
            })
          Button('播放1次')
            .fontSize(13)
            .onClick(() => {
              this.iterationCount = 1
              this.appendLog('次数: 1')
            })
          Button('无限循环')
            .fontSize(13)
            .onClick(() => {
              this.iterationCount = -1
              this.appendLog('次数: -1 (无限)')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // ---- 时长控制 ----
        Text('播放时长')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 12 })

        Row({ space: 12 }) {
          Button('1000ms')
            .fontSize(13)
            .onClick(() => {
              this.animDuration = 1000
              this.appendLog('时长: 1000ms')
            })
          Button('2000ms')
            .fontSize(13)
            .onClick(() => {
              this.animDuration = 2000
              this.appendLog('时长: 2000ms')
            })
          Button('4000ms')
            .fontSize(13)
            .onClick(() => {
              this.animDuration = 4000
              this.appendLog('时长: 4000ms')
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceAround)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('ImageAnimator (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  ImageAnimator()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .images(Array<ImageFrameInfo>)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .state(AnimationStatus) — Initial/Running/Paused/Stopped')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .duration(ms) / .reverse(bool) / .iterations(n)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .fillMode(FillMode) / .fixedSize(bool)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  .onStart / .onPause / .onRepeat / .onCancel / .onFinish')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('ImageFrameInfo: { src, width?, height?, top?, left?, duration? }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: images 不支持动态更新')
            .fontSize(12)
            .fontColor('#FF6B00')
            .width('100%')
            .margin({ top: 4 })
        }
        .width('90%')
        .backgroundColor('#FFF9E6')
        .borderRadius(8)
        .padding(12)
        .margin({ top: 8, bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}
