/**
 * formkit-independent-package — 独立包方式创建卡片
 * 卡片UI和元服务代码在不同module内，编译产物分为卡片包和元服务包
 * 元服务支持独立包方式 (API 20+)
 * entry 配置 formWidgetModule → library，library 配置 formExtensionModule → entry
 */
import { formBindingData, formProvider, formInfo } from '@kit.FormKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { FormSharedState } from '../formability/FormSharedState'

@ComponentV2
export struct FormkitIndependentPackage {
  @Local resultLog: string = '等待操作...'
  @Local steps: number = 6842
  @Local calorie: string = '236'
  @Local distance: string = '4.2'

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
        Text('独立包方式卡片')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 4 })

        Text('卡片UI和元服务代码在不同module，编译产物分为卡片包和元服务包')
          .fontSize(13)
          .fontColor('#666666')
          .width('90%')
          .textAlign(TextAlign.Center)

        // ── 运动卡片 2×2 ──
        Text('运动卡片 2×2 (来自 library 模块)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 24 })

        Column() {
          Row() {
            Text('今日运动').fontSize(12).fontColor('#FFFFFFAA')
            Blank()
            Text('目标: 10000').fontSize(10).fontColor('#FFFFFF88')
          }.width('100%')

          Text(`${this.steps}`)
            .fontSize(42)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFFFFF')
            .margin({ top: 8 })

          Text('步').fontSize(12).fontColor('#FFFFFFAA').margin({ top: 2 })

          Row() {
            Column() {
              Text(this.distance).fontSize(16).fontWeight(FontWeight.Bold).fontColor('#FFFFFF')
              Text('公里').fontSize(10).fontColor('#FFFFFFAA')
            }.layoutWeight(1)
            Column() {
              Text(this.calorie).fontSize(16).fontWeight(FontWeight.Bold).fontColor('#FFFFFF')
              Text('千卡').fontSize(10).fontColor('#FFFFFFAA')
            }.layoutWeight(1)
            Column() {
              Text('48').fontSize(16).fontWeight(FontWeight.Bold).fontColor('#FFFFFF')
              Text('分钟').fontSize(10).fontColor('#FFFFFFAA')
            }.layoutWeight(1)
          }.width('100%').margin({ top: 14 })

          Progress({ value: this.steps, total: 10000, type: ProgressType.Linear })
            .color('#69F0AE')
            .backgroundColor('#FFFFFF22')
            .width('100%')
            .margin({ top: 12 })
        }
        .constraintSize({ minWidth: 160, maxWidth: 200 })
        .height(200)
        .padding(14)
        .borderRadius(20)
        .linearGradient({
          direction: GradientDirection.Bottom,
          colors: [['#1B5E20', 0], ['#2E7D32', 0.5], ['#388E3C', 1]]
        })

        // ── 快捷操作卡片 4×4 ──
        Text('快捷操作卡片 4×4 (来自 library 模块)')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 24 })

        Column() {
          Text('智能家居').fontSize(16).fontWeight(FontWeight.Bold).fontColor('#333333').width('100%')

          Column({ space: 10 }) {
            Row() {
              Row() {
                Column() {
                  Text('💡').fontSize(20)
                  Text('客厅灯').fontSize(11).fontColor('#666').margin({ top: 2 })
                }
                .width(70)
                .height(70)
                .borderRadius(12)
                .backgroundColor('#FFF8E1')
                .justifyContent(FlexAlign.Center)
                .alignItems(HorizontalAlign.Center)

                Column() {
                  Text('🌡').fontSize(20)
                  Text('空调').fontSize(11).fontColor('#666').margin({ top: 2 })
                }
                .width(70)
                .height(70)
                .borderRadius(12)
                .backgroundColor('#E3F2FD')
                .justifyContent(FlexAlign.Center)
                .alignItems(HorizontalAlign.Center)

                Column() {
                  Text('🔒').fontSize(20)
                  Text('门锁').fontSize(11).fontColor('#666').margin({ top: 2 })
                }
                .width(70)
                .height(70)
                .borderRadius(12)
                .backgroundColor('#FCE4EC')
                .justifyContent(FlexAlign.Center)
                .alignItems(HorizontalAlign.Center)

                Column() {
                  Text('📷').fontSize(20)
                  Text('摄像头').fontSize(11).fontColor('#666').margin({ top: 2 })
                }
                .width(70)
                .height(70)
                .borderRadius(12)
                .backgroundColor('#F3E5F5')
                .justifyContent(FlexAlign.Center)
                .alignItems(HorizontalAlign.Center)
              }.justifyContent(FlexAlign.SpaceBetween).width('100%')
            }.width('100%')

            Row() {
              Column() {
                Text('🔊').fontSize(20)
                Text('音箱').fontSize(11).fontColor('#666').margin({ top: 2 })
              }
              .width(70)
              .height(70)
              .borderRadius(12)
              .backgroundColor('#E8F5E9')
              .justifyContent(FlexAlign.Center)
              .alignItems(HorizontalAlign.Center)

              Column() {
                Text('📺').fontSize(20)
                Text('电视').fontSize(11).fontColor('#666').margin({ top: 2 })
              }
              .width(70)
              .height(70)
              .borderRadius(12)
              .backgroundColor('#E0F7FA')
              .justifyContent(FlexAlign.Center)
              .alignItems(HorizontalAlign.Center)

              Column() {
                Text('🧹').fontSize(20)
                Text('扫地机').fontSize(11).fontColor('#666').margin({ top: 2 })
              }
              .width(70)
              .height(70)
              .borderRadius(12)
              .backgroundColor('#FFF3E0')
              .justifyContent(FlexAlign.Center)
              .alignItems(HorizontalAlign.Center)

              Column() {
                Text('➕').fontSize(20)
                Text('添加').fontSize(11).fontColor('#999').margin({ top: 2 })
              }
              .width(70)
              .height(70)
              .borderRadius(12)
              .backgroundColor('#F5F5F5')
              .justifyContent(FlexAlign.Center)
              .alignItems(HorizontalAlign.Center)
            }.justifyContent(FlexAlign.SpaceBetween).width('100%')
          }.width('100%').margin({ top: 12 })
        }
        .width('90%')
        .padding(16)
        .borderRadius(24)
        .backgroundColor(Color.White)
        .shadow({ radius: 12, color: '#15000000', offsetY: 4 })

        // ── 操作按钮 ──
        Row({ space: 10 }) {
          Button('同步步数到卡片')
            .fontSize(12)
            .onClick(() => {
              this.steps = Math.min(this.steps + Math.floor(Math.random() * 500 + 100), 99999)
              this.distance = (this.steps * 0.0006).toFixed(1)
              this.calorie = `${Math.floor(this.steps * 0.035)}`
              try {
                const data: Record<string, string> = {
                  'title': '今日运动',
                  'temperature': `${this.steps}`,  // 复用天气卡片字段
                  'city': `${this.distance}km`,
                  'weather': `${this.calorie}kcal`,
                  'updateTime': new Date().toLocaleTimeString()
                }
                const bindingData = formBindingData.createFormBindingData(data)
                if (FormSharedState.formIds.length > 0) {
                  for (const fid of FormSharedState.formIds) {
                    formProvider.updateForm(fid, bindingData)
                  }
                  this.appendLog(`步数已同步到 ${FormSharedState.formIds.length} 张卡片: ${this.steps}步`)
                } else {
                  this.appendLog(`预览更新: ${this.steps}步`)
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

        // ── 独立包架构 ──
        Column() {
          Text('独立包架构').fontSize(14).fontWeight(FontWeight.Bold).margin({ bottom: 6 })
          Text('┌── entry 模块 (HAP) ──────────────┐').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  EntryAbility                     │').fontSize(11).fontColor('#888').fontFamily('monospace')
          Text('│  formWidgetModule: "library" ──┐  │').fontSize(11).fontColor('#FF9800').fontFamily('monospace')
          Text('└───────────────────────────────┘  │').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('                                   │').fontSize(11).fontColor('#999').fontFamily('monospace')
          Text('┌───────────────────────────────▼──┐').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  library 模块 (HAR)               │').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  formExtensionModule: "entry" ──┐│').fontSize(11).fontColor('#9C27B0').fontFamily('monospace')
          Text('│  deliveryWithInstall: true       ││').fontSize(11).fontColor('#666').fontFamily('monospace')
          Text('│  ┌─ FormExtension ──────────┐   ││').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('│  │  FormAbility.ets          │   ││').fontSize(11).fontColor('#9C27B0').fontFamily('monospace')
          Text('│  │  WidgetCard.ets (卡片UI)  │   ││').fontSize(11).fontColor('#9C27B0').fontFamily('monospace')
          Text('│  │  form_config.json          │   ││').fontSize(11).fontColor('#9C27B0').fontFamily('monospace')
          Text('│  └───────────────────────────┘   ││').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('└───────────────────────────────────┘').fontSize(11).fontColor('#333').fontFamily('monospace')
          Text('entry.formWidgetModule ↔ library.formExtensionModule 双向关联').fontSize(11).fontColor('#FF9800').margin({ top: 6 })
        }
        .width('90%')
        .backgroundColor('#F3E5F5')
        .borderRadius(8)
        .padding(12)

        // ── entry module.json5 ──
        Column() {
          Row() {
            Text('entry/module.json5').fontSize(11).fontColor('#FFFFFF').fontWeight(FontWeight.Bold)
            Blank()
            Text('独立包-主模块').fontSize(9).fontColor('#888888')
          }.width('100%').padding({ left: 10, right: 10, top: 8, bottom: 4 })
          Divider().color('#444444')
          Text('{\n' +
            '  "module": {\n' +
            '    "name": "entry",\n' +
            '    "type": "entry",\n' +
            '    "formWidgetModule": "library"\n' +
            '  }\n' +
            '}')
            .fontSize(11)
            .fontColor('#D4D4D4')
            .fontFamily('monospace')
            .width('100%')
            .padding(10)
          Text('formWidgetModule → 指向卡片UI所在的 library 模块')
            .fontSize(10).fontColor('#FF9800').padding({ left: 10, bottom: 8 })
        }
        .width('90%')
        .backgroundColor('#1E1E1E')
        .borderRadius(8)

        // ── library module.json5 ──
        Column() {
          Row() {
            Text('library/module.json5').fontSize(11).fontColor('#FFFFFF').fontWeight(FontWeight.Bold)
            Blank()
            Text('独立包-卡片模块').fontSize(9).fontColor('#888888')
          }.width('100%').padding({ left: 10, right: 10, top: 8, bottom: 4 })
          Divider().color('#444444')
          Text('{\n' +
            '  "module": {\n' +
            '    "name": "library",\n' +
            '    "type": "har",\n' +
            '    "formExtensionModule": "entry",\n' +
            '    "deliveryWithInstall": true,\n' +
            '    "extensionAbilities": [{\n' +
            '      "name": "FormAbility",\n' +
            '      "srcEntry": "./ets/form/FormAbility.ets",\n' +
            '      "type": "form",\n' +
            '      "metadata": [{\n' +
            '        "name": "ohos.extension.form",\n' +
            '        "resource": "$profile:form_config"\n' +
            '      }]\n' +
            '    }]\n' +
            '  }\n' +
            '}')
            .fontSize(11)
            .fontColor('#D4D4D4')
            .fontFamily('monospace')
            .width('100%')
            .padding(10)
          Text('formExtensionModule → 指向关联的 entry 模块')
            .fontSize(10).fontColor('#9C27B0').padding({ left: 10, bottom: 2 })
          Text('type 必须为 "har"，deliveryWithInstall 必须为 true')
            .fontSize(10).fontColor('#FF9800').padding({ left: 10, bottom: 8 })
        }
        .width('90%')
        .backgroundColor('#1E1E1E')
        .borderRadius(8)

        // ── 共包 vs 独立包 对比 ──
        Column() {
          Text('共包 vs 独立包 对比').fontSize(14).fontWeight(FontWeight.Bold).margin({ bottom: 8 })
          Column({ space: 4 }) {
            Row() {
              Text('特性').fontSize(11).fontWeight(FontWeight.Bold).width('25%')
              Text('共包方式').fontSize(11).fontWeight(FontWeight.Bold).fontColor('#2196F3').width('35%')
              Text('独立包方式').fontSize(11).fontWeight(FontWeight.Bold).fontColor('#9C27B0').width('40%')
            }
            Divider().margin({ top: 2, bottom: 2 })
            Row() {
              Text('元服务').fontSize(11).width('25%')
              Text('支持').fontSize(11).fontColor('#00B578').width('35%')
              Text('支持 (API 20+)').fontSize(11).fontColor('#00B578').width('40%')
            }
            Row() {
              Text('元服务').fontSize(11).width('25%')
              Text('支持').fontSize(11).fontColor('#00B578').width('35%')
              Text('支持 (API 20+)').fontSize(11).fontColor('#00B578').width('40%')
            }
            Row() {
              Text('API版本').fontSize(11).width('25%')
              Text('API 9+').fontSize(11).width('35%')
              Text('API 20+').fontSize(11).width('40%')
            }
            Row() {
              Text('模块结构').fontSize(11).width('25%')
              Text('同一模块').fontSize(11).width('35%')
              Text('entry + library').fontSize(11).width('40%')
            }
            Row() {
              Text('编译产物').fontSize(11).width('25%')
              Text('同一 HAP').fontSize(11).width('35%')
              Text('卡片包 + 元服务包').fontSize(11).width('40%')
            }
            Row() {
              Text('设备支持').fontSize(11).width('25%')
              Text('所有设备').fontSize(11).width('35%')
              Text('仅 Phone').fontSize(11).width('40%')
            }
          }
        }
        .width('90%')
        .backgroundColor('#FFF9E6')
        .borderRadius(8)
        .padding(12)

        // ── 说明 ──
        Column() {
          Text('元服务支持独立包方式 (API 20+)')
            .fontSize(12).fontColor('#00B578').fontWeight(FontWeight.Medium).width('100%')
          Text('  需要 API 20+ (DevEco Studio 6.0.0 Beta3+)').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  entry.formWidgetModule 指向 library').fontSize(12).fontColor('#FF9800').fontFamily('monospace').width('100%')
          Text('  library.formExtensionModule 指向 entry').fontSize(12).fontColor('#9C27B0').fontFamily('monospace').width('100%')
          Text('  双向关联必须配对').fontSize(12).fontColor('#FF9800').fontFamily('monospace').width('100%')
          Text('  library type 必须为 har').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  deliveryWithInstall 必须为 true').fontSize(12).fontColor('#666').fontFamily('monospace').width('100%')
          Text('  library 只能依赖 HAR，不能依赖 HSP').fontSize(12).fontColor('#FF9800').fontFamily('monospace').width('100%')
          Text('  同一模块不能同时使用共包和独立包 (00303255)').fontSize(12).fontColor('#FF9800').fontFamily('monospace').width('100%')
          Text('  注意: 独立包的元服务包和卡片包版本号需一致').fontSize(12).fontColor('#FF9800').fontFamily('monospace').width('100%')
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
