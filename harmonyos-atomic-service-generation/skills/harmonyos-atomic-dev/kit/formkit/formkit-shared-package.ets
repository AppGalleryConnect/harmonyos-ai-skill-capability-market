/**
 * formkit-shared-package — 共包方式创建卡片
 * 卡片UI和元服务代码在同一个module内，编译到同一HAP包内
 * 元服务支持共包方式 (API 9+)
 */
import { formBindingData, formProvider, formInfo } from '@kit.FormKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { FormSharedState } from '../formability/FormSharedState'

@ComponentV2
export struct FormkitSharedPackage {
  @Local resultLog: string = '等待操作...'
  @Local temperature: string = '22'
  @Local weather: string = '晴'
  @Local updateTime: string = '10:30'
  @Local songProgress: number = 35

  private appendLog(msg: string): void {
    const now = new Date()
    const h = now.getHours().toString().padStart(2, '0')
    const m = now.getMinutes().toString().padStart(2, '0')
    const s = now.getSeconds().toString().padStart(2, '0')
    this.resultLog = `[${h}:${m}:${s}] ${msg}\n${this.resultLog}`
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('共包方式卡片')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 4 })

        Text('卡片UI和元服务代码在同一module内，编译到同一HAP包')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // ── 天气卡片 2×2 ──
        Text('天气卡片 2×2')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 24 })

        Column() {
          Row() {
            Text('☀').fontSize(22)
            Text('深圳').fontSize(14).fontColor('#FFFFFF').margin({ left: 6 })
            Blank()
            Text(this.updateTime).fontSize(10).fontColor('#FFFFFFAA')
          }.width('100%')

          Text(`${this.temperature}°`)
            .fontSize(40)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFFFFF')
            .margin({ top: 10 })

          Text(this.weather).fontSize(14).fontColor('#FFFFFFCC').margin({ top: 2 })

          Row() {
            Column() {
              Text('周一').fontSize(9).fontColor('#FFFFFF99')
              Text('22°').fontSize(11).fontColor('#FFFFFF')
            }.layoutWeight(1)
            Column() {
              Text('周二').fontSize(9).fontColor('#FFFFFF99')
              Text('24°').fontSize(11).fontColor('#FFFFFF')
            }.layoutWeight(1)
            Column() {
              Text('周三').fontSize(9).fontColor('#FFFFFF99')
              Text('19°').fontSize(11).fontColor('#FFFFFF')
            }.layoutWeight(1)
            Column() {
              Text('周四').fontSize(9).fontColor('#FFFFFF99')
              Text('21°').fontSize(11).fontColor('#FFFFFF')
            }.layoutWeight(1)
          }.width('100%').margin({ top: 14 })
        }
        .constraintSize({ minWidth: 160, maxWidth: 200 })
        .height(180)
        .padding(14)
        .borderRadius(20)
        .linearGradient({
          direction: GradientDirection.Bottom,
          colors: [['#4A90D9', 0], ['#357ABD', 0.5], ['#2C5F8A', 1]]
        })

        // ── 音乐卡片 2×4 ──
        Text('音乐卡片 2×4')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 24 })

        Column() {
          Text('♪ Now Playing').fontSize(11).fontColor('#FFFFFFAA')

          Text('夜曲').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#FFFFFF').margin({ top: 14 })
          Text('周杰伦').fontSize(14).fontColor('#FFFFFFCC').margin({ top: 4 })

          Progress({ value: this.songProgress, total: 100, type: ProgressType.Linear })
            .color('#FF6B6B')
            .backgroundColor('#FFFFFF22')
            .width('100%')
            .margin({ top: 18 })

          Row() {
            Text('|◀').fontSize(16).fontColor('#FFFFFF')
            Text('▶').fontSize(20).fontColor('#FFFFFF').margin({ left: 24, right: 24 })
            Text('▶|').fontSize(16).fontColor('#FFFFFF')
          }.margin({ top: 10 })
        }
        .width('65%')
        .height(200)
        .padding(16)
        .borderRadius(22)
        .linearGradient({
          direction: GradientDirection.Bottom,
          colors: [['#2D1B69', 0], ['#1A1A2E', 1]]
        })

        // ── 日程卡片 4×4 ──
        Text('日程卡片 4×4')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 24 })

        Column() {
          Row() {
            Text('今日日程').fontSize(16).fontWeight(FontWeight.Bold).fontColor('#333333')
            Blank()
            Text('3项').fontSize(12).fontColor('#999999')
          }.width('100%')

          Column({ space: 10 }) {
            Row() {
              Column().width(4).height(36).borderRadius(2).backgroundColor('#4A90D9')
              Column() {
                Text('09:00 - 团队晨会').fontSize(13).fontColor('#333333')
                Text('会议室 A301').fontSize(11).fontColor('#999999')
              }.alignItems(HorizontalAlign.Start).margin({ left: 8 })
            }.width('100%')
            Row() {
              Column().width(4).height(36).borderRadius(2).backgroundColor('#FF9800')
              Column() {
                Text('11:00 - 代码评审').fontSize(13).fontColor('#333333')
                Text('线上会议').fontSize(11).fontColor('#999999')
              }.alignItems(HorizontalAlign.Start).margin({ left: 8 })
            }.width('100%')
            Row() {
              Column().width(4).height(36).borderRadius(2).backgroundColor('#9C27B0')
              Column() {
                Text('14:00 - 设计同步').fontSize(13).fontColor('#333333')
                Text('设计工坊').fontSize(11).fontColor('#999999')
              }.alignItems(HorizontalAlign.Start).margin({ left: 8 })
            }.width('100%')
          }.width('100%').margin({ top: 12 })
        }
        .width('90%')
        .padding(16)
        .borderRadius(24)
        .backgroundColor(Color.White)
        .shadow({ radius: 12, color: '#15000000', offsetY: 4 })

        // ── 操作按钮 ──
        Row({ space: 10 }) {
          Button('更新天气数据')
            .fontSize(12)
            .onClick(() => {
              this.temperature = `${Math.floor(Math.random() * 15 + 15)}`
              this.updateTime = new Date().toLocaleTimeString()
              try {
                const data: Record<string, string> = {
                  'title': '天气预报',
                  'temperature': `${this.temperature}°`,
                  'city': '深圳',
                  'weather': this.weather,
                  'updateTime': this.updateTime
                }
                const bindingData = formBindingData.createFormBindingData(data)
                if (FormSharedState.formIds.length > 0) {
                  for (const fid of FormSharedState.formIds) {
                    formProvider.updateForm(fid, bindingData)
                  }
                  this.appendLog(`天气已同步到 ${FormSharedState.formIds.length} 张卡片: ${this.temperature}°`)
                } else {
                  this.appendLog(`天气预览已更新: ${this.temperature}°`)
                  this.appendLog('请先在桌面添加天气预报卡片以同步数据')
                }
              } catch (err) {
                const e = err as BusinessError
                this.appendLog(`错误: ${e.code} - ${e.message}`)
              }
            })

          Button('查询卡片')
            .fontSize(12)
            .onClick(() => {
              formProvider.getFormsInfo().then((forms: Array<formInfo.FormInfo>) => {
                if (forms.length === 0) {
                  this.appendLog('无已添加的卡片，请长按桌面添加天气预报卡片')
                } else {
                  this.appendLog(`已配置 ${forms.length} 张卡片`)
                  for (let i = 0; i < forms.length; i++) {
                    this.appendLog(`[${i}] name=${forms[i].name} module=${forms[i].moduleName}`)
                  }
                }
                this.appendLog(`已保存的formId数: ${FormSharedState.formIds.length}`)
              }).catch((err: BusinessError) => {
                this.appendLog(`查询失败(${err.code}): ${err.message}`)
              })
            })
        }
        .width('90%')
        .justifyContent(FlexAlign.Start)

        // ── 结果日志 ──
        Column() {
          Text(this.resultLog)
            .fontSize(12)
            .fontColor('#333333')
            .width('100%')
            .padding(10)
            .maxLines(8)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .alignItems(HorizontalAlign.Start)

        // ── 共包架构 ──
        Column() {
          Text('共包架构').fontSize(14).fontWeight(FontWeight.Bold).margin({ bottom: 6 })
          Text('┌── entry 模块 (HAP) ─────────┐').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  EntryAbility                │').fontSize(11).fontColor('#888').fontFamily('monospace')
          Text('│  ┌─ FormExtension ──────┐   │').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  │  FormAbility.ets      │   │').fontSize(11).fontColor('#2196F3').fontFamily('monospace')
          Text('│  │  WidgetCard.ets       │   │').fontSize(11).fontColor('#2196F3').fontFamily('monospace')
          Text('│  │  form_config.json     │   │').fontSize(11).fontColor('#2196F3').fontFamily('monospace')
          Text('│  └───────────────────────┘   │').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('└─────────────────────────────┘').fontSize(11).fontColor('#333').fontFamily('monospace')
        }
        .width('90%')
        .backgroundColor('#E3F2FD')
        .borderRadius(8)
        .padding(12)

        // ── module.json5 配置 ──
        Column() {
          Row() {
            Text('module.json5').fontSize(11).fontColor('#FFFFFF').fontWeight(FontWeight.Bold)
            Blank()
            Text('共包配置').fontSize(9).fontColor('#888888')
          }.width('100%').padding({ left: 10, right: 10, top: 8, bottom: 4 })
          Divider().color('#444444')
          Text('{\n' +
            '  "extensionAbilities": [{\n' +
            '    "name": "FormAbility",\n' +
            '    "srcEntry": "./ets/formability/FormAbility.ets",\n' +
            '    "type": "form",\n' +
            '    "exported": true,\n' +
            '    "metadata": [{\n' +
            '      "name": "ohos.extension.form",\n' +
            '      "resource": "$profile:form_config"\n' +
            '    }]\n' +
            '  }]\n' +
            '}')
            .fontSize(11)
            .fontColor('#D4D4D4')
            .fontFamily('monospace')
            .width('100%')
            .padding(10)
        }
        .width('90%')
        .backgroundColor('#1E1E1E')
        .borderRadius(8)

        // ── 说明 ──
        Column() {
          Text('元服务支持共包方式 (API 9+)')
            .fontSize(12).fontColor('#00B578').fontWeight(FontWeight.Medium).width('100%')
          Text('  卡片代码和元服务代码在同一模块').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  extensionAbilities 配置在 entry module.json5').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  支持静态卡片 + 动态卡片').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  一个模块最多 16 张卡片').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
        }
        .width('90%')
        .backgroundColor('#E8F5E9')
        .borderRadius(8)
        .padding(12)
        .margin({ bottom: 20 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)
    }
    .width('100%')
    .height('100%')
  }
}
