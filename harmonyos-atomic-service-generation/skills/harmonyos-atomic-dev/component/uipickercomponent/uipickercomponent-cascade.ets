/**
 * uipickercomponent-cascade — 多列级联选择器
 * 使用多个 UIPickerComponent 实现省市区三级联动
 * 元服务兼容: API 22+ 全部可用
 */
type RegionDict = Record<string, Record<string, Array<string>>>
let regionData: RegionDict = {
  '辽宁省': {
    '沈阳市': ['沈河区', '和平区', '浑南区'],
    '大连市': ['中山区', '金州区', '长海县']
  },
  '吉林省': {
    '长春市': ['南关区', '宽城区', '朝阳区'],
    '四平市': ['铁西区', '铁东区', '梨树县']
  },
  '黑龙江省': {
    '哈尔滨市': ['道里区', '道外区', '南岗区'],
    '牡丹江市': ['东安区', '西安区', '爱民区']
  }
}

@ComponentV2
export struct UIPickerComponentCascade {
  @Local provinceIndex: number = 0
  @Local cityIndex: number = 0
  @Local countyIndex: number = 0
  @Local provinces: Array<string> = []
  @Local cities: Array<string> = []
  @Local counties: Array<string> = []
  @Local resultText: string = '请选择地区'
  @Local eventLog: string = '等待操作...'

  aboutToAppear(): void {
    this.provinces = Object.keys(regionData)
    this.flushCityColumn()
  }

  flushCityColumn(): void {
    try {
      const currentProvince = this.provinces[this.provinceIndex]
      this.cities = Object.keys(regionData[currentProvince])
      this.cityIndex = 0
      this.flushCountyColumn()
    } catch (err) {
      this.eventLog = `刷新城市列错误: ${(err as BusinessError).message}`
    }
  }

  flushCountyColumn(): void {
    try {
      const currentProvince = this.provinces[this.provinceIndex]
      const currentCity = this.cities[this.cityIndex]
      this.counties = regionData[currentProvince][currentCity]
      this.countyIndex = 0
    } catch (err) {
      this.eventLog = `刷新区县列错误: ${(err as BusinessError).message}`
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('多列级联选择器 (省市区)')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .margin({ top: 20, bottom: 10 })

        // 结果展示区
        Column() {
          Text(this.resultText)
            .fontSize(14)
            .fontColor('#333333')
            .width('100%')
            .padding(12)
        }
        .width('90%')
        .backgroundColor('#F5F5F5')
        .borderRadius(8)

        Column() {
          Text(this.eventLog)
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
            .padding(12)
        }
        .width('90%')
        .backgroundColor('#F0F0F0')
        .borderRadius(8)

        // 三级联动选择器
        Text('省份 → 城市 → 区县 联动')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .alignSelf(ItemAlign.Start)
          .margin({ left: 16, top: 8 })

        Row() {
          // 省级
          UIPickerComponent({ selectedIndex: this.provinceIndex }) {
            ForEach(this.provinces, (province: string) => {
              Text(province)
            })
          }
          .onChange((idx: number) => {
            try {
              this.provinceIndex = idx
              this.flushCityColumn()
              const province = this.provinces[this.provinceIndex]
              const city = this.cities[this.cityIndex]
              const county = this.counties[this.countyIndex]
              this.resultText = `${province} ${city} ${county}`
              this.eventLog = `省份变更 → ${province}, 级联刷新下级`
            } catch (err) {
              this.eventLog = `错误: ${(err as BusinessError).message}`
            }
          })
          .selectionIndicator({ type: PickerIndicatorType.DIVIDER })
          .width('33%')

          // 地级
          UIPickerComponent({ selectedIndex: this.cityIndex }) {
            ForEach(this.cities, (city: string) => {
              Text(city)
            })
          }
          .onChange((idx: number) => {
            try {
              this.cityIndex = idx
              this.flushCountyColumn()
              const province = this.provinces[this.provinceIndex]
              const city = this.cities[this.cityIndex]
              const county = this.counties[this.countyIndex]
              this.resultText = `${province} ${city} ${county}`
              this.eventLog = `城市变更 → ${city}, 级联刷新区县`
            } catch (err) {
              this.eventLog = `错误: ${(err as BusinessError).message}`
            }
          })
          .selectionIndicator({ type: PickerIndicatorType.DIVIDER })
          .width('33%')

          // 县级
          UIPickerComponent({ selectedIndex: this.countyIndex }) {
            ForEach(this.counties, (county: string) => {
              Text(county)
            })
          }
          .onChange((idx: number) => {
            try {
              this.countyIndex = idx
              const province = this.provinces[this.provinceIndex]
              const city = this.cities[this.cityIndex]
              const county = this.counties[this.countyIndex]
              this.resultText = `${province} ${city} ${county}`
              this.eventLog = `区县变更 → ${county}`
            } catch (err) {
              this.eventLog = `错误: ${(err as BusinessError).message}`
            }
          })
          .selectionIndicator({ type: PickerIndicatorType.DIVIDER })
          .width('33%')
        }
        .width('90%')
        .height(200)

        // 操作按钮
        Row({ space: 8 }) {
          Button('选中辽宁').fontSize(12).height(36)
            .onClick(() => {
              this.provinceIndex = 0
              this.flushCityColumn()
              this.eventLog = '手动跳转辽宁省'
            })
          Button('选中黑龙江').fontSize(12).height(36)
            .onClick(() => {
              this.provinceIndex = 2
              this.flushCityColumn()
              this.eventLog = '手动跳转黑龙江省'
            })
        }

        // API 说明区
        Column() {
          Text('API 说明')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .width('100%')
            .margin({ bottom: 8 })
          Text('多列 UIPickerComponent 并行排列实现级联')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('通过 onChange 回调更新关联列的数据源')
            .fontSize(12)
            .fontColor('#666666')
            .fontFamily('monospace')
            .width('100%')
          Text('每列设置相同 width 避免宽度动态变化')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
          Text('元服务兼容: API 22+ 全部可用')
            .fontSize(12)
            .fontColor('#4CAF50')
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
