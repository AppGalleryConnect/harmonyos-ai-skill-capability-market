/**
 * toubo-cast-picker — 投播设备选择器组件
 * AVCastPicker 投播组件，提供设备发现认证连接的统一入口
 * 元服务API: API 12+ 支持 AVCastPicker 组件
 */
import { AVCastPicker, AVCastPickerState } from '@kit.AVSessionKit'
import { avSession } from '@kit.AVSessionKit'
import { BusinessError } from '@kit.BasicServicesKit'

@Entry
@ComponentV2
struct TouboCastPicker {
  @Local pickerState: string = '未显示'
  @Local pickerColor: string = '#FF6B6B'
  @Local sessionType: string = 'video'
  @Local useCustomStyle: boolean = false

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('投播设备选择器')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('AVCastPicker — 系统级设备切换、投播能力选择入口')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 状态展示
        Column({ space: 8 }) {
          Text('组件状态')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.pickerState)
            .fontSize(13)
            .fontColor('#00B578')
            .width('100%')
          Row() {
            Text('类型: ')
              .fontSize(12)
              .fontColor('#999999')
            Text(this.sessionType)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
          }
          .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 会话类型选择
        Text('会话类型')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Button('视频')
            .layoutWeight(1)
            .fontSize(12)
            .backgroundColor(this.sessionType === 'video' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.sessionType = 'video' })
          Button('音频')
            .layoutWeight(1)
            .fontSize(12)
            .backgroundColor(this.sessionType === 'audio' ? '#007DFF' : '#CCCCCC')
            .borderRadius(8)
            .onClick(() => { this.sessionType = 'audio' })
        }
        .width('90%')

        // 颜色选择
        Text('组件颜色')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 8 }) {
          Button({ type: ButtonType.Circle }) {
            Row().width(10).height(10).backgroundColor('#FF6B6B').borderRadius(5)
          }
          .width(36)
          .height(36)
          .backgroundColor('#F5F5F5')
          .onClick(() => { this.pickerColor = '#FF6B6B' })
          .border(this.pickerColor === '#FF6B6B' ? { width: 2, color: '#007DFF' } : {})

          Button({ type: ButtonType.Circle }) {
            Row().width(10).height(10).backgroundColor('#4ECDC4').borderRadius(5)
          }
          .width(36)
          .height(36)
          .backgroundColor('#F5F5F5')
          .onClick(() => { this.pickerColor = '#4ECDC4' })
          .border(this.pickerColor === '#4ECDC4' ? { width: 2, color: '#007DFF' } : {})

          Button({ type: ButtonType.Circle }) {
            Row().width(10).height(10).backgroundColor('#45B7D1').borderRadius(5)
          }
          .width(36)
          .height(36)
          .backgroundColor('#F5F5F5')
          .onClick(() => { this.pickerColor = '#45B7D1' })
          .border(this.pickerColor === '#45B7D1' ? { width: 2, color: '#007DFF' } : {})
        }
        .justifyContent(FlexAlign.Center)
        .padding({ left: '5%' })

        // 自定义样式切换
        Row() {
          Text('自定义样式')
            .fontSize(14)
          Toggle({ type: ToggleType.Switch, isOn: this.useCustomStyle })
            .onChange((isOn: boolean) => {
              this.useCustomStyle = isOn
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.SpaceBetween)
        .alignItems(VerticalAlign.Center)

        // 投播选择器展示
        Column({ space: 12 }) {
          Text('投播组件')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')

          if (this.useCustomStyle) {
            this.customPickerBuilder()
          } else {
            AVCastPicker({
              normalColor: this.pickerColor,
              sessionType: this.sessionType,
              onStateChange: (state: AVCastPickerState) => { this.handlePickerStateChange(state) }
            })
              .width(48)
              .height(48)
          }

          Text('点击上方图标拉起投播设备选择面板')
            .fontSize(12)
            .fontColor('#999999')
        }
        .width('90%')
        .padding(20)
        .backgroundColor('#FAFAFA')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Center)

        // 提示信息
        Column({ space: 4 }) {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 4 })
          Text('1. 元服务 API 12+ 支持 AVCastPicker')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('2. 需先创建并激活 AVSession')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('3. setExtras({ requireAbilityList: [\'url-cast\'] }) 必须设置')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('4. 需正确配置 AVMetadata 和 extras')
            .fontSize(12)
            .fontColor('#996600')
            .width('100%')
          Text('5. 使用期间确保 avsession 对象不被销毁')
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
          Text('// 导入投播组件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('import { AVCastPicker, AVCastPickerState } from \'@kit.AVSessionKit\'')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('// 创建组件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('AVCastPicker({')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  normalColor: Color.Red,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  activeColor: Color.Green,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  onStateChange: (state: AVCastPickerState) => {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    if (state === AVCastPickerState.STATE_APPEARING) {')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('      // 面板显示中')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('    }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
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

  @Builder
  customPickerBuilder() {
    Column() {
      Image($r('app.media.startIcon'))
        .width(48)
        .height(48)
        .fillColor(this.pickerColor)
    }
    .justifyContent(FlexAlign.Center)
  }

  private handlePickerStateChange(state: AVCastPickerState): void {
    if (state === AVCastPickerState.STATE_APPEARING) {
      this.pickerState = '面板显示中'
    } else if (state === AVCastPickerState.STATE_DISAPPEARING) {
      this.pickerState = '面板已消失'
    }
  }
}
