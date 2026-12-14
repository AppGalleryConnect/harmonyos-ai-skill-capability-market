# 应用级、窗口级与页面级旋转配置

本文件说明旋转策略应配置在哪一层。先沿 [场景索引](scenarios.md) 定位问题；枚举含义、允许方向和旋转锁行为见 [窗口旋转策略参考](window-rotation-policy.md)。以下示例只展示配置，不代表目标工程已编译或设备行为已验证。

按需阅读：[三级对比](#三级配置与方案对比) → [应用级示例](#应用级配置启动方向与统一基线)、[窗口级示例](#窗口级配置统一运行时策略与手动恢复)、[页面级示例](#页面级配置navigation-自动交接)。

## 来源与适用范围

- 主来源：[窗口方向：为应用配置旋转策略](https://developer.huawei.com/consumer/cn/doc/doccenter-multi-device/bpta-multi-device-window-direction#section714419371037)，页面更新时间 2026-10-15；核对日期 2026-10-27。
- API 来源：[NavDestination.preferredOrientation](https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/ts-basic-components-navdestination#preferredorientation19) 及同页示例 4。页面级属性从 API 19 开始支持；本文只覆盖手机、折叠屏、平板。
- 窗口接口来源：[setPreferredOrientation](https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/arkts-apis-window-window#setpreferredorientation9-1)、[getPreferredOrientation](https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/arkts-apis-window-window#getpreferredorientation12)。设置接口从 API 9 起支持，查询策略接口从 API 12 起支持。
- 官方“窗口级”指调用窗口 API，即使调用位置在页面生命周期中，副作用仍属于整个窗口；“页面级”特指 Navigation 的 NavDestination 属性，不能把两者混称。

## 三级配置与方案对比

| 层级 | 配置位置 | 作用与路由范围 | 优势 | 限制与选用条件 |
|---|---|---|---|---|
| 应用级 | 对应 HAP 的 `module.json5` → `module.abilities[]` → `orientation` | 声明对应 UIAbility 启动时的初始窗口策略；Navigation、Router 均可使用 | 启动即有正确方向；所有页面策略相同时只配置一次 | 静态基线，不能表达页面间动态差异；多入口 Ability 应分别核对，不能理解为自动覆盖所有 HAP |
| 窗口级 | `onWindowStageCreate()` 或运行时调用 `Window.setPreferredOrientation()`（API 9+） | 同一窗口内所有页面持续受影响，Navigation、Router 均生效，直到显式修改 | 兼容 Router 和 API 19 之前的版本；可处理运行时业务状态 | 页面策略不同时须自行切换和恢复；改变启动默认策略宜用应用级声明，避免启动后才旋转 |
| 页面级 | `NavDestination().preferredOrientation(...)`（API 19+） | Navigation 路由切换或返回时，系统按下一个展示页面的属性更新主窗口策略 | 多个页面策略不同，可由系统管理切换和返回 | Router 不支持；须满足下文全屏主窗口、Navigation 尺寸和 STANDARD 模式前提 |

三者是启动声明、运行时窗口状态、页面声明之间的职责划分，不是可以无条件叠加的固定优先级链。应用级配置可以作为基线；同一路由流的动态方向控制应沿用一个明确入口，避免 NavDestination 属性和多个生命周期回调同时写窗口策略。

## 应用级配置：启动方向与统一基线

修改工程实际使用的 HAP/产品配置，将字段放在目标 Ability 节点，保留其他配置。以下片段以入口应用跟随桌面为例，文件通常为 `entry/src/main/module.json5`：

```json5
{
  "module": {
    // 保留现有 module 字段
    "abilities": [
      {
        "name": "EntryAbility",
        "orientation": "follow_desktop"
        // 保留该 Ability 的其他字段
      }
    ]
  }
}
```

配置文件使用小写字符串；窗口/页面 API 使用 `window.Orientation` 枚举。以下为官方本章节列出的业务选型，不替代设备与窗口模式限制：

| 业务要求 | `orientation` 配置值 | 对应运行时枚举 |
|---|---|---|
| 直板/折叠态竖屏，平板/支持旋转的展开态跟随桌面 | `follow_desktop` | `FOLLOW_DESKTOP` |
| 全应用只允许竖屏 | `portrait` | `PORTRAIT` |
| 全应用只允许一个横屏方向 | `landscape` | `LANDSCAPE` |
| 横屏与反向横屏间自动旋转，尊重系统旋转锁 | `auto_rotation_landscape_restricted` | `AUTO_ROTATION_LANDSCAPE_RESTRICTED` |
| 横屏与反向横屏间自动旋转，业务明确不受旋转锁限制 | `auto_rotation_landscape` | `AUTO_ROTATION_LANDSCAPE` |
| 四向自动旋转，尊重系统旋转锁 | `auto_rotation_restricted` | `AUTO_ROTATION_RESTRICTED` |

跟随桌面需逐形态核对需求，不能只看到“折叠屏”就认定可四向旋转。`AUTO_ROTATION_UNSPECIFIED` 的允许方向还受产品形态判定，与四向的 `AUTO_ROTATION_RESTRICTED` 不等价。旋转锁开启表示锁定、关闭表示允许跟随传感器；不要把控制中心开关文案与旋转能力混淆。

处理已有强制竖屏场景时，如果各页面方向要求一致，声明基线即可。若先按默认方向启动，再在 Ability 生命周期里调用 API 改成另一方向，可能出现启动旋转动画；应把初始需求放回 `orientation`，不增加延时或设备型号分支。

## 窗口级配置：统一运行时策略与手动恢复

### 整窗设置示例

以下方法片段合入已有 `EntryAbility`，使用 `@kit.ArkUI` 的 `window` 和 `@kit.BasicServicesKit` 的 `BusinessError`。示例假设业务明确要求运行时将整个窗口限制在两个横向方向；若只是要求横屏启动，应直接使用应用级配置。

```typescript
onWindowStageCreate(windowStage: window.WindowStage): void {
  try {
    const mainWindow = windowStage.getMainWindowSync();
    mainWindow.setPreferredOrientation(
      window.Orientation.AUTO_ROTATION_LANDSCAPE_RESTRICTED
    ).catch((error: BusinessError) => {
      console.error(`setPreferredOrientation failed: ${error.code}, ${error.message}`);
    });
  } catch (error) {
    const businessError = error as BusinessError;
    console.error(`main window setup failed: ${businessError.code}, ${businessError.message}`);
  }
  // 保留工程原有的 loadContent、断点注册等初始化流程。
}
```

### 临时页面设置与恢复示例

对于 Router、旧版本 Navigation 或不满足页面级属性前提的工程，复用 [案例 4：视频全屏退出后方向未恢复](cases/bug-fix-orientation.md#案例-4视频全屏退出后方向未恢复) 的进入、退出与 Navigation 显示/隐藏示例；策略恢复原则见 [手动改方向必须还原](../domains/orientation.md#每页改方向必须还原)。这里不另建一套恢复实现。

查询策略的 getPreferredOrientation 从 API 12 起支持，更旧版本由现有管理器记录策略。调用方应捕获查询、设置和恢复失败，记录 BusinessError，并顺序等待异步调用；多层临时页面复用现有方向管理器交接，避免旧页面回调覆盖新页面。

## 页面级配置：Navigation 自动交接

签名为 `preferredOrientation(orientation: Optional<Orientation>)`；Orientation 对应 `window.Orientation`。从 API 19 起支持，且须同时满足：

1. NavDestination 属于应用主窗口，主窗口为全屏窗口。
2. 该 NavDestination 所属的 Navigation 占满整个应用页面。
3. NavDestination 为 `NavDestinationMode.STANDARD`。

因此，Router 页面、子窗口、分屏/悬浮窗、局部嵌入的 Navigation 和 DIALOG 目的页都不能直接套用本例。属性存在不表示这些场景也会旋转；仍需检查产品形态和系统旋转锁。不得为了使用此属性而主动改动工程原有 Stack/Split 导航语义。

以下为 API 19+ 的最小 Navigation 示例，详情页跟随桌面，K 线页允许两个横向方向；每个参与切换的目的页明确声明自己的策略。它不调用窗口 API，也不手写“返回后恢复”的生命周期逻辑。

```typescript
import { window } from '@kit.ArkUI';

@Entry
@Component
struct RotationNavigationExample {
  private pathStack: NavPathStack = new NavPathStack();

  @Builder
  destination(name: string) {
    if (name === 'StockDetail') {
      NavDestination() {
        Column() {
          Text('个股详情');
          Button('查看 K 线').onClick(() => {
            this.pathStack.pushPath({ name: 'Kline' });
          });
        }
      }
      .title('个股详情')
      .mode(NavDestinationMode.STANDARD)
      .preferredOrientation(window.Orientation.FOLLOW_DESKTOP)
    } else if (name === 'Kline') {
      NavDestination() {
        Column() {
          Text('K 线图内容');
          Button('返回详情').onClick(() => {
            this.pathStack.pop();
          });
        }
      }
      .title('K 线图')
      .mode(NavDestinationMode.STANDARD)
      .preferredOrientation(window.Orientation.AUTO_ROTATION_LANDSCAPE_RESTRICTED)
    }
  }

  build() {
    Navigation(this.pathStack) {
      Button('进入个股详情').onClick(() => {
        this.pathStack.pushPath({ name: 'StockDetail' });
      });
    }
    .title('行情')
    .navDestination(this.destination)
    .width('100%')
    .height('100%')
  }
}
```

进入 K 线目的页时系统消费其横向策略，返回详情目的页时系统消费 `FOLLOW_DESKTOP`。本例中的 Navigation 根页启动基线仍由 `module.json5` 声明。接入现有工程时复用路由栈、构建器与页面结构，不替换整套 Navigation。

API 9+ 是窗口设置 API 的起始版本，不代表所有新枚举在 API 9 都可用；页面级属性 API 19+ 同样不替代枚举自身的版本约束。以目标 SDK 类型定义、运行系统版本和工程编译结果核实；低版本选择已有窗口级路径，不以运行时条件包住高版本属性就宣称可兼容旧 SDK。

布局在旋转后的增列、重排和高度约束继续由断点与窗口尺寸驱动。选择配置层级只能解决方向策略的归属与交接，不会自动修复布局留白、图片裁剪或相机预览。
