/**
 * formkit-info — formInfo 卡片信息与尺寸枚举
 * 展示 FormInfo 类型、FormDimension 枚举、FormState 枚举
 * 元服务兼容性：formInfo API 11+ 可用
 */
import { formInfo, formProvider } from '@kit.FormKit'
import { BusinessError } from '@kit.BasicServicesKit'

@ComponentV2
export struct FormkitInfo {
  @Local resultLog: string = '等待操作...'
  @Local formsCount: number = -1

  private appendLog(msg: string): void {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    this.resultLog = `[${time}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('formInfo 卡片信息与枚举')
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

        // FormDimension 尺寸枚举
        Text('1. FormDimension 卡片尺寸')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 6 }) {
          Row() {
            Column().width(40).height(40).backgroundColor('#E91E63').borderRadius(4)
            Text('Dimension_1_2 = 1 (1×2)')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
          Row() {
            Column().width(60).height(60).backgroundColor('#2196F3').borderRadius(4)
            Text('Dimension_2_2 = 2 (2×2)')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
          Row() {
            Column().width(120).height(60).backgroundColor('#4CAF50').borderRadius(4)
            Text('Dimension_2_4 = 3 (2×4)')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
          Row() {
            Column().width(120).height(120).backgroundColor('#FF9800').borderRadius(4)
            Text('Dimension_4_4 = 4 (4×4)')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
          Row() {
            Column().width(30).height(30).backgroundColor('#9C27B0').borderRadius(4)
            Text('DIMENSION_1_1 = 6 (1×1) API 11+')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
          Row() {
            Column().width(180).height(120).backgroundColor('#00BCD4').borderRadius(4)
            Text('DIMENSION_6_4 = 7 (6×4) API 12+')
              .fontSize(13).fontColor('#666666').margin({ left: 12 })
          }
        }
        .width('90%')
        .padding(12)
        .alignItems(HorizontalAlign.Start)

        // FormState 状态枚举
        Text('2. FormState 卡片状态')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Column({ space: 6 }) {
          Row() {
            Text('UNKNOWN = -1').fontSize(13).fontColor('#999999').width('40%')
            Text('不可用/未知状态').fontSize(13).fontColor('#666666')
          }
          Row() {
            Text('DEFAULT = 0').fontSize(13).fontColor('#FF9800').width('40%')
            Text('默认状态').fontSize(13).fontColor('#666666')
          }
          Row() {
            Text('READY = 1').fontSize(13).fontColor('#00B578').width('40%')
            Text('就绪状态').fontSize(13).fontColor('#666666')
          }
        }
        .width('90%')
        .padding(12)

        // 操作
        Text('3. 操作')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Button('查询当前卡片信息')
          .fontSize(12)
          .width('90%')
          .onClick(() => {
            try {
              formProvider.getFormsInfo().then((forms: Array<formInfo.FormInfo>) => {
                this.formsCount = forms.length
                this.appendLog(`卡片总数: ${forms.length}`)
                for (const f of forms) {
                  this.appendLog('---卡片信息---')
                  this.appendLog(`  name: ${f.name}`)
                  this.appendLog(`  bundleName: ${f.bundleName}`)
                  this.appendLog(`  moduleName: ${f.moduleName}`)
                  this.appendLog(`  abilityName: ${f.abilityName}`)
                  this.appendLog(`  displayName: ${f.displayName}`)
                  this.appendLog(`  type: ${f.type}`)
                  this.appendLog(`  isDefault: ${f.isDefault}`)
                  this.appendLog(`  updateEnabled: ${f.updateEnabled}`)
                  this.appendLog(`  defaultDimension: ${f.defaultDimension}`)
                }
                if (forms.length === 0) {
                  this.appendLog('提示: 需在 module.json5 中配置 extensionAbilities 并添加卡片后才能获取信息')
                }
              }).catch((err: BusinessError) => {
                this.appendLog(`错误: ${err.code} - ${err.message}`)
              })
            } catch (err) {
              const e = err as BusinessError
              this.appendLog(`异常: ${e.code} - ${e.message}`)
            }
          })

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
          Text('  formInfo.FormInfo — 卡片配置信息')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormDimension — 卡片尺寸枚举(1~7)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormState — 卡片状态(UNKNOWN/DEFAULT/READY)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormInfoFilter — 查询过滤条件')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.FormType — 卡片类型(JS/eTS)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('  formInfo.RunningFormInfo — 运行中卡片信息(API 20+)')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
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
