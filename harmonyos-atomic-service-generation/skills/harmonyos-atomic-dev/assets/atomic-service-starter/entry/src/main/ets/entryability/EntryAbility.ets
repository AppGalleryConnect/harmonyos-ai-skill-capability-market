import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** Ability 日志的域编号。 */
const LOG_DOMAIN = 0x0000;

/** 元服务入口在窗口就绪时加载首页。 */
export default class EntryAbility extends UIAbility {
  /** 加载已在模块页面清单中注册的首页。 */
  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (error) => {
      if (error.code) {
        hilog.error(LOG_DOMAIN, 'EntryAbility', '首页加载失败，错误码 %{public}d', error.code);
      }
    });
  }
}
