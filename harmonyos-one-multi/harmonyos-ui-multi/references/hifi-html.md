# 高保真 HTML 生成规范

本规范定义 HarmonyOS 一多 UI 高保真 HTML 的设备展示、视觉基线和可实现性约束。

## 输入依据

生成前必须读取：

1. 当前需求中的问题范围、目标形态和已确认设计决策；
2. [device-matrix.md](device-matrix.md) 中对应设备的尺寸、断点与折叠状态；
3. 工程现有页面源码和资源，按「摘要 + 下钻」方式读取：

   - 先批量运行 `scripts/hifi_facts.py`（相对本文件 `../scripts/hifi_facts.py`）生成本批页面结构摘要，内容含：外壳判定、TabContent 承载清单、import 下钻指引、`build()`/`@Builder` 容器链（带行号）、文案、ForEach 数据源与条目数、条件分支、资源引用；
   - 再按摘要指引局部补读（自定义组件、数据/常量定义处），取到布局语义与条目即可，不通读全文件；宿主框架页（Tabs 宿主、页签组件与数据源）一并纳入摘要、各批复用，共用组件、常量与 mock 只读一次；
   - 页面外壳以「外壳判定」与 TabContent 清单为准：推入页不画宿主页签，tab 根页与承载内容页各帧画页签；同节各帧、同宿主各节外壳一致；
   - 同页目标态唯一：同页多节（同节/同批/跨批）呈现叠加全部已确认问题后的唯一目标态，不得一新一旧；叠加效果在 `.anno` 注明出处；同页各节 `data-page` 用同一页面标识（区域差异放 `.anno`）；
   - 结构、文案与数据一律以源码为准（生成时重新读取，问题清单只是范围线索）；摘要只是读取入口，与补读冲突时以原文为准；
   - 对齐、间距等视觉语义按生成规则 12/14 的平台语义翻译。

截图、布局树和运行证据均为可选输入。当前环境能够读取并确认内容时才可作为设计依据；无法读取时直接忽略，不得推测。没有可用运行态证据时，依据源码生成，并在 `overview` 中标记“源码推断，待运行态核实”。

## 与实现的关系

- HTML 只表达已给定范围内的视觉目标，不自行新增页面、业务或修改范围。
- 每处目标效果应能映射到具体页面/组件、目标形态和计划修改文件；调用方提供需求或问题 ID 时再展示该 ID。
- 代码实现按 HTML 中的布局、比例、位置、间距和组件状态落地；与最新需求不一致时先同步更新视觉稿。

## 组织方式

先读取需求或调用方提供的目标设备类型，按下表生成默认预览。同一 HTML 按问题分节，每个涉及可见静态布局变化的问题对应一个 `hifi-page` 节；仅涉及包配置、浮层行为或纯交互态的问题不生成 `hifi-page`，其适配策略仅在 `implementation-map` 中描述。问题编号沿用调用方提供的需求或问题 ID；没有 ID 时不强行编号。文件位置与命名由调用方决定。

| 设备类型 | 默认展示设备 | 默认形态 |
|---|---|---|
| `phone` | 直板机 | 竖屏 |
| `foldable` | 普通双折叠（如 Mate X6/X7） | 内屏展开、竖屏 |
| `foldable` | 阔折叠 Pura X Max | 内屏展开、横屏 |
| `tablet` | 平板 | 横屏 |

包含 `phone / foldable / tablet` 时，**每个页面固定展示以上四张预览**，按表中顺序排列；不能只在首个页面凑齐四种。部分设备范围只保留对应类型的预览及手机基线，`foldable` 始终包含普通双折叠和阔折叠。

默认直接展示正常态，不询问形态选择，不提供横竖屏、折展或悬停等状态选择器，也不额外生成外屏、三折叠或其他方向的画布。只有用户明确要求其他预览形态时才调整；SPEC 或验证计划中的其他状态不自动扩展预览。此规则只决定高保真展示，不改变适配和测试范围；设备矩阵仅用于查取对应参数，不穷举其中所有设备与状态。

## 固定文档骨架

HTML 必须保留以下结构和标识：

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>项目名 - 一多高保真设计稿</title>
  <style>
    /* 其余样式按项目生成；设备比较区保留以下基础约束；设备内 UI 的 box-sizing 按生成规则 12 与源工程计宽语义一致。 */
    .compare { display:flex; align-items:flex-start; gap:28px; overflow-x:auto; }
    .device-frame {
      --preview-width:320px;
      --preview-height:359px;
      --stage-height:419px;
      --frame-extra:6px;
      flex:0 0 calc(var(--preview-width) + var(--frame-extra));
      width:calc(var(--preview-width) + var(--frame-extra));
    }
    .screen-wrap {
      width:max-content;
      box-sizing:content-box;
      margin:max(0px, calc(var(--stage-height) - var(--preview-height) - var(--frame-extra))) auto 0;
      border:1px solid #444;
      border-radius:14px;
      background:#111;
      padding:2px;
    }
    .screen { width:var(--preview-width); height:var(--preview-height); overflow:hidden; }
    .device-ui {
      width:var(--canvas-width);
      height:var(--canvas-height);
      transform:scale(var(--preview-scale));
      transform-origin:top left;
    }
    .anno { width:100%; white-space:normal; overflow-wrap:anywhere; }
  </style>
</head>
<body>
  <header class="topbar">...</header>
  <aside class="rule-strip">...</aside>

  <section class="doc-section" id="overview">...</section>

  <section class="doc-section hifi-page"
    data-page="首页"
    data-source="entry/src/main/ets/pages/HomePage.ets"
    data-runtime-state="源码推断，待运行态核实"
    data-changes="可选的需求或问题 ID">
    <div class="compare">
      <div class="device-frame" data-device="phone-sm"
        style="--canvas-width:374px;--canvas-height:827px;--preview-scale:.5;--preview-width:187px;--preview-height:413.5px;--stage-height:419.5px">
        <div class="screen-wrap"><div class="screen"><div class="device-ui">直板机竖屏基线 UI</div></div></div>
        <div class="anno">直板机 · 竖屏</div>
      </div>
      <div class="device-frame" data-device="foldable-portrait"
        style="--canvas-width:711px;--canvas-height:798px;--preview-scale:.45;--preview-width:319.95px;--preview-height:359.1px;--stage-height:419.5px">
        <div class="screen-wrap"><div class="screen"><div class="device-ui">普通双折叠展开态 UI</div></div></div>
        <div class="anno">Mate X6/X7 · 内屏展开 · 竖屏</div>
      </div>
      <div class="device-frame" data-device="foldable-wide-landscape"
        style="--canvas-width:939px;--canvas-height:664px;--preview-scale:.34;--preview-width:319.26px;--preview-height:225.76px;--stage-height:419.5px">
        <div class="screen-wrap"><div class="screen"><div class="device-ui">阔折叠展开态 UI</div></div></div>
        <div class="anno">Pura X Max · 内屏展开 · 横屏</div>
      </div>
      <div class="device-frame" data-device="tablet-landscape"
        style="--canvas-width:1137px;--canvas-height:711px;--preview-scale:.28;--preview-width:318.36px;--preview-height:199.08px;--stage-height:419.5px">
        <div class="screen-wrap"><div class="screen"><div class="device-ui">平板横屏 UI</div></div></div>
        <div class="anno">平板 · 横屏</div>
      </div>
    </div>
  </section>

  <section class="doc-section" id="implementation-map">...</section>
  <section class="doc-section" id="acceptance">...</section>
</body>
</html>
```

`--canvas-width/--canvas-height` 使用目标窗口的逻辑尺寸；`--preview-scale` 在两个方向使用同一缩放比例，`--preview-width/--preview-height` 为缩放后的展示尺寸；同一 `.compare` 的 `--stage-height` 统一取最大设备外框高度，使各设备屏幕底边对齐。

上述骨架示例覆盖三类设备、四张预览，实际尺寸按 `device-matrix.md` 对应行取值。每个页面按默认映射或用户明确指定的预览形态，在同一个可横向滚动的 `.compare` 中展示，不得拆成上下互不对应的多个页面段落。

## 生成规则

1. 手机 `sm` 页面是基线，只允许为修复现有问题做最小调整，不重新设计信息架构。
2. 只重排工程已有内容；不得新增业务模块、营销文案、虚构控件、项目外图片或无依据的交互。
3. 设备名称、状态、宽高、断点和折痕方向必须来自 `device-matrix.md` 或实际运行窗口，不得猜测。
4. 每处目标形态变化都必须关联页面/组件和计划修改文件，并在 `implementation-map` 中列出目标形态/断点、视觉效果、关键比例/位置/状态和可实施的 ArkUI 策略。ArkUI 策略可使用 `GridRow/GridCol`、`List.lanes`、`Navigation`、`SideBarContainer`、Tabs 挪移或内容缩进。
5. 设备框内允许绘制页面的默认静态布局及页面内容态（如正常内容、空态、加载完成态等页面级状态），内容态须与源码或需求一致，不得虚构。设计说明、证据、风险和实现建议放在设备框外。弹窗、Sheet、Dialog、ActionMenu、Toast、Snackbar 等浮层或覆盖层一律不得在设备框内呈现（禁令针对组件浮层；路由页面本身以弹窗卡片为静态布局的不算浮层）。若需求涉及浮层的适配策略（如 Sheet 限宽、Dialog 最大宽度），仅在 `.anno` 或 `implementation-map` 中以文字描述，不在视觉稿中绘制。
6. 应用根容器必须填满设备框。设备外框须按屏幕内容收缩，边框和内边距不得压缩屏幕或产生单侧黑块；同组设备按屏幕底边对齐，框外说明自动换行且不得撑宽设备列。黑色背景只允许用于真实相机或视频区域，不能用来填补布局空白。
7. 设备内部 UI 必须先按目标窗口逻辑尺寸排版，再用单一比例整体缩放到预览框；不得只根据预览宽度推导字号、纵向间距或组件高度。填充剩余空间的 Flex/Grid 子项应允许收缩，必要时使用 `min-width/min-height: 0` 与 `minmax(0, 1fr)`；不得用 `overflow:hidden` 掩盖内容溢出。
8. 标注 `span/offset`、分栏比例或折痕避让时，视觉宽度和位置必须真实体现该比例，不能只写文字说明。
9. HTML 必须自包含：CSS 写在文件内，不使用 CDN、网络字体、远程脚本或其他运行依赖。
10. `hifi-page` 按问题组织，每个 `section.hifi-page` 的 `data-changes` 列一个需求或问题 ID（如批次 SPEC 的 issue ID）；同页同区域多问题合并为一节时列全部相关 ID；调用方没有 ID 时可省略，不强行编号。`data-page` 和 `data-source` 标识该问题所属页面，同一 `.compare` 内所有设备框展示的是同一个页面。只有涉及可见静态布局变化的问题才生成 `hifi-page`；仅涉及包配置（如 `module.json5` deviceTypes）、浮层行为（如 Sheet 高度/宽度）或纯交互态变化且无静态布局表现的问题不生成 `hifi-page`，其适配策略仅在 `implementation-map` 中以文字描述。
11. 从 H5/CSS 工程还原视觉时，先整体迁移基础层（通配符/无类名选择器 reset、`box-sizing`、CSS 变量与设计令牌），再按类名迁移组件层；禁止只按类名抄写——对无类名规则天然失明。

12. 设备框内 UI 的计宽方式必须与源工程一致：

    - ArkUI、RN、Flutter 均为 border-box（padding/border 计入 width），源码不出现该前提，视觉稿必须显式声明 `box-sizing: border-box`；
    - CSS 工程按其实际声明迁移；RN 另需显式 `flex-direction`（RN 默认 `column`，浏览器默认 `row`）。
13. 设备框内 UI 深嵌套（侧边栏、限宽容器等多层包装）时，闭合标签逐层核对或由模板拼接，禁止压缩成一行后凭心算补写连串 `</div>`；文件写完立即执行下文结构校验。
14. 设备框内的页面区块数量与顺序必须与源码 build 结构一致（问题方案明确改变的除外），不得只绘制问题文字提及的局部而丢弃其余区块；区块内的文案、条目、标签和结构性尺寸（页签高度、侧栏宽度等）必须取自源码或其引用的数据、常量、资源文件——需求指定的内容态文案除外（须 `.anno` 注明）；mock 数据和常量表存在真实值时必须使用，不得以“占位”替代。工程确无可用数据时才允许占位，并在 `.anno` 中标注“工程无数据，占位示意”。
15. 按需求或问题清单驱动生成时，本次修改涉及的对象（被调整的按钮、列表、宫格等）必须在设备框内真实呈现，视觉效果与该问题已确认的方案一致；不得自造与问题无关的效果，也不得遗漏修改对象。
16. 同一 `hifi-page` 内各断点帧的布局结构必须一致：

    - 必须相同（同断点、跨断点均适用）：区块数量与顺序、条目数、文本内容；同断点帧还须列数/lanes、分栏与导航形态一致（方案明确指定差异的除外，须 `.anno` 标注）；条目数以源码与摘要数据源为准；
    - 允许差异：断点间限列数/lanes、限宽与居中、页签形态迁移、折痕避让、画布高度差；同断点帧间仅限留白宽度差、折痕避让（须 `.anno` 标注）、画布高度差；
    - 「画布放不下」必须以显式滚动容器解决，禁止增删条目或删减区块；折痕线用 CSS 伪元素（`::after`）或背景渐变绘制，不新增 DOM 元素；
17. 每一帧与源码现状不同的视觉表现都必须有方案背书，双向成立：

    - 背书来源有三个：本节问题的已确认方案（problem/proposal/changeSummary）、源码断点/形态行为、同页其他已确认问题（依「同页目标态唯一」叠加）；
    - 每处差异都要能逐条指认到背书来源，指认不到的不得绘制——差异覆盖：限宽/留白、比例、列数/lanes、条目数、字号、颜色、间距、对齐、增删区块、滚动容器；
    - 禁止跨问题移植：不得把与本页无关问题的适配手法（如限宽 720 居中、lanes 2、两列宫格）套用到方案未涉及的帧；无方案依据时内容按源码现状铺满画布；
    - 反向同样成立：方案要求的每条视觉变化必须在适用形态的全部帧中体现，不得遗漏形态、只画部分设备或弱化效果；sm 基线帧只做方案（含同页叠加）明确涉及基线的调整。

## HarmonyOS 设计基线

先继承工程现有页面、资源和设计令牌，再应用已确认设计决策、`device-matrix.md` 与运行窗口约束；仅当工程没有明确规范时，才使用以下基线。不得借适配替换品牌色、字体体系、圆角、阴影或信息层级。

- **单位与网格**：实现标注使用 `vp`，文字使用 `fp`；新增或调整的间距优先对齐 8vp 网格，小元素允许按 4vp 对齐。HTML 可按比例缩放设备框，但展示比例必须与标注值一致。
- **边距与留白**：手机页面边距通常为 16–24vp，平板或折叠屏展开态通常为 24–32vp。宽屏的栅格与限宽缩进必须有方案背书（对照规则 17），不得无依据限宽或为填满屏幕新增装饰内容。
- **文字与可读性**：新增或调整的正文不小于 14fp，行高保持 1.4–1.6 倍并支持系统字体缩放；文字与背景对比度不低于 4.5:1，大文字和交互元素不低于 3:1。放大字体后不得发生关键内容截断、重叠或操作入口丢失。
- **触摸与状态**：可点击区域不小于 48vp × 48vp，相邻交互区域至少间隔 8vp。仅在需求涉及相关交互时展示默认、按下、禁用、加载、空状态或焦点状态，并保持同类组件一致。
- **安全区域**：状态栏、导航条、手势区域、软键盘和折痕均视为不可遮挡区域；关键文字、主操作和连续内容不得跨越折痕或落入系统遮挡区。悬停态按真实折叠方向划分内容区与控制区。
- **视觉层级**：优先复用工程已有颜色、图标和组件样式；同类元素保持一致，父容器圆角不小于子元素。仅在已有设计或层级表达确有需要时使用阴影，禁止用额外卡片、渐变或装饰掩盖布局问题。

## 必备内容

- `overview`：页面、目标设备、设计依据及运行证据状态；
- `hifi-page`：按问题组织，每个涉及可见静态布局变化的问题对应一个页面节，展示手机基线、目标设备效果和关联变化；不涉及可见静态布局的问题只在 `implementation-map` 中描述；
- `implementation-map`：`页面/组件 → 计划文件 → 形态/断点 → 视觉效果 → 关键比例/位置/状态 → ArkUI 策略`；
- `acceptance`：目标设备覆盖、问题覆盖、手机基线、无虚构内容、实现映射和证据限制。

## HTML 生成后自检

HTML 交付前至少确认：

- 文件不存在未替换的 `{{...}}`；
- `topbar`、`rule-strip`、`overview`、`hifi-page`、`compare`、`implementation-map` 和 `acceptance` 均存在；
- 结构校验通过（用本 Skill `scripts/hifi_check.py` 程序化执行，禁止目测闭合串代替）：
  - 结构层：`div` 开闭配平，`device-frame`/`screen-wrap`/`anno` 父子关系符合骨架；
  - 几何层：截断、遮挡、溢出、断点不一致、对比度不足无报错，或已按规范修复处置；
- 需求范围内每个页面和变化都能在 HTML 中找到；
- `implementation-map` 中的页面、计划文件、目标形态和视觉效果相互一致；
- 逐个 `hifi-page` 核对设备覆盖：全量三类设备默认恰好四张预览，分别为直板机竖屏、普通双折叠展开竖屏、Pura X Max 展开横屏、平板横屏；无默认状态选择器或擅自增加的形态，用户明确指定的例外按需求核对；
- 帧结构一致（对照规则 16）：同断点与断点间无增删区块、条目或文本；校验无报错；
- 同页各节目标态唯一、`data-page` 一致；
- 逐节核对外壳：页签/标题栏有无与摘要「外壳判定」及 TabContent 清单一致；同节各帧、同宿主各节外壳一致；
- 逐帧核对方案背书（对照生成规则 17）：
  - 每帧每处差异能指认到本节方案、源码断点行为或同页叠加，无跨问题移植；
  - 方案要求的每条变化在适用形态的全部帧中已体现；
- 逐个 `hifi-page` 核对问题对齐：每个 `data-changes` 中的需求或问题 ID 都能在调用方提供的需求或问题清单（如批次 SPEC）中找到；每个涉及可见静态布局变化的问题都有对应的 `hifi-page`；仅涉及包配置、浮层行为或纯交互态的问题只在 `implementation-map` 中描述；同一 `.compare` 内所有设备框展示的是同一个页面，不得在不同设备间切换页面；
- 逐个设备框核对内容边界：设备框内只绘制默认静态布局及页面内容态，不包含任何浮层或覆盖层；
- 逐个设备框核对内容与结构出处（对照生成规则 14）：区块数量、顺序、文案、条目、标签和结构性尺寸能在生成时读取的源码或其引用的数据/常量文件中找到对应，无凭空文案；“占位”仅限工程确无数据且已在 `.anno` 标注的情况；
- 按需求或问题清单逐项核对修改对象（对照生成规则 15）：每个问题的修改对象在对应设备框内真实呈现，视觉效果与已确认方案一致，无遗漏；
- 设计沿用工程现有体系，新增布局符合 vp/fp、8vp 网格和 48vp 触摸目标要求；
- 基础层样式已随迁：源工程的通配符/无类名选择器（reset、`box-sizing`）、CSS 变量与设计令牌定义在视觉稿中有对应实现，没有被按类名抄写遗漏的无类名前提规则；
- 计宽方式一致：每处 `width` 与 `padding`/`border` 并存的声明，其 `box-sizing` 与源工程计宽语义一致（对照生成规则 12）；数字逐项正确但盒子模型不同，溢出仍会漏网；
- 目标形态已体现系统栏、软键盘、折痕和字体缩放等与本批问题相关的安全区域；
- 每个设备的首尾内容、最后一行列表或网格、底部操作和安全间距均完整可见；预期滚动的区域应明确表现为可滚动，不得被设备框静默裁切；
- 文件中不存在 `http://`、`https://` 或远程资源依赖；
- 本地浏览器可直接打开，页面没有明显裁切、溢出、设备框底部空白或错误留白。

结构校验：对全部生成文件执行 `python <本 Skill 根目录>/harmonyos-ui-multi/scripts/hifi_check.py <hifi 文件...>`（相对本文件 `../scripts/hifi_check.py`），逐文件输出「结构 OK」「几何 OK」且退出码 0 才通过。校验分两层：

- **结构层**：`div` 开闭配平，`device-frame`/`screen-wrap`/`anno` 父子关系符合骨架，无 8 位 hex 颜色（`#RRGGBBAA` 会被 CSS 按 RGBA 解析，与 ArkUI ARGB 语义相反）；报错即存在闭合错配、嵌套错位或颜色误写，修复后重跑。
- **几何层**：脚本自动驱动系统 Edge/Chrome 无头渲染，逐设备框检测七类缺陷：
  - 截断：内容超出画布且无滚动容器，被 `overflow:hidden` 静默裁切；
  - 遮挡：同画布两段文本矩形重叠超过 20%；
  - 溢出：内容总高超出画布且根容器不可滚动；
  - 断点不一致：同节同断点帧的结构指纹（元素/文本/图片数）不一致；
  - 断点间不一致：同节各断点帧文本叶数不一致；
  - 同页不一致：同名 `data-page` 节跨文件/跨节指纹不一致；
  - 对比度不足：文字与有效背景色差 ΔE <25（人眼难辨识），必须修复；渐变/图片背景跳过；
  - 显式滚动容器（`overflow:auto/scroll` 且实际可滚）内超出画布的内容属合法滚动，不计缺陷。

几何报错按清单只修复命中节：补滚动容器或修正布局使画布内完整，修复后重跑；两轮后仍放不下的内容保持显式滚动，并在该节 `.anno` 标注「画布内滚动可见」，禁止静默裁切通过。对比度不足（ΔE<25）调文字色或背景色使色差达标。

环境无 Edge/Chrome 或加 `--no-geo` 跳过时，必须在 `overview` 标注「未做几何校验」，不得视为完整通过。

校验失败时不得宣称生成成功；应先修复文件或说明失败原因。

## 交付给用户

HTML 自检通过后，调用当前 Agent 或插件提供的 HTML 预览能力，将 HTML 绝对路径交给该工具。预览成功后再提示用户查看，并同时说明文件路径；不得只回复路径或 Markdown 链接。

如果当前环境没有 HTML 预览工具，或预览调用失败，应明确说明预览未成功打开，并将文件路径作为人工打开的兜底方式，不得宣称已完成预览交付。
