/**
 * formkit-binding-data — formBindingData 卡片数据绑定
 * 展示 formBindingData.createFormBindingData 创建卡片绑定数据
 * 元服务兼容性：formBindingData API 11+ 可用
 */
import { formBindingData } from '@kit.FormKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct FormkitBindingData {
  @Local resultLog: string = '等待操作...'
  @Local titleVal: string = '天气预报'
  @Local contentVal: string = '今日晴，22°C'
  @Local extraVal: string = '空气质量：优'

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('formBindingData 卡片数据')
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
            .maxLines(15)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // 卡片数据预览
        Text('1. 卡片数据预览')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column() {
          Text('┌─────────────────────┐')
            .fontSize(14)
            .fontColor('#333333')
            .fontFamily('monospace')
          Text(`│ ${this.titleVal}`)
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor('#333333')
            .margin({ left: 24 })
          Text(`│ ${this.contentVal}`)
            .fontSize(14)
            .fontColor('#666666')
            .margin({ left: 24, top: 4 })
          Text(`│ ${this.extraVal}`)
            .fontSize(12)
            .fontColor('#999999')
            .margin({ left: 24, top: 4 })
          Text('└─────────────────────┘')
            .fontSize(14)
            .fontColor('#333333')
            .fontFamily('monospace')
        }
        .width('90%')
        .backgroundColor('#E8F5E9')
        .borderRadius(12)
        .padding(16)
        .alignItems(HorizontalAlign.Start)

        // 编辑区
        Text('2. 编辑卡片数据')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 8 }) {
          Text('标题:')
            .fontSize(13)
            .fontColor('#666666')
            .alignSelf(ItemAlign.Start)
          TextInput({ text: this.titleVal, placeholder: '卡片标题' })
            .fontSize(13)
            .onChange((val: string) => {
              this.titleVal = val
            })

          Text('内容:')
            .fontSize(13)
            .fontColor('#666666')
            .alignSelf(ItemAlign.Start)
          TextInput({ text: this.contentVal, placeholder: '卡片内容' })
            .fontSize(13)
            .onChange((val: string) => {
              this.contentVal = val
            })

          Text('附加信息:')
            .fontSize(13)
            .fontColor('#666666')
            .alignSelf(ItemAlign.Start)
          TextInput({ text: this.extraVal, placeholder: '附加信息' })
            .fontSize(13)
            .onChange((val: string) => {
              this.extraVal = val
            })
        }
        .width('90%')

        // 操作按钮
        Text('3. 操作')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          Button('创建 Object 数据')
            .fontSize(12)
            .onClick(() => {
              try {
                const formData: Record<string, string> = {
                  'title': this.titleVal,
                  'content': this.contentVal,
                  'extra': this.extraVal
                }
                const bindingData = formBindingData.createFormBindingData(formData)
                this.appendLog('createFormBindingData(Object) 成功')
                this.appendLog(`数据: ${JSON.stringify(formData)}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('创建 String 数据')
            .fontSize(12)
            .onClick(() => {
              try {
                const jsonStr = JSON.stringify({
                  'title': this.titleVal,
                  'content': this.contentVal
                })
                const bindingData = formBindingData.createFormBindingData(jsonStr)
                this.appendLog('createFormBindingData(string) 成功')
                this.appendLog(`JSON: ${jsonStr}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('可用 API (元服务 API 11+):')
            .fontSize(12)
            .fontColor('#00B578')
            .fontWeight(FontWeight.Medium)
            .width('100%')
          Text('  formBindingData.createFormBindingData(obj) — 创建绑定数据')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  参数: Object | string — 卡片要展示的数据')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  返回: FormBindingData { data, proxies? }')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  data — 卡片展示数据(Object)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  proxies — 代理刷新订阅信息(API 10+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('卡片数据通过 $绑定 到卡片 UI 模板中显示')
            .fontSize(12)
            .fontColor('#999999')
            .width('100%')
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
