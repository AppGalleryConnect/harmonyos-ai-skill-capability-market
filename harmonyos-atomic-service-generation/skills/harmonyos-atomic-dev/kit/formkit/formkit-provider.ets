/**
 * formkit-provider — formProvider 卡片提供方接口
 * 展示 formProvider.getFormsInfo / setFormNextRefreshTime 等 API
 * 元服务兼容性：formProvider API 11+ 可用
 */
import { formProvider, formInfo, formBindingData } from '@kit.FormKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct FormkitProvider {
  @Local resultLog: string = '等待操作...'
  @Local refreshMinute: number = 5

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('formProvider 卡片提供方')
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

        // getFormsInfo
        Text('1. 查询卡片信息')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('getFormsInfo 查询全部')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              formProvider.getFormsInfo().then((forms: Array<formInfo.FormInfo>) => {
                if (forms.length === 0) {
                  this.appendLog('当前无已添加的卡片')
                } else {
                  this.appendLog(`查询到 ${forms.length} 张卡片`)
                  for (const f of forms) {
                    this.appendLog(`  [${f.name}] bundle=${f.bundleName} module=${f.moduleName} dimension=${f.defaultDimension}`)
                  }
                }
              }).catch((err: BusinessError) => {
                this.appendLog(`getFormsInfo 错误: ${err.code} - ${err.message}`)
              })
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`异常: ${e.code} - ${e.message}`)
            }
          })

        Button('getFormsInfo 带过滤条件')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              const filter: formInfo.FormInfoFilter = {
                moduleName: 'entry'
              }
              formProvider.getFormsInfo(filter).then((forms: Array<formInfo.FormInfo>) => {
                this.appendLog(`entry模块卡片数: ${forms.length}`)
              }).catch((err: BusinessError) => {
                this.appendLog(`getFormsInfo(filter) 错误: ${err.code} - ${err.message}`)
              })
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`异常: ${e.code} - ${e.message}`)
            }
          })

        // setFormNextRefreshTime
        Text('2. 设置卡片定时刷新')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 12 }) {
          Text(`刷新间隔: ${this.refreshMinute}分钟`)
            .fontSize(13)
            .fontColor('#666666')
          Button('+5')
            .fontSize(12)
            .onClick(() => {
              this.refreshMinute = Math.min(this.refreshMinute + 5, 60)
              this.appendLog(`刷新间隔 → ${this.refreshMinute}分钟`)
            })
          Button('-5')
            .fontSize(12)
            .onClick(() => {
              this.refreshMinute = Math.max(this.refreshMinute - 5, 5)
              this.appendLog(`刷新间隔 → ${this.refreshMinute}分钟`)
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        Row({ space: 10 }) {
          TextInput({ placeholder: '输入 formId' })
            .type(InputType.Normal)
            .fontSize(13)
            .layoutWeight(1)
            .id('formIdInput1')

          Button('setFormNextRefreshTime')
            .fontSize(12)
            .onClick(() => {
              try {
                this.appendLog('setFormNextRefreshTime: 需要有效的 formId (从 getFormsInfo 获取)')
                this.appendLog(`最小刷新间隔为5分钟，设置值: ${this.refreshMinute}`)
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`异常: ${e.code} - ${e.message}`)
              }
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // updateForm
        Text('3. 更新卡片数据')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row({ space: 10 }) {
          TextInput({ placeholder: '输入 formId' })
            .type(InputType.Normal)
            .fontSize(13)
            .layoutWeight(1)
            .id('formIdInput2')

          Button('updateForm 更新')
            .fontSize(12)
            .onClick(() => {
              try {
                const formData: Record<string, string> = {
                  'title': '卡片更新',
                  'content': `更新于 ${new Date().toLocaleTimeString()}`
                }
                const bindingData = formBindingData.createFormBindingData(formData)
                this.appendLog('createFormBindingData 成功，数据已准备')
                this.appendLog(`数据: ${JSON.stringify(formData)}`)
                this.appendLog('updateForm: 需要有效的 formId')
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`异常: ${e.code} - ${e.message}`)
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
          Text('  formProvider.getFormsInfo(filter?) — 查询卡片信息')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formProvider.updateForm(formId, bindingData) — 更新卡片')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formProvider.setFormNextRefreshTime(formId, min) — 定时刷新')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formBindingData.createFormBindingData(obj) — 创建绑定数据')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormInfo — 卡片信息类型')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormDimension — 卡片尺寸枚举')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormState — 卡片状态枚举')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('注意: updateForm/setFormNextRefreshTime 需要有效 formId')
            .fontSize(12)
            .fontColor('#FF9800')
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
