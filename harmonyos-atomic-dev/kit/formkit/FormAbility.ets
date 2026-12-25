import { FormExtensionAbility, formBindingData, formProvider } from '@kit.FormKit'
import { Want } from '@kit.AbilityKit'
import { FormSharedState } from './FormSharedState'

export default class FormAbility extends FormExtensionAbility {
  onAddForm(want: Want) {
    const params = want.parameters
    if (params) {
      const formIdObj = params['ohos.extra.param.key.form_identity']
      if (formIdObj) {
        FormSharedState.formIds.push(`${formIdObj}`)
      }
    }

    let formData: Record<string, string> = {
      'title': '天气预报',
      'temperature': '22°C',
      'city': '深圳',
      'weather': '晴',
      'updateTime': new Date().toLocaleTimeString()
    }
    return formBindingData.createFormBindingData(formData)
  }

  onUpdateForm(formId: string) {
    let param: Record<string, string> = {
      'temperature': `${Math.floor(Math.random() * 15 + 15)}°C`,
      'updateTime': new Date().toLocaleTimeString()
    }
    let obj = formBindingData.createFormBindingData(param)
    formProvider.updateForm(formId, obj)
  }

  onRemoveForm(formId: string) {
    const idx = FormSharedState.formIds.indexOf(formId)
    if (idx >= 0) {
      FormSharedState.formIds.splice(idx, 1)
    }
  }

  onFormEvent(formId: string, message: string) {
    console.info(`FormAbility onFormEvent: ${formId}, msg: ${message}`)
  }
}
