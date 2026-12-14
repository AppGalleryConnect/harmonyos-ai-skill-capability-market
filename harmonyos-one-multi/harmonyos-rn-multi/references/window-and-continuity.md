# 动态窗口、宿主、折叠与方向连续性

## 先分清三条时间线

| 时间线 | 负责内容 | 不能替代 |
| --- | --- | --- |
| 窗口几何 | 当前应用 window、RNSurface、RN Dimensions | 物理 display、设备类型 |
| 系统语义 | window mode、fold posture、crease、方向策略/实际旋转 | 普通布局断点 |
| 业务连续性 | route、选中项、表单、列表锚点和原生 UI 状态 | 由 key 重建恢复 |

普通折展、分屏、旋转和自由窗口只要表现为应用窗口尺寸变化，优先闭环几何链；只有半折 UI、折痕避让、180° 语义或系统窗口命令确有布局需要时才扩展语义契约。

## RNOH 宿主尺寸链

同一变化轮次记录完整 `ScaledSize`（width/height/scale/fontScale）和以下链路：

```text
HarmonyOS application window
  → owning window listener/coordinator
  → owning RNInstance/RNSurface
  → RN Dimensions window
  → React wrapper onLayout
```

- 先从 lockfile 确认 `react-native-harmony` 与 CLI 版本，再读取对应 tag 的 Host 模板/API；不要从其他版本复制完整初始化代码。
- 初始 window size 和后续 size change 都必须到达正确的 coordinator/instance；只转发应用窗口，不转发物理 display。
- 多实例、子窗或多个 Surface 按 owning window/instance/surface 分发，不能广播给所有 RNInstance。
- listener 与 window/coordinator/instance 生命周期一致；销毁后 callback 不访问已释放对象。
- 日志至少包含 timestamp/sequence、window、instance、surface、width、height 和来源，且不记录用户数据。

如果 Host/RN Dimensions 都正确而 rem/token/style 错，转 `RN-03`；派生值和 wrapper 正确而 native/Surface 错，转 `RN-07`。

## 窗口能力声明（module.json5）

宿主传播只能处理“窗口已经变化”的情况；分屏、自由窗口、平板/2in1 安装和最小窗口是否出现，由 Harmony 模块配置决定。修 RN-04/RN-06 或建立验证矩阵前，先读取各 HAP 的 `src/main/module.json5`（以锁定 SDK 的字段说明为准）：

| 字段 | 位置 | 审计点 |
| --- | --- | --- |
| `deviceTypes` | `module` | 是否声明了目标形态（如 `tablet`、`2in1`）；未声明的形态不会安装，相关验证无从执行 |
| `supportWindowMode` | `abilities[]` | 缺省时系统默认支持全屏、分屏和悬浮窗；显式数组若缺 `split`/`floating`，对应窗口不会出现 |
| `orientation` | `abilities[]` | 固定 `portrait`/`landscape` 会阻止旋转和部分大屏布局；页面级方向策略见下文“方向” |
| `preferMultiWindowOrientation` | `abilities[]` | 多窗布局方向，同时决定悬浮窗方向和分屏形态。`default`（缺省，建议大多数应用）：竖向悬浮窗；手机及折叠态手势分屏为上下分屏，折叠屏展开态为左右分屏。`portrait`（建议竖向游戏）：竖向悬浮窗；手机不支持手势分屏，折叠屏展开态为左右分屏。`landscape`（建议横向游戏）：横向悬浮窗；手机不支持手势分屏，折叠屏展开态为上下分屏。`landscape_auto`（建议视频类应用）：须配合 `enableLandscapeMultiWindow`/`disableLandscapeMultiWindow`；系统识别为横向全屏播放时为横向悬浮窗、上下分屏，否则同 `default`。见下文“悬浮窗方向” |
| `minWindowWidth/minWindowHeight`、`maxWindowWidth/maxWindowHeight` | `abilities[]` | 决定自由窗口可拖到多小/多大，也就是“最小窗口”“宽短窗口”验证的真实下限 |

这些是产品决策，不要为了适配擅自放开；发现限制时说明它对验证矩阵的影响，需要修改时作为 Host 交接项。

## 窗口模式

布局继续消费 window 宽高。只有业务必须区分全屏/分屏/自由/悬浮语义，或请求系统窗口命令时，才评估 TurboModule。

状态契约包含稳定枚举、capability、命令可用性和 sequence；mode 事件可能早于 size，因此不要在 mode 回调中附带猜测的新尺寸。命令返回 typed result：`success/unsupported/denied/failed` 等，不能用“未抛异常”代表成功。

## 折叠连续性与 posture

NavigationContainer、Store、缓存和业务 controller 保持稳定；compact/expanded 只切换 presentation。列数变化时优先保存可见 item key/index 与局部 offset，而不是盲目恢复像素 offset。业务锚点和 geometry 都正确但折展后列表仍归零时，读取 `known-rnoh-layout-issues.md` 核对版本修复。

只有确需姿态/折痕时，最小快照包含：

- `supported/capability`；
- 版本稳定的 `posture/displayMode`，未知值映射 `unknown`；
- 可选 `creaseRects`，声明物理 px 或 RN layout units、相对 display 或 application window；
- `sequence/timestamp`。

订阅建立后再取一次快照，或用单调 sequence 合并，避免 getSnapshot 与 subscribe 之间丢事件。快速开合只允许最新 epoch 提交；旧异步初始化不得覆盖新窗口状态。非折叠/低版本降级为 `supported=false`，普通页面仍按 window 工作。

半折/hover 若可用纯 RN 表达，保持一个页面并重排上下区域。只有需要系统原生 hover 容器或 RN 缺失 posture 时才分别评估 Fabric/TurboModule；相机/视频专项不在本 skill 内扩展。

## 方向

以下值使用不同字段和类型：

- request strategy：页面向系统请求的方向策略；
- current orientation：当前窗口横竖语义；
- hardware/display rotation：0/90/180/270 等实际旋转；

页面覆盖方向时保存旧策略并以 owner token 恢复，防止快速进出或嵌套路由中旧页面覆盖新页面。宽高不变的 180° 旋转不会可靠触发 Dimensions；UI 确需旋转语义时使用锁定版本真实提供的 display 事件。请求已受理不等于窗口已完成旋转。相机内容方向另行处理。

### 悬浮窗方向

应用切后台后被拖成系统悬浮窗时，悬浮窗是横向还是竖向由多窗布局方向决定，`setPreferredOrientation` 不控制它。这里的悬浮窗指应用主窗口进入悬浮窗模式，不是画中画（PiP）；画中画的窗口宽高比由 PiP 控制器的内容尺寸决定，属于视频专项。

- 需求是“横屏全屏播放时进悬浮窗为横向，退出横屏后进悬浮窗为竖向”这类动态方向时：`module.json5` 的 `preferMultiWindowOrientation` 设为 `landscape_auto`，运行时由主窗口调用 `enableLandscapeMultiWindow()`（进入横屏全屏时）和 `disableLandscapeMultiWindow()`（退出横屏时）。这两个 API 只对主窗口生效，且仅在 `landscape_auto` 下生效；可用版本以锁定 SDK 的 `@ohos.window` 类型为准。enable 只是允许横向多窗，是否横向由系统识别“横向全屏播放”决定，所以页面在 enable 时必须真的处于横屏全屏（窗口已横屏、播放内容占满窗口），否则仍按 `default` 竖向。
- `landscape_auto` 也改变分屏形态：横向全屏播放时手势分屏为上下分屏，退出后回到 `default` 的分屏形态，所以横屏播放页还要验证上下分屏下的布局。
- 悬浮窗方向和页面方向请求由同一个方向 owner 成对管理：进入横屏全屏时 `setPreferredOrientation(横屏)` 与 enable 一起做，退出时恢复进入前策略并 disable；离开播放页、快速进出、异步窗口获取晚到时都要落在 disable，沿用 Case 8 的 owner token/`disposed` 守卫，否则其它页面进悬浮窗也会是横向。
- 两个 API 是 ArkTS window 接口：原生播放页直接在宿主调用；RN 播放页通过已有的方向 owner 或 TurboModule 暴露同一对命令，RN 侧只发“进入/退出横屏全屏”意图，不各自直调。
- 声明支持悬浮窗：`supportWindowMode` 缺省值已包含 `floating`；工程若显式声明了 `supportWindowMode`，必须包含 `floating` 才能进悬浮窗。它和 `preferMultiWindowOrientation` 都是产品配置，按上文“窗口能力声明”作为 Host 交接项，不擅自修改。
- 悬浮窗内的 RN 布局仍只读 window 宽高：横向/竖向悬浮窗只是 window 尺寸变化，按断点与父约束正常响应，不按“是否悬浮窗”分支。
- 悬浮窗顶部有系统窗口控制条：内容要么不沉浸，要么按避让区让出；RN 侧沿用 `RN-05` 的唯一避让来源，不另加硬编码 padding。
- 未核实、须真机确认的行为：应用已处于悬浮窗时调用 enable/disable 是否实时改变悬浮窗形状；切后台瞬间与 enable/disable 的时序。缺证据时写 `not_verified`。

**验收**：横屏全屏播放 → 切后台拖成悬浮窗为横向；退出横屏 → 再拖成悬浮窗为竖向；离开播放页后其它页面进悬浮窗为默认方向；快速进出播放页、返回键退出、前后台切换后状态一致；悬浮窗内 RN 页面按 window 尺寸正常布局，横向、竖向悬浮窗下均无溢出，内容不被顶部控制条遮挡；横屏播放时手势分屏为上下分屏且布局正常。

## 验证矩阵

- 冷启动的初始 window 与首次 Dimensions。
- 手机旋转、外屏↔内屏、快速反复折展、半折进入/退出。
- 分屏和自由窗口连续拖拽、最小窗口、mode 与 size 错序。
- 窄→宽→窄、前后台、重复进入、多 RNInstance/子窗口。
- route、表单、列表锚点、焦点、媒体状态不重置；window、派生 token 和最终 onLayout 在同轮次收敛；listener/回调数不累积。

静态代码和编译只能证明链路存在；缺目标形态下的同轮次 window/Dimensions/bounds 或语义事件证据时标记 `not_verified`。
