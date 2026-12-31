# 行为变更的常见适配案例

本页维护 67 篇独立案例的索引与通用判断规则，正文按变更身份独立保存。扫描命中不等于必须修改；默认尽量保持升级前的功能、视觉和交互。

## 如何定位和阅读

1. 下列案例索引供浏览和核对。需要查案例时，从扫描分组或已核验的官方章节取得完整标题，按[案例查询说明](case-lookup.md)执行查询。
2. 分类前读完查询返回的独立案例正文，再核对完整官方章节、准确SDK及真实源码/配置。索引的判断重点只是导航，不能代替正文；没有命中或身份冲突时，以官方资料定位变更，不为套案例猜造身份。
3. 有扫描Rule ID时用真实ID；当前规则包未提供扫描ID时，以准确官网章节锚点补位并明确标注。官方锚点不证明scanner已经覆盖，原始Rule ID/Source Reference及精确通道仍保留原值，不从案例回填扫描事实。
4. 本地兜底时，查询 Skill 可先用索引定位文件，以基本信息中的 `title`确认唯一匹配。跨系统处理见[target升级兼容](upgrade-compatibility.md)，HAR另读[宿主专题](har-upgrade.md)。

案例索引单列变更 ID 和完整名称，点击完整名称可打开案例。本地案例的 `title` 使用完整变更名称。查阅变更原文时，用案例标题匹配变更索引并按命中记录的 `path` 读取。版本别名按[版本契约](../common/sdk-versions.md)核对，不能丢失Beta/Release或把原始版本全部改为目标版本。

## 案例索引

| 变更ID | 完整名称 | 变更版本 | 判断重点或方案类别 |
| --- | --- | --- | --- |
| `CH2026032761266` | [Dialog、Toast、AlphabetIndexer和文本选择菜单默认开启沉浸式系统材质](examples/ch2026032761266.md) | 26.0.0 Beta1 | 已有配置与样式覆盖、文本选择菜单局部限制、多组件命中时全局禁用与局部修改互斥 |
| `CH2026031846233` | [表单类组件触摸热区最小高度变更](examples/ch2026031846233.md) | 26.0.0 Beta1 | 小尺寸 Button、按钮式 Toggle、Select 展开、Chip 关闭与 ChipGroup 选中、热区控制限制 |
| `252` | [Image组件的borderRadius接口支持动态修改](examples/252.md) | 5.0.2(14) Beta1 | borderRadius实参是否随状态改变；保留状态用途 |
| `174` | [按钮默认值变更为新增圆角矩形类型](examples/174.md) | 5.1.0(18) Release | 未配置默认不跟随系统字体、实际放大场景、原有类型样式 |
| `198` | [修复zIndex接口会影响组件在3D变换中的透视效果的错误行为](examples/198.md) | 5.0.2(14) Beta1 | zIndex层叠与实际3D透视依赖 |
| `CH2025050827493` | [NavDestination的Dialog模式默认支持系统动画](examples/ch2025050827493.md) | 5.0.1(13) Release | Dialog模式、push/pop动画实参与原target基线 |
| `CH2026022422576` | [组件的阴影模糊半径规格变更](examples/ch2026022422576.md) | 26.0.0 Beta1 | 完整阴影接口清单、radius/偏移组合与textShadow排除 |
| `337` | [页面退出场景自定义组件删除前移](examples/337.md) | 5.1.0(18) Release | 默认退出动画、aboutToDisappear节点操作与复用时机 |
| `CH2025051729493` | [禁止在转场动画过程中，更新消失节点的属性。](examples/ch2025051729493.md) | 5.0.1(13) Beta3 | 节点开始消失前的属性更新与数据有效期 |
| `CH2026032801249` | [内置文本的组件文本样式优化](examples/ch2026032801249.md) | 26.0.0 Beta1 | 内置文本组件范围、系统语言、长文案与固定约束 |
| `CH2026032364747` | [List组件onScrollVisibleContentChange事件行为变更](examples/ch2026032364747.md) | 26.0.0 Beta2 | 有数据转空、start/end.index消费及有效索引校验 |
| `CH2025092048488` | [Progress组件color属性设置渐变色规格变更](examples/ch2025092048488.md) | 6.1.0(23) Beta1 | Linear/Capsule与真实LinearGradient参数 |
| `238` | [image接口Heif格式类型变更](examples/238.md) | 5.0.2(14) Beta1 | 六类接口、参数/返回消费与已兼容结构体 |
| `263` | [bindSheet半模态面板视觉样式增加](examples/263.md) | 5.0.2(14) Beta1 | 实际窗口宽度、preferType与面板布局意图 |
| `393` | [bindSheet在2in1设备中默认避让窗口安全区](examples/393.md) | 6.0.0(20) Beta1 | 2in1形态、安全区/标题栏、面板样式与内容约束 |
| `373` | [修复blendMode接口离屏模式会影响组件设置的不透明度的问题](examples/373.md) | 5.1.0(18) Release | OFFSCREEN与opacity组合、局部补偿的子树影响 |
| `372` | [XComponent设置为Texture模式使用blendMode接口的行为由不生效变更为正常生效](examples/372.md) | 5.1.0(18) Release | Texture模式、blendMode取值与原渲染需求 |
| `279` | [List组件首次创建布局时，Scroller控制器的跳转方法优先级变更为高于initialIndex的优先级](examples/279.md) | 5.0.2(14) Beta1 | initialIndex与首次布局前Scroller定位的竞争 |
| `155` | [CanvasRenderingContext2D的drawImage接口默认单位变更](examples/155.md) | 5.1.0(18) Release | CLEAR_FIX |
| `164` | [鼠标按键处理行为变更](examples/164.md) | 5.0.1(13) Release | GUIDANCE_ONLY |
| `172` | [数据库插入长度为0的Uint8Array的数据，getRow、getValue 接口返回值发生变化](examples/172.md) | 5.0.2(14) Beta1 | PARTIAL_FIX |
| `202` | [屏幕Display对象rotation和orientation属性变更](examples/202.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `208` | [V1和V2组件冻结能力增强](examples/208.md) | 5.1.0(18) Release | GUIDANCE_ONLY |
| `218` | [在PC/2in1设备上getWindowStatus和on('windowStatusChange')接口在窗口最大化状态返回值变更](examples/218.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `219` | [AVErrorCode枚举值变更](examples/219.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `230` | [自定义界面扫码权限校验错误码变更](examples/230.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `237` | [image.Component.OH_AuxiliaryPictureNative_SetInfo()接口行为变更](examples/237.md) | 5.0.2(14) Beta1 | C 返回码与 ArkTS 异常、辅助图像素格式校验。GUIDANCE_ONLY |
| `251` | [borderImage的outset属性按照实际的延伸距离来绘制边框向外扩展的效果](examples/251.md) | 5.0.2(14) Beta1 | UI_IMPACT_ONLY |
| `258` | [fetch接口新增错误码返回](examples/258.md) | 5.1.0(18) Release | GUIDANCE_ONLY |
| `260` | [Canvas使用toDataURL接口生成图片，对于带有透明度的图片，创建为“image/png”或“image/webp”格式时，其效果可能会发生变更](examples/260.md) | 5.0.2(14) Beta1 | UI_IMPACT_ONLY |
| `262` | [RichEditor（富文本）在光标处于文本起始位置情况时向前删除空文本onWillChange回调变更](examples/262.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `322` | [FrameNode被UINode包裹时isVisible接口返回值发生变更](examples/322.md) | 5.0.3(15) Beta1 | GUIDANCE_ONLY |
| `328` | [supportWindowMode选项配置fullscreen和split时，窗口全屏启动](examples/328.md) | 5.0.3(15) Beta1 | GUIDANCE_ONLY |
| `348` | [TextController的SetStyledString接口支持保存设置的属性字符串信息到调用的TextController中](examples/348.md) | 5.0.3(15) Beta2 | CLEAR_FIX |
| `355` | [Device Security Kit优化错误码上报](examples/355.md) | 5.1.0(18) Release | GUIDANCE_ONLY |
| `359` | [通话应用在前台时不显示通话胶囊](examples/359.md) | 5.0.3(15) Beta2 | GUIDANCE_ONLY |
| `363` | [Image、Text和ListItem组件onDragStart接口默认行为变更](examples/363.md) | 5.0.3(15) Beta2 | CLEAR_FIX |
| `392` | [XComponent组件上使用renderFit接口显示效果变更](examples/392.md) | 5.1.0(18) Release | GUIDANCE_ONLY |
| `406` | [ImageInfo对象mimeType返回值变更](examples/406.md) | 6.0.0(20) Beta1 | CLEAR_FIX |
| `77` | [convertXml模块未支持parentKey属性的行为变更](examples/77.md) | 5.0.1(13) Beta3 | CLEAR_FIX |
| `SD2025020721030` | [集成自定义界面扫码应用适配窗口子系统属性变更](examples/SD2025020721030.md) | 5.0.2(14) Beta1 | CLEAR_FIX |
| `SD2025020721034` | [bindSheet半模态面板标题与关闭按钮布局变更](examples/SD2025020721034.md) | 5.0.2(14) Beta1 | UI_IMPACT_ONLY |
| `CH2025040175433` | [蓝牙BLE接口错误码变更](examples/CH2025040175433.md) | 6.0.0(20) Beta1 | CLEAR_FIX |
| `CH2025040572330` | [画布组件在绘制文本时设置globalCompositeOperation、fillStyle和globalAlpha属性的效果变更](examples/CH2025040572330.md) | 5.0.1(13) Release | PARTIAL_FIX |
| `CH2025040743551` | [getKeyboardAvoidMode接口返回值变更](examples/CH2025040743551.md) | 5.1.0(18) Release | CLEAR_FIX |
| `CH2025041189292` | [音频框架识别USB音频设备类型行为变更](examples/CH2025041189292.md) | 5.1.0(18) Release | CLEAR_FIX |
| `CH2025041542754` | [滚动组件通用接口backToTop属性默认值变更](examples/CH2025041542754.md) | 5.1.0(18) Release | CLEAR_FIX |
| `CH2025041851851` | [借助Want进行文件分享时擦除不合法的URI](examples/CH2025041851851.md) | 6.0.0(20) Beta1 | CLEAR_FIX |
| `CH2025050666880` | [FullScreenLaunchComponent嵌入式运行元服务内容区避让系统安全区行为变更](examples/CH2025050666880.md) | 6.0.0(20) Beta1 | UI_IMPACT_ONLY |
| `CH2025050919556` | [关系型数据管理@ohos.data.relationalStore.d.ts中getRdbStore接口新增错误码14800020，用于业务侧进行恢复重建数据库](examples/CH2025050919556.md) | 5.0.2(14) Beta1 | PARTIAL_FIX |
| `CH2025062036364` | [TreeSet/TreeMap扩容导致比较器丢失问题正向修复](examples/CH2025062036364.md) | 6.0.0(20) Beta2 | GUIDANCE_ONLY |
| `CH2025112446948` | [鼠标事件rawDeltaX和rawDeltaY的返回值变更](examples/CH2025112446948.md) | 26.0.0(26) Beta1 | CLEAR_FIX |
| `CH2026010926267` | [NodeAdapter的onAttachToNode回调触发时机变更](examples/CH2026010926267.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026020567372` | [部分公共事件行为变更，增加管控](examples/CH2026020567372.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026030208973` | [async函数类型判定修复](examples/CH2026030208973.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026031127532` | [JSVM支持Wasm解释器，jitless默认行为发生变更](examples/CH2026031127532.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026031362881` | [属性字符串段落首个占位为CustomSpan或ImageAttachment时，支持设置段落样式](examples/CH2026031362881.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026031417380` | [WithTheme相关组件行为变更](examples/CH2026031417380.md) | 26.0.0(26) Beta1 | UI_IMPACT_ONLY |
| `CH2026031760265` | [权限策略变更说明](examples/CH2026031760265.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026031800777` | [EmbeddedComponent获焦能力变更](examples/CH2026031800777.md) | 26.0.0(26) Beta1 | CLEAR_FIX |
| `CH2026031815681` | [LayoutPolicy.matchParent父组件为Row、Column、Flex组件时，单方向设置matchParent的子组件布局行为变更](examples/CH2026031815681.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026032458158` | [getUidRxBytes、getUidTxBytes接口权限变更](examples/CH2026032458158.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026033084250` | [主页NavDestination中使用queryNavDestinationInfo接口和onResult接口的行为变更](examples/CH2026033084250.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026042449863` | [NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL事件回调的返回值行为变更](examples/CH2026042449863.md) | 26.0.0(26) Beta1 | CLEAR_FIX |
| `CH2026042864213` | [通过ohos.permission.READ_IMAGEVIDEO权限可读取的媒体库文件的范围变更](examples/CH2026042864213.md) | 26.0.0(26) Beta1 | GUIDANCE_ONLY |
| `CH2026072498744` | [OnDataCallback接口变更](examples/CH2026072498744.md) | 26.0.0(26) Release | CLEAR_FIX |
| `CH2026072798462` | [沙箱路径/storage/Users/currentUser/appdata下无权限目录的stat和access行为变更](examples/CH2026072798462.md) | 26.0.0(26) Release | GUIDANCE_ONLY |

## 条件判断与最小方案

- 先区分设备行为版本、官方target隔离和业务触发条件，再核对应用/模块配置与调用级参数。原显式配置已覆盖变化时说明具体依据，不统一添加参数或版本分支。
- 未触发或实际结果不变时记录无需适配。以升级前实际行为为基线，按[分类与记录](upgrade-workflow.md#分类与记录)区分恢复旧行为所需的修改、业务取舍和证据缺口。
- 搜索无结果、没写某属性、一个数值或一张截图不能单独证明条件未触发。沿资源引用、共享样式、状态及调用链核对；不明时在现有reason/evidence写清缺口和下一步。
- 能力扩展不强制替换原有实参；官方只要求重编译时记录真实构建需求，不制造源码差异。案例补充简略指导，遇到SDK、官方原文和案例冲突时保留差异并核实，不机械套用。

阅读案例时，先用场景决策表对照工程中的调用条件，再结合相应场景的影响分析、修改建议和核查方法判断修改边界。无需修改时记录依据。

新增或修订案例时，在基本信息后直接列出场景决策表，再按实际用法说明业务影响、最小方案、适用边界及验证方法。保留判断所需的业务差异和工程证据，省去原文已有的 API 行为对比。无需修改的场景不提供适配代码。

## 漏扫案例的排错入口

以下条目由[漏扫案例](scanner-missed-cases.md#按错误或异常检索)维护，**不属于上表的正常命中阅读路由**。只有真实build error或用户明确报告对应混淆/发布包异常时，按错误线索查阅；正常扫描、CSV零行或构建成功且无异常时不主动逐项排查，不向原CSV补行。

| 变更ID | 完整名称 | 查阅条件与唯一正文 |
| --- | --- | --- |
| `SD1025661813478` | 新增状态管理V1校验报错 | [V1装饰器用于函数字段的准确诊断](scanner-missed-cases.md#状态管理-v1-函数字段) |
| `section162648113588`（官方锚点） | 编译构建对卡片引用HSP增加校验 | [卡片入口及直接/传递HSP依赖诊断](scanner-missed-cases.md#卡片引用-hsp) |
| `339` | 默认不合并依赖混淆规则变更说明 | [用户明确报告依赖混淆/发布异常](scanner-missed-cases.md#依赖混淆规则合并) |

## 修改结果与代码证据

MODIFIED必须关联本行真实业务差异，不能把日志、格式、根target或同文件无关变化算作API修复。NO_CHANGE写清实际取值及未触发/已满足指导的理由。分类不等于批准，编译错误查到案例也不证明scanner命中，不改变原始行和分类分母。

代码片段须合入已有组件和业务上下文，不是统一替换模板。按[编码规范](../common/arkts-coding-standards.md)保留返回、回调、异常和生命周期，模型评估、真实构建、功能和视觉结果分别记录；构建通过不能替代设备语义验证。
