# Atomic ASCF Convert — 参考说明

## 官方权威文档

- **ASCF 使用命令行工具**：[run-ascf-cli](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/run-ascf-cli)
- **ASCF 开发指南**：[ascf-development-guide](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/ascf-development-guide)
- **ASCF API参考**：[ascf-reference](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/ascf-references)
- **元服务开发指导**：[运行 ASCF CLI](https://developer.huawei.com/consumer/cn/doc/atomic-guides/atomic-service-development)

使用规则：
- 面对小程序（微信/支付宝等）API接口、组件、框架更换为`ascf`对应内容时，可依赖官网文档。

### **ASCF 开发指南**文档映射

| 主题 | 官网导航章节 | 提取重点 |
|------|--------------|----------|
| 基础能力 | ASCF框架 -> 开发指南 -> 基础能力 | 访问网络、分包加载、访问媒体文件、授权、数据预拉取 |
| 开放能力 | ASCF框架 -> 开发指南 -> 开放能力 | 获取华为账号用户信息、接入支付服务、获取元服务链接、隐私托管 |
| 开发服务卡片 | ASCF框架 -> 开发指南 -> 开发服务卡片 | 元服务与卡片共享存储数据 |

### **ASCF API参考**文档映射

| 主题 | 官网导航章节 | 提取重点 |
|------|--------------|----------|
| 框架 | ASCF框架 -> API参考 -> 框架 | 文件结构、配置、视图层、逻辑层、自定义组件、hjs、防盗链能力 |
| 组件 | ASCF框架 -> API参考 -> 组件 | 视图容器、基础内容、表单组件、导航、媒体组件、地图、画布、开放能力 |
| API | ASCF框架 -> API参考 -> API | 基础、路由、跳转、界面、网络、数据缓存、媒体、文件、开放接口 |

## CLI 安装与验证

```bash
npm install @atomicservice/ascf-toolkit -g
ascf --help
```

若命令未找到：检查是否使用安装 Node 时的同一终端、全局 bin 是否已加入 PATH（Windows 用户可查 npm 全局 prefix）。

## 转换命令语义

执行 `ascf convert` 时：

- **`-i`**：填入**小程序工程目录**（微信/支付宝等平台的小程序根路径，含 `app.json` 的那一层）。
- **`-o`**：填入**已准备好的 ASCF 工程根目录**（通常由 **`ascf generate ... <ASCF工程根>`** 生成壳工程；或用户提供的等价可用 ASCF 工程）。

转换会在 `-o` 下生成或更新 **`ascf/`** 等目录，业务源码多在 `ascf/ascf_src` 下。转换完成后，请对照**元服务 / ASCF 开发指南**与团队规范，适配平台相关能力（接口、组件、权限、工程结构等）及上架与运行要求。

**注意**：`-o` 须为合法 ASCF 工程结构；仅手工新建空文件夹往往不满足工具预期。标准做法是在 `-o` 先执行 **`ascf generate`**（参数以 `ascf generate --help` 为准）；若 `generate` 已生成占位 **`ascf/`**，应以 **`convert` 产物为准**，必要时在备份后用 convert 输出的 **`ascf/`** 整目录替换工程根下原 **`ascf/`**。

## 转换报告位置

相对 **ASCF 工程根目录**（即 `-o` 指向的根）：

`ascf/ascf_src/__ascfConvertReport/index.html`

用途：

- 列出转换过程中的告警、错误与不兼容 API。
- 指导在 `ascf_src` 内做替换、 polyfill 或改写调用方式。


## 构建与调试安装

`ascf generate`、`ascf convert` 保持用于生成和转换；构建环境准备与参数说明见 [DevEco CLI 安装、环境与构建说明](../../references/deveco-cli.md)。在 ASCF 工程根执行：

```bash
devecocli build
```

需要清理时先执行 `devecocli build clean`，成功后再构建。需要构建、安装并启动时，先确认设备，并将 `{deviceId}` 替换为选定设备的完整 target：

```text
devecocli run --device {deviceId}
```

典型前置条件（以官方文档与环境为准）：

- 已安装 DevEco Studio 及对应 **HarmonyOS/OpenHarmony SDK**、命令行工具链。
- 设备 USB 连接或无线调试已就绪，**hdc** 可识别设备。
- 工程签名、包名、模块配置符合元服务要求（模板通常已带默认值，仍需按产品调整）。

若失败：收集终端完整输出、DevEco Build 窗口日志、报告 HTML 中相关条目。

## 与 DevEco Studio 的配合

- 转换完成后将 **ASCF 工程根** 作为项目打开或加入工作区，便于索引、调试与图形化构建。
- 小程序原仓库可保留在同一工作区便于对照 diff；注意 Agent 改代码时**明确当前编辑的是 ASCF 工程下的 `ascf_src` 还是原小程序**。

## 术语对照

| 用户常用说法 | 含义 |
|--------------|------|
| 小程序 | 泛指微信/支付宝等小程序（mini-program） |
| 微信小程序 | WeChat mini-program |
| 支付宝小程序 | Alipay mini-program |
| 元服务 / ASCF | Atomic Service / ASCF 工程 |
| HAP | HarmonyOS 应用包形态之一 |
| 转换报告 | `__ascfConvertReport` 下的 HTML |

<h2 id="ascf-app-json">ASCF app.json 配置参考（业务侧）</h2>

`app.json` 用于描述 **ASCF 小程序形态工程**的全局配置（页面列表、窗口表现、tabBar、分包等）。转换后通常位于 **`ascf/ascf_src/app.json`**（以实际工程为准）。

除全局 `app.json` 外，**每个页面还可有与之同名的页面 JSON**（如 `user.json` 与 `user.hxml`、`user.js`、`user.css` 同级），用于**仅在该页生效**的窗口与组件配置；说明见 **[页面 JSON 配置](#ascf-page-json)**。此外另有 **项目 JSON**，用于配置**编译工具行为**，与页面/UI 无关；见 **[ASCF 项目 JSON 配置](#ascf-project-json)**。

**与 `AppScope/app.json5` 的区别**：`AppScope/app.json5` 是 **HarmonyOS 应用级**配置（如 `bundleName` 等），二者**不是同一文件**、字段体系也不同。改 **`app.json`** 时按本节表格与 ToolKit 版本约束修改；改 **`AppScope/app.json5`** 须按官方元服务 / DevEco 工程要求，且遵守 `SKILL.md`「配置文件与 Agent 边界」。

### 基本配置示例

```json
{
  "pages": ["page/index/index"],
  "window": {
    "navigationBarTitleText": "ascf",
    "navigationBarTextStyle": "black"
  }
}
```

### 根节点属性

| 属性 | 类型 | 默认值 | 必填 | 描述 |
|------|------|--------|------|------|
| `entryPagePath` | string | 见下 | 否 | **默认启动首页**，默认为 `pages` 中第一项。**不支持**带页面路径参数。 |
| `pages` | `string[]` | — | **是** | 页面路径列表。 |
| `window` | `Object` | — | 否 | 全局的默认窗口表现。 |
| `tabBar` | `Object` | — | 否 | 底部 tab 栏的表现。 |
| `subpackages` | `Object[]` | — | 否 | **分包结构配置**。编译后保留 `pages` 字段，其他对齐官方约定。示例：`{"resource": "packageMore", "root": "packageMore", "pages": ["more/more"]}`（`resource`、`root`、`pages` 等以实际文档为准）。 |
| `usingComponents` | `Object` | — | 否 | 全局自定义组件配置。 |
| `resolveAlias` | `Object` | — | 否 | 自定义模块路径映射（`require` 路径按规则重写）。**依赖关系**：ASCF ToolKit **≥ 1.0.4**。写法与匹配规则见下文 **[`resolveAlias`（路径别名映射）](#resolvealias-路径别名映射)**。 |
| `lazyCodeLoading` | string | — | 否 | 配置自定义组件代码按需注入，目前仅支持 **`"requiredComponents"`**。**起始版本**：1.0.13。**依赖关系**：ASCF ToolKit **≥ 1.0.6**。 |
| `requiredBackgroundModes` | `string[]` | — | 否 | 声明需要后台运行的能力（数组）。目前支持例如 **`audio`**（后台音乐播放）等，以官方列表为准。 |

### `window` 对象

| 属性 | 类型 | 默认值 | 必填 | 描述 |
|------|------|--------|------|------|
| `navigationBarBackgroundColor` | HexColor | `#ffffff` | 否 | 导航栏背景颜色。 |
| `navigationBarTextStyle` | string | `black` | 否 | 导航栏标题颜色。当 **API version 12** 时，仅当 `navigationStyle = "custom"` 时可设为 `black` 或 `white`，**其他情况仅支持 `black`**。当 **API version 13 及以上** 时，可设为 `black` 或 `white`。 |
| `navigationBarTitleText` | string | — | 否 | 导航栏标题文字内容。 |
| `navigationStyle` | string | `default` | 否 | 导航栏样式，仅支持：`default`（默认样式）、`custom`（自定义导航栏，只保留右上角胶囊按钮）。 |
| `backgroundColor` | HexColor | `#ffffff` | 否 | 窗口的背景色。 |
| `backgroundTextStyle` | string | `dark` | 否 | 下拉 loading 的样式，仅支持 `dark` / `light`。 |
| `onReachBottomDistance` | number | `50` | 否 | 页面上拉触底事件触发时距页面底部距离，单位为 **px**。 |
| `enablePullDownRefresh` | boolean | `false` | 否 | 是否开启**全局**的下拉刷新。若仅需某一页行为不同，在该页的 **页面 `.json`** 中配置（见 **[页面 JSON 配置](#ascf-page-json)**）。 |

### `tabBar` 对象

| 属性 | 类型 | 默认值 | 必填 | 描述 |
|------|------|--------|------|------|
| `color` | HexColor | `#ffffff` | **是** | tab 上的文字默认颜色，**仅支持十六进制颜色**。 |
| `selectedColor` | HexColor | `#000000` | **是** | tab 上的文字选中时的颜色，**仅支持十六进制颜色**。 |
| `backgroundColor` | HexColor | `#ffffff` | **是** | tab 的背景色。 |
| `position` | string | `bottom` | 否 | tabBar 的位置，仅支持 `bottom` / `top`。 |
| `borderStyle` | string | `black` | 否 | tabBar 上边框颜色，仅支持 `black` / `white`。 |
| `list` | `Array` | — | **是** | tab 的列表，项结构见下表。 |
| `custom` | boolean | `false` | 否 | 是否开启自定义 tabBar 功能。**起始版本**：1.0.10。 |

### `tabBar.list` 每一项

| 属性 | 类型 | 必填 | 描述 |
|------|------|------|------|
| `pagePath` | string | **是** | 页面路径，**必须在 `pages` 中先定义**。 |
| `text` | string | **是** | tab 上按钮文字。 |
| `iconPath` | string | 否 | 图片路径；icon 大小限制为 **40kb**，建议尺寸 **81px × 81px**；**不支持网络图片**。 |
| `selectedIconPath` | string | 否 | 选中时的图片路径；限制同上。 |

<h3 id="resolvealias-路径别名映射"><code>resolveAlias</code>（路径别名映射）</h3>

配置项 **`resolveAlias`** 用于 **自定义模块路径的映射规则**。配置完成后，会对 **`require`** 中的模块路径按所设规则进行匹配，并转换为对应的真实路径。

**配置所在文件**：写在 **`ascf/ascf_src/app.json`**（ASCF 业务侧全局配置）的**根节点**，与 `pages`、`window` 并列。**不要**写进 **`AppScope/app.json5`**：后者是 HarmonyOS 应用级配置（如 `bundleName`、`vendor` 等），**不包含** `resolveAlias`。

**多条规则同时命中时**：选取 **最长匹配** 的那条规则做映射。

**配置示例**：

```json
{
  "resolveAlias": {
    "~/*": "/*",
    "~/index/*": "index/*",
    "@utils/*": "utils/*",
    "subBView/*": "subpackageB/view/*"
  }
}
```

**注意**

- `resolveAlias` 做的是 **路径匹配**；其中的 **key 与 value 均须以 `/*` 结尾**（与官方约定一致）。
- 按上表规则时，典型转换如下：

| `require` / 写法中的路径 | 映射结果 |
|--------------------------|----------|
| `~/component.js` | `component.js` |
| `~/index/components.js` | `index/components.js` |
| `@utils/test.js` | `utils/test.js` |
| `subBView/test.js` | `subpackageB/view/test.js` |

<h3 id="ascf-page-json">页面 JSON 配置（单页）</h3>

与 **全局** `app.json` 并列，每个页面目录下可有 **与该页主文件同名的 `.json`**，用于描述**本页**的窗口表现、下拉刷新、页面级组件等。例：`pages/user.hxml`（及 `user.js`、`user.css`）旁配置 **`pages/user.json`**。

**典型目录结构**（路径相对 `ascf/ascf_src/`，示意）：

```text
app.json
app.js
app.css
pages/
  user.json      ← 本页配置（页面 JSON）
  user.hxml
  user.js
  user.css
```

**全局 vs 单页**：

- 在 **`app.json`** 中放在 **`window`**（及具有全局含义的配置）里的属性，会对**所有页面**生效。
- 若**仅个别页面**需要不同配置，在**该页对应的页面 `.json`** 根级填写下表字段（不必再包一层 `window`）；通常表现为**覆盖或仅本页生效**（与常见小程序页面配置语义一致）。

### 页面 `.json` 根级可配置属性

| 属性 | 类型 | 默认值 | 必填 | 描述 |
|------|------|--------|------|------|
| `navigationBarBackgroundColor` | HexColor | `#ffffff` | 否 | 导航栏背景颜色，如 `#ffffff`。 |
| `navigationBarTextStyle` | string | `black` | 否 | 导航栏标题颜色。当 **API version 12** 时，仅当 `navigationStyle = "custom"` 时可设为 `black` 或 `white`，**其他情况仅支持 `black`**。当 **API version 13 及以上** 时，可设为 `black` 或 `white`。 |
| `navigationBarTitleText` | string | — | 否 | 导航栏标题文字内容。 |
| `navigationStyle` | string | `default` | 否 | 导航栏样式：`default`（默认）、`custom`（自定义导航栏，只保留右上角胶囊按钮）。 |
| `backgroundColor` | HexColor | `#ffffff` | 否 | 窗口的背景色。 |
| `enablePullDownRefresh` | boolean | `false` | 否 | 是否开启**当前页面**的下拉刷新。 |
| `backgroundTextStyle` | string | `dark` | 否 | 下拉 loading 的样式，仅支持 `dark` / `light`。 |
| `onReachBottomDistance` | number | `50` | 否 | 页面上拉触底事件触发时距页面底部距离，单位为 **px**。 |
| `disableScroll` | boolean | `false` | 否 | 为 **`true`** 时页面**整体**不可上下滚动。**仅在页面 JSON 中有效**；**不能**在 `app.json` 中配置。 |
| `usingComponents` | `Object` | — | 否 | **页面级**自定义组件配置；与 `app.json` 根上的全局 `usingComponents` 分工不同，按需仅在页面声明。 |

<h2 id="ascf-project-json">ASCF 项目 JSON 配置（编译）</h2>

**项目配置文件**用于配置 **ASCF 工程侧的编译行为**，供 ASCF 编译工具链使用；本技能通过 **DevEco CLI** 触发构建；与 **`app.json`**（全局页面与路由、`window` 等）、**页面 JSON**（单页窗口与表现）**职责不同**，不要混用或把编译项写进 `app.json`。

**权威说明**（具体文件名、字段、路径与示例 **以官网为准**）：

- [项目 JSON 配置（华为开发者）](https://developer.huawei.com/consumer/cn/doc/atomic-ascf/project-json-config)

**Agent / 人工注意**：无构建诉求、报错或文档依据时，不要随意改写项目 JSON；修改后应通过 **`devecocli build`**（或团队等价流程）验证编译结果。

## 常见问题与错误排查

### 排错前先收集（按涉及阶段勾选）

**通用**

- [ ] 完整终端输出，或 DevEco **Build** 窗口完整日志（从失败任务到报错结束，勿截断）
- [ ] `ascf --version`（或 `npm list -g @atomicservice/ascf-toolkit`）、`node -v`、`npm -v`
- [ ] ASCF 工程根路径（`-o` 根目录）与当前工作目录是否一致

**转换阶段（`ascf convert`）**

- [ ] **`-i`** 是否指向含 **`app.json`** 的小程序根；**`-o`** 是否为已从模板复制的 ASCF 壳工程根
- [ ] 小程序根是否已 `npm install`；路径是否过长或含特殊字符（按环境填写）

**构建阶段（`devecocli build` / IDE 构建）**

- [ ] `devecocli --version` 与实际构建命令
- [ ] 报错模块或 `hvigor`/编译器提示的关键文件（路径相对 ASCF 根）
- [ ] SDK / `compatibleSdkVersion` 与本地 DevEco 是否大致匹配（以官方为准）

**安装与调试阶段（`devecocli run --device {deviceId}`、`hdc`、真机 / 云调试）**

- [ ] `hdc list targets` 是否可见设备（云调试则按 HarmonyOS开发者中心 侧环境与设备说明）
- [ ] **`AppScope/app.json5`** 中 `bundleName` 是否已为 `com.atomicservice.` + ID（纯数字，非占位符）
- [ ] **`build-profile.json5`** 中 `app.signingConfigs` 是否非空且与当前签名一致

### 索引总表（快速定位）

| 分类 | 典型阶段 | 关键词 / 报错 |
|------|-----------|----------------|
| 云调试 / 引擎 / HSP | 安装、云真机 | 动态共享包（HSP）未安装、依赖模块不存在 |
| ToolKit 版本 | 联调 CLI | `unknown option '--serve'` |
| 构建与分包异步化 | 编译 | HSP 依赖检查错误、缺失文件 |
| 转换 CLI | `convert` | `contains error, please check it`、`build-profile.json5 not found`、`path` `undefined` |
| 真机安装 | `devecocli run --device {deviceId}` | `code:95683052`、依赖模块不存在 |
| H5 / 联调 | 运行 | H5 白屏、URL 请求报错 |

### A. HarmonyOS开发者中心云调试、ASCF 引擎与 HSP（动态共享包）

云侧入口：[HarmonyOS开发者中心](https://developer.huawei.com/consumer/cn/hdc-console#/home/) → 应用管理，选择与当前工程 appId 对应的元服务；云调试环境与设备以当前平台实际提供的信息为准。

**现象**  
在 **HarmonyOS开发者中心**"应用管理"页面中选择”云调试“安装 ASCF 元服务安装包失败，提示依赖的**动态共享包（HSP）模块未安装**。

**原因**  
云调试所用设备/环境**未安装 ASCF 引擎**（或运行时尚未就绪），导致相关 HSP 无法解析。

**处理**  
在云调试设备上，于**负一屏**或**应用市场**搜索 **「元服务ASCF示例」**，安装并**运行**一次，以触发 **ASCF 引擎**的安装（与「真机安装」类问题同源，见分类 E）。

---

### B. ASCF ToolKit（`ascf` CLI）版本过低

**现象**  
元服务无法正常按预期启动；命令行使用**热重载相关能力**时报错：`error: unknown option '--serve'`。

**原因**  
当前 **ASCF ToolKit** 版本**低于**该能力所需的最低版本（你方经验阈值为 **1.0.4 及以上**，以官方发布说明为准）。

**处理**  
升级全局 **`@atomicservice/ascf-toolkit`** 至 **1.0.4 或以上** 后重试（例：`npm install @atomicservice/ascf-toolkit -g`），并在**同一终端**确认 `ascf --version`。

---

### C. 构建期 HSP 依赖 / 分包异步化与 `module.json5`

**现象**  
编译过程中报错：**HSP 依赖检查错误**、**缺失文件**等（与 ASCF 运行时 / HSP 版本要求相关）。

**原因**  
**分包异步化**等能力依赖 **ASCF 运行时**达到指定版本（你方整理为 **1.0.8 及以上**）；需在**主包**的 **`module.json5`** 中声明对 **`com.huawei.hms.ascfruntime`** 模块的依赖，版本与 **`versionCode`** 以官方/模板为准。

**处理**  
在**主包**的 **`module.json5`** 中增加或合并 **`dependencies`**（示例需与当前工程模块结构一致；**`versionCode` 请与官方要求对齐**）：

```json
"dependencies": [
  {
    "bundleName": "com.huawei.hms.ascfruntime",
    "moduleName": "ascf",
    "versionCode": 10008300
  }
]
```

保存后重新编译；若仍有 HSP 报错，结合分类 A/E 确认设备侧引擎已安装。

---

### D. 命令行转换工具：`convert` 路径与 JSON

#### D1. `ERROR: XXX contains error, please check it.`

**处理**

1. **确认路径**：报错中的 **`XXX` 路径是否存在**；若该路径下应存在某个 **JSON**（或配置文件），是否**确实存在于磁盘**。  
2. **校验 JSON**：打开报错指向的 **JSON 文件**，检查语法与结构（逗号、引号、括号等），**修复为合法 JSON** 后重试 `ascf convert`。

#### D2. `ERROR: build-profile.json5 file not found.`

**处理**

1. **核对工作目录与 `-o`**：编译/转换命令中的路径参数应为 **元服务 ASCF 模板工程根目录**（即含 **`build-profile.json5`** 的那一层，通常即 **`ascf convert -o` 指向的根**）。  
2. **核对工程完整性**：该根目录下应存在 **`build-profile.json5`**；若损坏或误删，可用**新建/恢复的 ASCF 模板工程**打底，再按需合并或保留既有 **`ascf_src`** 等目录（注意备份与版本管理）。

#### D3. `TypeError [ERR_INVALID_ARG_TYPE]: The "path" argument must be of type string. Received undefined`

**处理**

1. **检查传入路径**：`-i`、`-o` 及工具要求的其它路径参数是否**均已提供**且为**字符串**、路径**真实存在**。  
2. **检查小程序 `app.json`**：源工程小程序根下 **`app.json` 是否存在**；文件内容是否为**合法 JSON**（结构错误可能导致工具内部解析失败并表现为路径 `undefined`）。

---

### E. 真机安装失败：依赖模块不存在（与 ASCF 引擎）

**现象**  
调试运行/安装失败，报错包含：`Install Failed: error: failed to install bundle. code:95683052 error: Failed to install the HAP or HSP because the dependent module does not exist.`

**原因**  
手机（或目标环境）上**未安装 ASCF 引擎**时，相关 **ASCF HSP** 往往**不会自动满足**，安装链路上的依赖模块报缺失。

**处理**

1. **核查引擎是否已安装**（示例命令，需在设备已 `hdc` 连接时使用；多真机必须先由用户选择并使用完整 `deviceId`）：  
   `hdc -t {deviceId} shell bm dump-shared -n com.huawei.hms.ascfruntime`  
   根据输出确认共享包 / 引擎状态是否异常。
   **必须使用 `bm dump-shared`**：`bm dump -n` 只查普通应用；`bm dump -a` 可辅助列出普通应用，但 ASCF Runtime 属于共享库，不会出现在该列表中，二者都不能替代 `dump-shared`。
2. **安装引擎**：于设备**负一屏**或**应用市场**搜索 **「元服务ASCF示例」**，安装并**运行**一次以完成 **ASCF 引擎**安装后，再执行 **`devecocli run --device {deviceId}` 或 IDE 安装**。

---

### F. H5 页面调试：白屏或 URL 请求报错

**现象**  
调试时 **H5 页面白屏**，或 **URL 请求报错**。

**处理**  
在调试手机上：**设置 → 开发者选项**，开启 **「开发中元服务豁免管控」**（表述以系统 UI 为准），再重新进入页面/发起请求验证。

---

## 安全与版本

- 勿将签名证书、密钥、用户隐私数据写入技能仓库或日志粘贴到公开处。
- Node、DevEco、`ascf-toolkit`、ASCF **运行时** 版本不一致时，行为与 **`versionCode`** 要求以当时官方文档及 HarmonyOS开发者中心 说明为准；上表中的版本数字（如 1.0.4、1.0.8、`10008300`）仅作你方经验对齐，升级后请自行核对。
