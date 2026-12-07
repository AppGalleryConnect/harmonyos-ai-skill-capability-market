# 阈值总清单（83 项全量索引）

> **判定标准以 `ux-detection-items.json`（来源：一多适配材料.xlsx）为准。**
> 本文件仅作 TH 编号到 xlsx 阈值编号列的映射参考，不作为判定标准的独立来源。
> 当本文件与 ux-detection-items.json 不一致时，以 ux-detection-items.json 为准。
>
> 本文件是源规范 83 个阈值（TH-01~TH-118，含编号间隔）的全量索引。
> 与源规范 04-判定标准与阈值总表.md 1:1 对齐。各域分册的「数值来源」表
> 是阈值的引用侧，本文件是定义侧。规范升版时先更新本表，再 diff 到域分册。

## 溯源记法

| 记法 | 含义 |
|---|---|
| xlsx:N | 2026检测前移数据.xlsx |
| ref:文档 | harmony-multi-device-test/references 官方文档 |
| bench:用例 | HM-MultiDev-bench 实证容差 |
| docx:章节 | 一多UX标准.docx（v1.1.0 新增） |
| assets:文件 | 本规范内嵌规则文件 |

## 索引（按阈值分组）

### 1. 断点与栅格（TH-01~TH-09）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-01 | 横向断点：xs<320 / sm 320-600 / md 600-840 / lg 840-1440 / xl≥1440（vp） | ref:ux-design-spec.md、breakpoint-mapping.md | D03-01, D03-08 | size-layout.md |
| TH-02 | 纵向断点：纵-Small h/w<0.8 / 纵-Medium 0.8-1.2 / 纵-Large ≥1.2 | ref:breakpoint-mapping.md | D03-08 | size-layout.md |
| TH-03 | 栅格列数：sm 4 / md 8 / lg 12 列 | ref:multi-device-guide.md | D03-01 | size-layout.md |
| TH-04 | Margin/Gutter（通用型）：sm 16/8、md 24/12、lg 32/16（vp） | ref:ux-design-spec.md | D03-02 | size-layout.md |
| TH-05 | Margin/Gutter（宽松型）：sm 16/16、md 24/12、lg 32/20（vp） | ref:ux-design-spec.md | D03-02 | size-layout.md |
| TH-06 | 栅格最大使用宽度 2220vp；大屏缩进 8 列 offset 2 | ref:ux-design-spec.md、multi-device-guide.md | D03-03 | size-layout.md |
| TH-07 | 断点边界切换：600/840/1440vp 及 h/w 0.8/1.2 处布局无闪烁 | ref:detection-prompts.md | D03-06 | size-layout.md |
| TH-08 | 断点阈值跨页面一致（DIM-001~007） | assets:cross-page-consistency-rules.json | — | size-layout.md |
| TH-09 | 响应式布局触发参考：挪移 >200% / 重复 >150% | ref:ux-design-spec.md | D03-09 | size-layout.md |

### 2. 触控与交互（TH-10~TH-15）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-10 | 触控热区 ≥40×40vp（推荐 48×48）；短边≥37vp 合格；28<短边<37 按长短边对照表 | xlsx:7.1.1.3.3 | xlsx:7.1.1.3.3 | global-adaptation.md |
| TH-11 | 按钮间距 ≥8vp（关键 ≥12vp）；按钮高 ≥40vp（推荐 44） | ref:ux-design-spec.md、arkui-guidelines.md | — | size-layout.md |
| TH-12 | 长按 500ms（400-650ms）；双击间隔 70-400ms；拖拽判定 ≥12vp | xlsx:7.1.1.3.2、docx:2.1.3.2 | — | global-adaptation.md |
| TH-13 | 边缘返回区 20vp（折叠展开态 24vp）系统强制不可禁用 | ref:harmony-gesture-ux.md | — | global-adaptation.md |
| TH-14 | 2in1 交互热区：键鼠 ≥5mm、触屏 ≥7mm | xlsx:7.1.1.3.3 | xlsx:7.1.1.3.3 | global-adaptation.md |
| TH-15 | 手势禁项：屏幕边缘手势、指关节、三指及以上 | xlsx:7.1.1.3.1 | — | global-adaptation.md |

### 3. 字体与色彩（TH-20~TH-26）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-20 | 字号下限：手机/折叠/平板 ≥8fp（推荐 ≥12）；2in1 ≥10fp（推荐 ≥14） | xlsx:7.1.1.4.2 | xlsx:7.1.1.4.2 | global-adaptation.md |
| TH-21 | 字体层级：标题1 28/标题2 24/标题3 20/正文大 16/正文 14/辅助 12/标签 10（fp）；行高 ≥1.4×字号 | ref:ux-design-spec.md、accessibility-guide.md | — | global-adaptation.md |
| TH-22 | 字体缩放支持 0.8x-2.0x；0.8x 下任何文本不低于 10fp | ref:accessibility-guide.md | — | global-adaptation.md |
| TH-23 | 对比度：正文 ≥4.5:1；图标/标题/大字 ≥3:1 | xlsx:7.1.1.4.1 | xlsx:7.1.1.4.1 | global-adaptation.md |
| TH-24 | 卡片/背景对比度：仅分辨 ≥1.05；交互高亮 深色 1.2-1.3/浅色 ≥1.08 | xlsx:7.1.1.2.8 | xlsx:7.1.1.2.8 | global-adaptation.md |
| TH-25 | 层级表达：字号差 ≥2fp；仅字号 ≥3fp；凸显色饱和度 >70 | xlsx:7.1.1.2.9 | xlsx:7.1.1.2.9 | global-adaptation.md |
| TH-26 | 深色模式：背景 #121212、卡片 #1E1E1E；禁硬编码色值 | ref:ux-design-spec.md | xlsx:7.1.2.5.1 | global-adaptation.md |

### 4. 图标与图片（TH-30~TH-38）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-30 | 界面图标下限：手机/折叠/平板 ≥8vp（推荐 12）；2in1 ≥10vp | xlsx:7.1.1.4.4 | xlsx:7.1.1.4.4 | global-adaptation.md |
| TH-31 | Tab 图标：手机 24 / 平板 28（vp）；响应式 100%/110%/120%/140% | ref:harmony-icon-ux.md | — | global-adaptation.md |
| TH-32 | 图标触控区换算：16vp→32×32、20→40×40、24→48×48 | ref:harmony-icon-ux.md | — | global-adaptation.md |
| TH-33 | 应用图标：前景/背景分层 1024×1024px、不裁圆角 | xlsx:7.1.1.4.3 | — | global-adaptation.md |
| TH-34 | 元服务图标：1024×1024px PNG（工程图 512×512） | xlsx:7.1.2.7.1 | — | global-adaptation.md |
| TH-35 | 图片不变形：objectFit ≠ Fill；几何 fixture 宽高比偏差 ≤0.08 | xlsx:7.1.1.2.1 | D11-01 | global-adaptation.md |
| TH-36 | 图片放大倍率：折叠展开/折叠 ≤1.2 倍；平板/直板 ≤1.5 倍 | xlsx:7.2.2.1.2/7.2.2.1.6 | xlsx:7.2.2.1.2, xlsx:7.2.2.1.6 | global-adaptation.md |
| TH-37 | Banner 高度策略：sm/md ≤30% 屏高、lg/xl ≤40% 屏高 | bench:CaseAdaptiveImageStretchBanner | D11-01 | global-adaptation.md |
| TH-38 | 图标清晰度（IQA 可选）：拉普拉斯 ≤4000 且 锐利度 >5 且 锯齿 >85 | xlsx:7.1.1.4.5 | xlsx:7.1.1.4.5 | global-adaptation.md |

### 5. 信息占比（TH-40~TH-44）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-40 | 宫格图片：单行高度 [1/10, 2/5] 屏高；聚合配图 [1/2, 2/3] | xlsx:7.2.2.1.4 | xlsx:7.2.2.1.4 | global-adaptation.md |
| TH-41 | 广告图：折叠展开/平板横 ≤1/2 屏高；平板竖 ≤2/5 | xlsx:7.2.2.1.5 | xlsx:7.2.2.1.5 | global-adaptation.md |
| TH-42 | 上下图文：首页入口型 ≤1/3、信息流 ≤2/5、详情页 ≤3/5 屏高 | xlsx:7.2.2.1.6 | xlsx:7.2.2.1.6 | global-adaptation.md |
| TH-43 | 弹窗高度：展开态 ≤折叠态 1.2 倍 | xlsx:7.2.2.1.3 | xlsx:7.2.2.1.3 | global-adaptation.md |
| TH-44 | 一排图标数：折叠/平板竖 ≤8、平板横 ≤13（推荐） | xlsx:7.2.2.1.2 | xlsx:7.2.2.1.2 | global-adaptation.md |

### 6. 导航与布局组件（TH-50~TH-58）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-50 | 导航切换阈值：<600vp 底部 Tab；600-840 可收起侧栏；≥840 固定 240vp；>1200 加分组 280vp | ref:harmony-navigation-ux.md | D04-01, D03-05 | size-layout.md |
| TH-51 | 底部 Tab：高 56vp、图标 24×24、文字 10fp、2-5 个、最小宽 64vp、指示器 20×4vp | ref:harmony-navigation-ux.md | D04-02 | size-layout.md |
| TH-52 | 顶部 Tab：高 48vp、文字 14fp、Fixed 2-4 个 / Scrollable 5+ | ref:harmony-navigation-ux.md | — | size-layout.md |
| TH-53 | 侧边导航项：高 40vp / 选中 48vp、图标 20/24vp、分组标题 12fp 高 32vp | ref:harmony-navigation-ux.md | D04-03 | size-layout.md |
| TH-54 | 抽屉：导航抽屉 70% 屏宽 max 320vp；底部抽屉高 60%-90% | ref:harmony-navigation-ux.md | — | size-layout.md |
| TH-55 | Master-Detail：20-30% : 70-80%；侧边栏 200-320vp；平板横屏固定侧栏 240vp | ref:tablet-landscape-portrait.md | D04-04, D03-05 | size-layout.md |
| TH-56 | 平板底部 Tab：高 56vp、图标 24×24、文字 10fp、指示器 16×4vp | ref:tablet-landscape-portrait.md | D04-02 | size-layout.md |
| TH-57 | 元服务标题栏：一级 ≤2 元素 / 非一级 ≤3；高 ≥44vp；左距 ≤16/24/32vp | xlsx:7.1.2.7.5 | xlsx:7.1.2.7.5 | global-adaptation.md |
| TH-58 | 元服务底部页签：2≤X≤5；栏高 40-70vp（±5vp，不含 28vp 导航条） | xlsx:7.1.2.7.7 | xlsx:7.1.2.7.7 | global-adaptation.md |

### 7. 弹窗与反馈（TH-60~TH-67）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-60 | AlertDialog 宽度：xs/sm 85% / md 60% / lg 40% / xl 520vp；min 280vp；圆角 16vp | ref:harmony-popup-ux.md | — | window-form.md |
| TH-61 | 三折叠弹窗阶梯：85%→80%→50%→40%；阔折叠 80%/60% | ref:trifold-ux-guide.md | — | orientation.md |
| TH-62 | ActionSheet：≥600vp 用 400vp 底部；操作项高 52vp | ref:harmony-popup-ux.md | — | window-form.md |
| TH-63 | BottomSheet：Peek 30-40% / Expanded 80-90% | ref:harmony-popup-ux.md | D07-05 | window-form.md |
| TH-64 | Popup：120-240vp、圆角 8vp；Toast：手机 70% 宽/平板 400vp | ref:harmony-popup-ux.md | — | window-form.md |
| TH-65 | 输入框：高 ≥40vp（推荐 48）、内边距左右 12 上下 8、占位 12fp | ref:harmony-feedback-ux.md | — | global-adaptation.md |
| TH-66 | 表单布局：<600vp 单列 / ≥600vp 双列 | ref:harmony-feedback-ux.md | — | global-adaptation.md |
| TH-67 | 空状态：插画 80-120vp、距标题 24vp、描述距按钮 32vp | ref:harmony-feedback-ux.md | — | global-adaptation.md |

### 8. 动效时长（TH-70~TH-74）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-70 | 全屏转场下限：<8.5" ≥200ms / 8.5-12" ≥250ms / >12" ≥300ms | xlsx:7.1.1.5.6 | xlsx:7.1.1.5.6 | global-adaptation.md |
| TH-71 | 时长表：响应 ≤100ms、按钮 100ms、列表项 150ms、Tab 200ms、Drawer 250ms、折叠 300ms | ref:harmony-motion-ux.md | — | global-adaptation.md |
| TH-72 | 启动页：空白页 ≤300ms、有内容 ≤3s | xlsx:7.1.1.5.8 | — | global-adaptation.md |
| TH-73 | 内外屏/折叠切换 ≤300ms；悬停态锁方向 | ref:flip-ux-guide.md | — | fold-form.md |
| TH-74 | "减少动画"开启：转场 0ms、按钮反馈 ≤100ms 保留 | ref:harmony-motion-ux.md | — | global-adaptation.md |

### 9. 折叠屏与窗口（TH-80~TH-90）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-80 | 悬停判定：铰链 30°-150°；上下分区 60%/40%；三折叠 60° 铰链折点约 32% 高度 | ref:foldable-dev-guide.md | D09-03 | fold-form.md |
| TH-81 | 折痕避让：上半屏 16vp(3mm)、下半屏 40vp(7mm)；折痕区无交互控件；容差 ±4vp | ref:detection-prompts.md | D09-04, D09-05 | fold-form.md |
| TH-82 | 悬停分区容差：视频底边距半屏 ≤15%、视频中心 ≤40%、控制区中心 >50% | bench:CaseHoverFolderStack | D09-03 | fold-form.md |
| TH-83 | 展开铺满：内容宽/屏宽 ≥0.95 | bench:CaseFoldHalfScreenBlank | D09-01 | fold-form.md |
| TH-84 | 三折叠四段态：FOLDED <360vp / PARTIAL_1 360-600 / PARTIAL_2 600-840 / FULLY_OPEN 840-1200 | ref:trifold-ux-guide.md | — | fold-form.md |
| TH-85 | 小折叠外屏：xs <360vp、字 ≥14fp、触控 ≥48×48vp、禁 AlertDialog | ref:flip-ux-guide.md | — | fold-form.md |
| TH-86 | 分屏映射：25%→xs / 50%→sm / 75%→md；窗口最小 320×200vp（PC 400×300vp） | ref:parallel-vision-guide.md | xlsx:7.2.1.2.1 | window-form.md |
| TH-87 | 悬浮窗判定：宽 <360 或高 <640 视为悬浮窗；尺寸 320×568 / 480×854 / 600×1068 | ref:parallel-vision-guide.md | D07-03 | window-form.md |
| TH-88 | 平行视界：≥600vp 触发、minWidth 600 | ref:parallel-vision-guide.md | — | window-form.md |
| TH-89 | 窗口按钮顺序：最大化→最小化→关闭；2in1 圆角 16vp | xlsx:7.4.1.1.2 | — | window-form.md |
| TH-90 | 键盘：全屏手机 40%-60% 屏高、平板横屏 30%-40%；输入框距底 ≥8vp | ref:multi-device-guide.md | D06-01 | avoid-area.md |

### 10. 设备专项（TH-99）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-99 | 元服务：启动无自定义动画/无开屏广告；一级页侧滑一键退出；胶囊区无遮挡 | xlsx:7.1.2.7.2/03/04/06 | xlsx:7.1.2.7.6 | global-adaptation.md |

### 11. 状态保持（TH-105~TH-108）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-105 | 横竖屏/折叠切换后：选中项、滚动位置、输入内容保持；弹窗关闭 | ref:rotation-guide.md | xlsx:7.2.1.1.1 | orientation.md |
| TH-106 | 折叠开合闭环：播放进度单调不减；暂停态 2s 差 ≤1s | bench:CaseOpenAndCloseContinuously | — | fold-form.md |
| TH-107 | 窗口调节/失焦再获焦：已键入文本、选中态保持 | xlsx:7.4.1.2.1 | — | window-form.md |
| TH-108 | 流转后 5 项：布局重检、滚动位置、表单内容、导航栈、交互模式 | ref:distribution-guide.md | — | window-form.md |

### 12. 像素级检测参数（TH-110~TH-112）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-110 | 颜色近似：RGB 各通道差 ≤3 | bench:CaseImmersiveStatusBar | — | size-layout.md |
| TH-111 | 几何 fixture：红色判定 R≥180 且 G≤100 且 B≤100；红像素计数下限 50；短边占比 [0.15, 0.55]；中心偏差容差 12%；宽高比偏差 ≤0.08 | bench:CaseAdaptiveImageStretchBanner | D11-01 | global-adaptation.md |
| TH-112 | 像素读取：BGRA_8888 字节序（data[0]=B、[1]=G、[2]=R、[3]=A） | bench:CaseImmersiveStatusBar | — | size-layout.md |

### 13. v1.1.0 新增阈值（TH-113~TH-118）

| 编号 | 阈值 | 溯源 | 引用检测项 | 域分册 |
|---|---|---|---|---|
| TH-113 | 可滑动控件高度：主要滑动控件高/屏高 ≥20% | docx:2.1.3.4 | D10-01 | global-adaptation.md |
| TH-114 | 阔折叠标题栏：高 ≤72vp；顶部固定区域 ≤1/4 窗高 | docx:4.2.1 | D13-01 | fold-form.md |
| TH-115 | 阔折叠搜索框：图标与标题栏同行（top 差 ≤10vp，垂直中心偏差 ≤10vp） | docx:4.2.2 | D13-02 | fold-form.md |
| TH-116 | 单行文本字数：双折叠展开/三折叠双屏竖/平板竖 ≤40 字；三折叠三屏横/平板横 ≤52 字 | docx:3.2.1.7 | D14-03 | immersive-text.md |
| TH-117 | 留白率：页面/控件内留白 ≤70%（非背景像素占比 ≥30%） | docx:3.2.1.9 | D14-04 | immersive-text.md |
| TH-118 | 2in1 沉浸式标题栏：高 40-72vp；顶部固定区域 ≤1/4 窗高 | docx:3.2.2.3 | D14-05 | immersive-text.md |

## 覆盖统计

- 83 阈值全收录
- 分组：断点栅格 9 / 触控交互 6 / 字体色彩 7 / 图标图片 9 / 信息占比 5 / 导航布局 9 / 弹窗反馈 8 / 动效时长 5 / 折叠窗口 11 / 设备专项 1 / 状态保持 4 / 像素参数 3 / v1.1.0 新增 6
- 溯源分布：ref 41 / xlsx 25 / bench 8 / docx 6 / assets 1 / 混合 2

## 判级口径

| 结果 | 判定 |
|---|---|
| FAIL（major） | 断点阈值错误、栅格列数错误、导航模式错误、内容截断/重叠/遮挡、状态丢失、崩溃白屏 |
| WARN（minor） | 尺寸/间距偏差 1-2vp、推荐级项目未达标 |
| PASS | 全部必须级达标；推荐级偏差已记录 |
| SKIP | 设备/断点不适用（守卫跳过，不计入分母） |

---
*本文档版本 1.0.0（v2.2 合并；对齐源规范 v1.5.0）*
