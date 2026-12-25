/**
 * share-button — 元服务分享Button（FunctionalButton）
 * FunctionalButton + OpenType.SHARE — 从 API version 20 起支持
 * 通过页面内嵌按钮拉起元服务分享页面
 */
import { FunctionalButton, functionalButtonComponentManager } from '@kit.ScenarioFusionKit'
import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct ShareButton {
  @Local resultText: string = '等待操作'
  @Local shareDescription: string = '快来看看这个精彩的元服务内容！'
  @Local sharePreviewUri: string = ''
  @Local buttonLabel: string = '元服务分享'
  @Local fontSize: number = 20

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('元服务分享 Button')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        Text('FunctionalButton(OpenType.SHARE) — 页面内嵌分享按钮')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // 结果展示
        Column({ space: 8 }) {
          Text('执行结果')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text(this.resultText)
            .fontSize(13)
            .fontColor(this.resultText.includes('成功') ? '#00B578' :
              (this.resultText.includes('失败') || this.resultText.includes('错误') ? '#E84026' : '#333333'))
            .width('100%')
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#F5F5F5')
        .borderRadius(12)
        .alignItems(HorizontalAlign.Start)

        // 参数控制区
        Text('分享参数配置')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 12 }) {
          Row() {
            Text('按钮文字:')
              .fontSize(14)
              .width(80)
            TextInput({ text: this.buttonLabel, placeholder: '按钮文字' })
              .layoutWeight(1)
              .onChange((value: string) => {
                this.buttonLabel = value
              })
          }
          .width('100%')

          Row() {
            Text('分享描述:')
              .fontSize(14)
              .width(80)
            TextInput({ text: this.shareDescription, placeholder: '分享描述' })
              .layoutWeight(1)
              .onChange((value: string) => {
                this.shareDescription = value
              })
          }
          .width('100%')

          Row() {
            Text('预览URI:')
              .fontSize(14)
              .width(80)
            TextInput({ text: this.sharePreviewUri, placeholder: '缩略图 URI（可选）' })
              .layoutWeight(1)
              .onChange((value: string) => {
                this.sharePreviewUri = value
              })
          }
          .width('100%')

          Row() {
            Text('字号:')
              .fontSize(14)
              .width(80)
            Slider({
              value: this.fontSize,
              min: 12,
              max: 32,
              step: 2
            })
              .layoutWeight(1)
              .onChange((value: number) => {
                this.fontSize = value
              })
            Text(`${this.fontSize}`)
              .fontSize(14)
              .width(40)
              .textAlign(TextAlign.End)
          }
          .width('100%')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#F9F9F9')
        .borderRadius(8)

        // FunctionalButton 组件
        Text('FunctionalButton 组件')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          FunctionalButton({
            params: {
              openType: functionalButtonComponentManager.OpenType.SHARE,
              label: this.buttonLabel,
              shareParam: {
                previewUri: this.sharePreviewUri,
                description: this.shareDescription,
              },
              styleOption: {
                styleConfig: new functionalButtonComponentManager.ButtonConfig()
                  .fontSize(this.fontSize)
              },
            },
            controller: new functionalButtonComponentManager.FunctionalButtonController()
              .onShare((err) => {
                if (err) {
                  this.resultText = `分享失败: [${err.code}] ${err.message}`
                  return
                }
                this.resultText = '成功拉起分享页面'
              })
          })
        }
        .width('90%')
        .padding(16)
        .backgroundColor('#FFFFFF')
        .borderRadius(12)
        .shadow({ radius: 4, color: '#1A000000', offsetX: 0, offsetY: 2 })

        // 注意事项
        Column({ space: 8 }) {
          Text('注意事项')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
          Text('1. 该组件仅在已发布的元服务中可正常使用')
            .fontSize(12)
            .fontColor('#666666')
          Text('2. 调试模式可能返回 10004/10006/10008 错误码')
            .fontSize(12)
            .fontColor('#666666')
          Text('3. openType 必须设置为 OpenType.SHARE')
            .fontSize(12)
            .fontColor('#666666')
          Text('4. controller 必须使用 onShare 回调')
            .fontSize(12)
            .fontColor('#666666')
          Text('5. 需先完成开发准备并发布元服务')
            .fontSize(12)
            .fontColor('#666666')
        }
        .width('90%')
        .padding(12)
        .backgroundColor('#FFF8E1')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // API 说明
        Text('API 说明')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 4 }) {
          Text('import { FunctionalButton,')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  functionalButtonComponentManager }')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('  from "@kit.ScenarioFusionKit"')
            .fontSize(12)
            .fontColor('#007DFF')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('FunctionalButton({')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  params: {')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    openType: OpenType.SHARE,')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    label: "元服务分享",')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    shareParam: { previewUri, description },')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    styleOption: { styleConfig: ButtonConfig() }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  },')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('  controller: FunctionalButtonController()')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('    .onShare((err) => { ... })')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('})')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
          Text('')
            .fontSize(8)
          Text('元服务API: 从 API version 20 起支持')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
          Text('Kit: @kit.ScenarioFusionKit')
            .fontSize(12)
            .fontColor('#00B578')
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
}
