# Taro 转 ASCF 元服务转换工作流

## 适用范围与路由

本流程仅适用于 Taro 源码工程。`package.json` 中存在 `@tarojs/taro`、`@tarojs/cli`、`@tarojs/plugin-platform-ascf` 等 `@tarojs/*` 依赖，或包含 `config/index.js`、`config/index.ts`、`src/app.tsx`、`src/app.vue` 等典型结构时，使用本流程。

**禁止对 Taro 源码工程执行 `ascf convert -i`。** 正确链路是：Taro 将源码编译到 ASCF 壳工程的 `ascf/ascf_src`，再从 Taro 工程根执行 `npm run run:ascf`（pnpm 工程用 `pnpm run run:ascf`），由项目脚本进入 ASCF 工程构建并安装 HAP。实际可用的 Taro 版本、插件和配置以项目 lockfile 锁定版本及 [Taro 元服务官方文档](https://docs.taro.zone/docs/harmony/meta) 为准。

## 工作流

开始执行前，按用户目标列出待办清单；执行中说明已完成、进行中和待处理事项，结束时如实报告结果及阻塞。

执行顺序：**准备依赖 → 在 Taro 源端完成主题适配及白屏风险预检、修复 → 统一执行 `build:ascf` → 检查生成产物 → `dev:ascf` → 核验签名与设备 → `run:ascf`**。第 4 节只准备依赖，第 5 节集中完成首次编译前可确定的适配，第 6 节统一编译安装；不要先编译一次再开始主题适配或白屏风险检查。

### 1. 检查工程与依赖

1. 确认 **DevEco Studio** 已安装并可启动。它提供 HDC 工具链，用于打开 ASCF 工程、关联元服务、配置签名和真机调试。
2. 按 [Node 运行时与构建依赖匹配](../../../references/node-runtime-compatibility.md)核验终端与内部编译运行时，版本须分别满足 Taro、包管理器、Hvigor/ASCF 及实际依赖要求；不能将“Node.js 18 以上”视为整条链路兼容的充分条件。先检查终端：

   ```bash
   node -p 'JSON.stringify({execPath:process.execPath,version:process.version})'
   ```

3. 确认已安装 ASCF CLI，且终端可执行 `ascf`：

   ```bash
   npm install @atomicservice/ascf-toolkit -g
   ascf --version
   ```

4. 先识别工程包管理器、锁文件和已安装依赖。依赖已就绪时按第 4.1 节跳过重复安装，继续第 5 节源端适配；需要安装时，npm 与 pnpm 分别走对应分支，安装范围包含 dependencies 和 devDependencies。
5. 检查 `@tarojs/cli` 实际版本不低于 **4.1.2**；通过 `npm ls @tarojs/taro` 和 `npm ls @tarojs/cli` 分别核对核心包与 CLI。版本调整示例、Webpack 5.91.0 及测试工具版本例外见第 4 节。
6. 确认已配置 ASCF 平台插件。缺少 `@tarojs/plugin-platform-ascf` 时，安装与当前 Taro 主版本相同的开发依赖，并在 Taro 配置中启用；禁止跨主版本单独升级任意 `@tarojs/*` 包。

#### 包管理器检测与后续命令约定

Node.js 可用不代表 pnpm 已安装。检查 `package.json` 的 `packageManager`、工程说明、CI 安装命令与锁文件；工程明确要求 pnpm 且已有 `pnpm-lock.yaml` 时，安装、版本查询和脚本执行均使用 pnpm。未指定且使用 npm 锁文件的工程继续使用 npm；约定与多个锁文件相互冲突时先核实，不擅自删除锁文件。

在终端检查：

~~~bash
node --version
npm --version
pnpm --version
~~~

`pnpm --version` 不可用时先记录缺失：npm 工程无需因此安装 pnpm，pnpm 工程则按第 4.1 节准备。Node.js 还需满足选定 pnpm 版本的运行要求，不能只检查 Taro 要求。

**包管理器全流程保持一致（硬性）：前期已按工程约定使用 `pnpm install` 安装依赖，后续必须继续使用 pnpm，不得切回 `npm run ...`。** 即使是失败重试、签名配置后继续执行或中断后恢复，也必须沿用已确认的包管理器。

以下仅说明 pnpm 命令约定；完成第 4 节依赖准备和第 5 节源端适配后，才在第 6 节从 **Taro 工程根**依次执行（前一步成功且对应产物检查或安装前置核验通过后，才进入下一步）：

```bash
pnpm run build:ascf
pnpm run dev:ascf
pnpm run run:ascf 2>&1
```

待办清单、进度说明和最终报告必须同样使用这些实际 pnpm 命令。若中途因签名等问题阻塞，应在进度说明中记录“工程包管理器：pnpm”，恢复后继续沿用。使用 `npm install -g pnpm@<版本>` 准备 pnpm 工具，不代表工程改用 npm。

**后文 npm 示例仅适用于 npm 工程；pnpm 工程必须先按下表替换后再执行，包括修复后验证、重试、热更新与真机安装，不得原样复制 npm 示例。**

| 动作 | npm 工程 | pnpm 工程 |
| --- | --- | --- |
| 查询核心包 / CLI | `npm ls @tarojs/taro @tarojs/cli` | `pnpm list @tarojs/taro @tarojs/cli --depth 0` |
| Taro 编译 | `npm run build:ascf` | `pnpm run build:ascf` |
| ASCF 编译 | `npm run dev:ascf` | `pnpm run dev:ascf` |
| 真机安装 | `npm run run:ascf` | `pnpm run run:ascf` |
| 热更新 | `npm run watch:ascf` | `pnpm run watch:ascf` |
| 发布脚本 | `npm run release:ascf` | `pnpm run release:ascf` |

### 2. 准备 ASCF 壳工程

#### 2.1 确定真实 Taro 源工程根（硬性）

以包含当前 Taro 应用 `package.json`、Taro 配置和 `src/` 的目录作为 **Taro 工程根**；monorepo 中应定位具体应用目录，不能将仓库根、工作区根、当前终端目录或 Taro 工程的父目录直接当作应用根。

**ASCF 工程根固定为 `<Taro工程根>/ascf-project`：目录名必须是 `ascf-project`，且必须是已确认 Taro 源工程根的直接子目录。** 本版本不允许用户指定其他位置或目录名；不得采用同级、父级、其他外部目录，也不得沿用原生小程序转换的同级生成规则。

例如：

| 路径角色 | 本例绝对路径 |
| --- | --- |
| Taro 工程根 | `D:\AICoding\taro-demo\taro-vue-test4\taro-vue-main` |
| 正确的 ASCF 工程根 | `D:\AICoding\taro-demo\taro-vue-test4\taro-vue-main\ascf-project` |
| Taro 编译输出目录 | `D:\AICoding\taro-demo\taro-vue-test4\taro-vue-main\ascf-project\ascf\ascf_src` |
| 错误位置，禁止生成或复用 | `D:\AICoding\taro-demo\taro-vue-test4\ascf-project` |

#### 2.2 核对绝对路径并生成

执行前须向用户简要展示已确认的 **Taro 工程根**和唯一 **目标 ASCF 工程根 `<Taro工程根>/ascf-project`**，核对目录名及直接父目录；这是执行前检查，不是让用户另选位置。

**ASCF 工程根完整绝对路径不得含中文或其他非 ASCII 字符。** 若当前 Taro 工程路径含中文，应先迁移至英文路径后再创建壳工程。

在已确认的 **Taro 工程根**运行命令，`ascf generate` 的最后一个参数使用带引号的目标绝对路径，不能把未确认基准的 `./ascf-project` 交给处于父目录的终端执行。本例为：

~~~cmd
ascf generate --tid HelloASCF --appId 1111111111111111111 --appName x --appDesc x --appNameEn x --appDescEn x --deviceTypes phone "D:\AICoding\taro-demo\taro-vue-test4\taro-vue-main\ascf-project"
~~~

本例路径仅用于说明；执行时从当前用户实际的 Taro 工程根派生目标，不得硬编码本例路径。正式发布前将占位 `--appId` 改为真实纯数字元服务 ID，并按产品调整设备类型。

**真实 appId 与签名**：生成壳工程、执行 `build:ascf` 或 `dev:ascf` 时可使用占位 appId。真机安装前确认真实元服务身份。关联或签名尚未完成时，请开发者在 IDE 中完成配置，再继续安装，无需重新转换。

若固定目标下已有可用壳工程，应先按第 2.3 节核验位置和结构后复用。发现其他位置已有壳工程时，说明路径偏差，不自动删除、移动或覆盖其中的签名与用户修改。

#### 2.3 校验生成位置与后续配置一致（硬性门禁）

生成或复用壳工程后，必须实际检查以下各项；不能仅凭 `ascf generate` 成功就继续：

1. 从已确认的 Taro 源工程根派生唯一目标 `<Taro工程根>/ascf-project`。将 Taro 根、预期目标和实际 ASCF 根规范化为绝对路径，消除 `.`、`..` 和尾部分隔符。
2. 实际 ASCF 根必须与该唯一目标完全一致，目录名必须是 `ascf-project`，直接父目录必须是 Taro 源工程根。按路径组件及当前文件系统大小写规则比较，不能仅比较名称前缀。存在符号链接或 Windows junction 时核对真实目标，不得借工程内链接指向工程外位置。
3. 在这个已校验目录下检查 `AppScope/app.json5`、根目录 `hvigorfile.ts` 和 `ascf/`。不能借用父级、同级或其他目录下的文件通过检查。
4. 以 Taro 工程根解析 `outputRoot: 'ascf-project/ascf/ascf_src'` 和所有 ASCF 脚本中的 `cd ./ascf-project`，确认均指向上述唯一壳工程。禁止改名、改成绝对外部路径或用 `../` 指向同级目录。

| 路径角色 | 绝对路径与判定 |
| --- | --- |
| Taro 工程根 | `D:\AICoding\taro-demo\0910-taro4-01\test1\boot-taro-react-main` |
| 唯一正确的 ASCF 工程根 | `D:\AICoding\taro-demo\0910-taro4-01\test1\boot-taro-react-main\ascf-project` |
| 错误的同级目录 | `D:\AICoding\taro-demo\0910-taro4-01\test1\boot-taro-react-main-ascf`，禁止采用 |
| 错误的工程内自定义目录 | `D:\AICoding\taro-demo\0910-taro4-01\test1\boot-taro-react-main\custom-ascf`，目录名不符，禁止采用 |

**任一项不通过，禁止进入后续配置、Taro 编译及构建安装。** 报告实际路径、唯一预期路径与失败原因，纠正后重新校验。本版本不允许用户指定其他位置作为例外；已有错误位置的壳工程不能直接复用，也不得自动删除、移动或覆盖其中的签名和用户修改。

### 3. 配置 Taro 的 ASCF 输出

以下改动均在 **Taro 工程根**完成。目标是让 Taro 仅在 ASCF 目标下写入 `ascf-project/ascf/ascf_src`，并提供 Taro 编译和 ASCF 构建入口。

#### 3.1 配置 `outputRoot`

在 `config/index.js` 或 `config/index.ts` 中，将原有输出目录改为按目标平台分流：

```ts
outputRoot: process.env.TARO_ENV === 'ascf'
  ? 'ascf-project/ascf/ascf_src'
  : 'dist'
```

其中 `ascf-project` 是本版本固定目录名，不得替换；`outputRoot` 必须指向 `<Taro工程根>/ascf-project/ascf/ascf_src`。不得把输出目录设为 `entry/src/main/resources/rawfile/` 或 `ascf/ascf_build/`，二者都是 ASCF 构建管理的输出/中间目录。

#### 3.2 配置 `package.json` 脚本

在已有 `scripts` 对象中**合并**脚本，禁止覆盖项目原有脚本。以下 `./ascf-project` 是固定路径，必须保留，不得替换为其他位置：

```json
{
  "scripts": {
    "build:ascf": "taro build --type ascf",
    "watch:ascf": "cd ./ascf-project && ascf compile . --serve --logging debug",
    "dev:ascf": "cd ./ascf-project && ascf compile . -c -m --logging debug",
    "run:ascf": "cd ./ascf-project && ascf build assembleAndInstallHap -r . --logging debug",
    "release:ascf": "cd ./ascf-project && ascf compile . -c"
  }
}
```

第 3.2 节已在 package.json 的 scripts 中合并 `run:ascf` 等脚本键（键名不是 `npm run run:ascf`）。执行入口统一为 **Taro 工程根**的 `npm run <脚本名>`；pnpm 工程使用 `pnpm run <脚本名>`。脚本内部已处理 `cd ./ascf-project`，不要先切入壳工程再执行同一脚本，也不要绕过脚本另行执行内部构建命令。

三个脚本职责必须区分清楚，不可混为一谈：

- `build:ascf`：仅把 Taro 源码编译为 ASCF 源码工程，产出并更新 `<ASCF工程根>/ascf/ascf_src`；**不**编译 ASCF 工程、**不**构建 HAP、**不**涉及签名与真机。
- `dev:ascf`：进入 ASCF 工程，编译该 ASCF 源码工程（`ascf compile`），用于本地编译验证。
- `run:ascf`：在已配置真实 appId、有效签名并连接真机的前提下，构建 HAP 并推送到手机。

### 4. 检测依赖版本并准备依赖

#### 4.1 先检查依赖状态，已就绪时跳过安装

本流程按提供的接入要求，将 **`@tarojs/cli >= 4.1.2`** 作为 ASCF 平台编译的最低版本门槛。检查 `package.json` 的 `dependencies` / `devDependencies` 与实际安装结果，不能只看声明范围。

**已有依赖时优先复用**：若 package.json 中相关版本符合要求，工程已有完整的 `node_modules`，且本轮未修改依赖声明或锁文件，则无需重复安装。结合已有检查结果，按第 1 节选定的包管理器查询核心包和 CLI 的实际版本；确认依赖就绪后继续第 5 节主题适配与白屏风险预检，本节不执行 `build:ascf`。

仅有 `node_modules` 目录不代表安装完整；若依赖检查或第 6 节统一编译时暴露缺包、安装损坏或版本不匹配，再针对该原因安装或调整依赖。普通源码/配置编译错误应修正对应文件，不默认重装依赖。

##### pnpm 工程：按锁文件安装

工程要求 pnpm 且已有 `pnpm-lock.yaml` 时，进入本分支。**pnpm 的安装版本必须优先遵循工程配置，不预设固定版本。**

1. 优先读取工程 `package.json` 的 `packageManager`（如 `pnpm@<版本>`）；workspace 同时检查工作区根配置。
2. 未指定精确版本时，结合 `engines.pnpm`、工程说明和 CI 配置确定版本；这些要求应彼此兼容。
3. 运行 `pnpm --version`；本机版本符合工程要求时直接复用，无需全局重装。
4. 需要安装或调整时，将下方 `<工程要求的版本>` 替换为核对后的实际版本；不能原样执行占位符，也不能擅自固定旧示例版本或安装 latest。若工程未指定版本，先检查现有 pnpm 与 Node.js、锁文件的兼容性；仍无法确定时再向用户确认。`lockfileVersion` 不是 pnpm 的精确版本号，不能直接拿来安装。

需要准备 pnpm 并安装依赖时，在终端依次执行：

~~~bash
npm install -g pnpm@<工程要求的版本>
pnpm --version
pnpm install --frozen-lockfile
pnpm list @tarojs/taro @tarojs/cli --depth 0
~~~

已安装且版本符合约定时跳过全局安装。这里 npm 仅用于安装 pnpm 工具，不用于该工程的依赖安装。独立工程在 Taro 工程根执行安装；pnpm workspace 在拥有锁文件的工作区根安装，再回到目标 Taro 应用目录执行脚本。

`--frozen-lockfile` 保持现有锁文件不变；若它因 package.json 与锁文件不一致而失败，先判断是否是本轮有意调整依赖。仅在确实需要同步本轮依赖修改时执行 `pnpm install --no-frozen-lockfile`，核对锁文件差异，再执行 `pnpm install --frozen-lockfile` 验证。不要改用 npm 安装、删除锁文件或把冻结模式失败当作网络错误。

如果依赖已由选定版本的 pnpm 安装完整，声明与锁文件一致，则跳过重复安装，继续第 5 节源端适配，完成后再统一执行第 6 节编译安装。

##### npm 工程：按现有安装规则处理

**需要安装时**：缺少或未完整安装依赖，或已修改 package.json 依赖声明/锁文件时，npm 工程在 **Taro 工程根**执行以下步骤；版本不满足时先按第 4.2 节调整：

~~~bash
npm install --legacy-peer-deps
npm ls @tarojs/taro
npm ls @tarojs/cli
~~~

`npm install --legacy-peer-deps` 根据 package.json 和锁文件安装依赖；构建所需的 devDependencies 也必须安装，不能使用省略开发依赖的安装模式。`--legacy-peer-deps` 跳过 peerDependencies 的强制解析，并不证明依赖兼容，仍须通过编译验证。

`npm ls @tarojs/taro` 检查核心运行包，`npm ls @tarojs/cli` 单独检查 CLI；前者不能代替 CLI 的最低版本核验。

#### 4.2 版本不满足时调整依赖

CLI 低于 4.1.2、核心包版本不一致或缺少 ASCF 插件时，修改 package.json 的相关依赖。**`@tarojs/cli` 必须为 4.1.2 或以上，才满足本流程的 ASCF 平台转换版本要求；版本不满足时，优先将相关核心依赖统一升级为 `^4.1.2`，以最低支持版本为调整基准。** Webpack 保持 **5.91.0**。已有满足要求且能正常构建的版本线不因本示例而降级。

| 包 | 调整示例 |
| --- | --- |
| `@tarojs/taro` | `^4.1.2` |
| `@tarojs/cli` | `^4.1.2` |
| `@tarojs/webpack5-runner` | `^4.1.2` |
| `@tarojs/taro-loader` | `^4.1.2` |
| `@tarojs/plugin-platform-ascf` | `^4.1.2` |
| `babel-preset-taro` | `^4.1.2` |
| `eslint-config-taro` | `^4.1.2` |
| `webpack` | `5.91.0` |

按项目实际位置合并至 dependencies 或 devDependencies，保留无关依赖与现有 scripts。核心包应统一调整，避免只升级 CLI 或平台插件。

**例外：`@tarojs/test-utils-vue3` 不跟随核心包改成 `^4.1.2`。** 按提供的接入资料，该测试工具使用独立的 0.x 版本线；存在该包时保留项目当前兼容的 0.x 版本，不存在时无需新增。

`^4.1.2` 是版本范围，并非精确锁定 4.1.2；实际解析版本以锁文件和安装结果为准。需要精确固定时使用 `4.1.2`，并保持核心包一致。

#### 4.3 确认依赖就绪并进入源端适配

已经调整依赖或确需补装依赖时，按第 4.1 节对应包管理器分支完成安装、必要的锁文件同步及实际版本核验；本轮已完成的安装和查询无需重复执行。安装或版本核验失败时先处理原始错误，不带着已知依赖问题进入后续步骤。

依赖就绪后，集中完成第 5 节源端适配，再进入第 6 节统一编译安装。若适配涉及新增依赖或可复现的依赖补丁，按同一包管理器完成安装及补丁应用检查，再进入编译。

### 5. 在 Taro 源端适配 ASCF 约束

本节必须在首次 `build:ascf` 前执行。主动检查主题配置和可能导致启动白屏的源码、依赖加载风险，对有依据的问题先完成修复；不要等编译或装机后才开始检查。集中完成本轮适配后进入第 6 节，不为每一项源码修改分别启动完整构建流程。

#### 5.1 主题与配置适配

ASCF 的 `app.json` 不支持 `theme.json` 中 `@变量` 形式的直接引用时，必须修改 Taro 源配置，例如 `src/app.config.js`、`src/app.config.ts` 或实际生成全局配置的源文件；**不要**直接修改 `ascf-project/ascf/ascf_src/app.json`，否则下次 Taro 构建会覆盖。

例如，可仅在 `TARO_ENV === 'ascf'` 时将主题变量解析为实际值：

```js
const theme = require('./theme.json');
const $t = (key) => process.env.TARO_ENV === 'ascf'
  ? theme?.light?.[key.replace('@', '')]
  : key;
```

随后在 `window` 配置中使用 `$t('@bgColorTop')` 等形式。首次编译前检查所有主题引用及对应键，确认 ASCF 分支能够解析为具体值；若主题缺少对应键，应在源码主题配置补齐实际值或提供符合 ASCF 要求的默认值。完成本节全部适配后，在第 6 节统一执行 `build:ascf` 并核验生成的 `app.json`，本小节不单独触发编译。

#### 5.2 启动白屏与第三方依赖兼容性

在首次 `build:ascf` 前，以“转换后可能因入口或依赖不兼容而白屏”为风险假设，主动完成以下源码与导入链检查，并修复已确认的问题；无需等待用户报告白屏。发现风险时按证据适配，不盲目删除依赖。静态检查不能代替目标环境运行验证，无法确认的能力记录为待验证项，不宣称已消除全部白屏风险。

##### 白屏风险预检（首次编译前）

1. 检查应用入口及其导入链中的 polyfill、SDK 和浏览器相关依赖，包括传递依赖。重点关注模块加载时立即执行的代码：
   - 读取 `window`、`document`、`navigator` 等全局对象；
   - 访问 `Event`、`EventTarget`、`AbortController`、`AbortSignal`；
   - 在顶层创建实例、建立原型继承、注册事件或初始化 SDK。
2. 核对上述 API 在目标 ASCF 服务侧执行上下文中的实际可用性。不得把浏览器、Node.js、其他小程序平台或视图侧的验证结果直接当作服务侧能力证明；缺少目标环境证据时标记待验证。
3. 区分全局对象属性与裸标识符。兼容层向 `root.EventTarget` 写入属性，不一定证明依赖中的 `EventTarget` 标识符可访问，需在实际执行上下文中验证。不得将单个工程的观察概括为所有 ASCF 版本的统一限制。
4. 对上述风险依赖记录“实际版本 → 入口导入链 → 顶层访问位置 → 属性或裸标识符 → 目标环境证据 → 处理结论”。先加载了 polyfill、Node.js 中运行正常或依赖已安装，都不能单独作为 ASCF 兼容性通过依据。未取得目标环境证据时写明“入口兼容性待验证”，不要笼统写“白屏检查通过”。

##### 适配原则

1. 平台专用依赖应按目标平台加载。ASCF 分支使用 `process.env.TARO_ENV === 'ascf'`；判断必须覆盖依赖加载本身，仅包住初始化调用可能无效，因为静态 `import` 的依赖可能已在模块求值阶段抛错。采用项目构建器支持的条件加载或平台拆分方式，并检查生成产物中的加载路径及执行顺序。
2. 不得把“跳过 polyfill”直接认定为完整修复。继续检查业务代码及传递依赖是否使用该 API；仍有使用时，确认平台原生实现可用，或提供经过验证的兼容实现。
3. 不得通过空实现、吞掉异常或禁用必要业务功能掩盖白屏。兼容实现除避免抛错外，还应满足调用方需要的事件监听、取消信号、错误传播和资源清理等行为。
4. 持久修复应放在 Taro 源码、构建配置或可复现的依赖补丁中。不得只修改 `node_modules` 或 ASCF 生成目录；依赖补丁须按工程包管理器机制保存，保证重新安装后仍能应用。

##### 预检完成条件

记录检查范围、发现的风险、修复位置及待运行验证项。主题配置和已确认的入口、依赖问题应在源端完成适配；存在尚未修复的已知启动错误时先处理，再进入第 6 节。仅凭静态检查无法确认的目标环境行为保留待验证，不以猜测增加兼容层或禁用业务功能。

首次编译后还需检查生成产物中的主题值、依赖加载路径与执行顺序，确认适配实际生效；检查统一放在第 6 节执行。修复后验证沿用第 6 节，用户后续反馈白屏时按第 7 节进一步诊断。

具体案例见[排障规范附录](troubleshooting.md#附录入口-polyfill-导致白屏的案例)。

### 6. 统一执行 Taro 编译、ASCF 编译与真机安装

完成第 4 节依赖准备和第 5 节主题适配、白屏风险预检与修复后，按以下顺序统一验证。仅修改源码或配置时无需重复安装依赖；修改依赖声明或补丁时先完成对应依赖准备。

1. 在 **Taro 工程根**执行 `npm run build:ascf`（pnpm 工程执行 `pnpm run build:ascf`）。
2. 成功后检查 `<ASCF工程根>/ascf/ascf_src`：包含本次生成的 `app.json`、页面和资源；主题配置已解析为具体值，不残留不支持的 `@变量` 引用；条件加载或兼容实现已反映在生成产物的加载路径及执行顺序中。该目录是生成的 ASCF 源码工程产物，不是最终 HAP，也不是长期手工维护的源码目录。
3. 产物检查通过后，在 **Taro 工程根**执行 `npm run dev:ascf`（pnpm 工程执行 `pnpm run dev:ascf`）。此步骤编译 ASCF 源码工程，不需要签名或关联真实 appId；执行前核验已确认的 ASCF 工程绝对路径不含中文或其他非 ASCII 字符，并完成 [Node 运行时与构建依赖匹配](../../../references/node-runtime-compatibility.md)中的运行时核验。后续 `run:ascf` 调用 Hvigor 时仍须核对其内部 ASCF 子进程，不以 `dev:ascf` 成功代替该项检查。
4. 两步编译成功后，按第 6.1、6.2 节核验真实 appId、签名及设备，前置就绪后执行 `run:ascf`，并按第 6.3 节报告安装结果。

前一步失败时先保留原始错误并处理，不继续后续命令。若产物检查或编译暴露问题，在 Taro 源码、配置、可复现的依赖补丁或有依据的 ASCF 壳工程配置中修复，按文末“Taro 源码变更后的强制闭环”重新验证；不得手改生成产物。

#### 6.1 HAP 构建与安装前强制核验

在执行 `ascf build`、`run:ascf`、`watch:ascf` 或安装 HAP 前，核验。**核验必须以现场重新读取文件为准：用 read 工具当场读取以下两个文件的最新内容，以本次读取到的值为准，禁止复用本会话早前读取的结果、转换阶段生成壳工程时的记录、历史报告或技能示例中的占位 appId/bundleName。** 签名命令或他人修改文件后，必须重新读取确认，不得沿用旧结论：

1. `<ASCF工程根>/AppScope/app.json5` 的 `bundleName` 为真实的 `com.atomicservice.<纯数字元服务ID>`，不得保留生成模板中的占位 appId。
2. 直接读取已确认的 **ASCF 工程根目录**下的 `build-profile.json5`，检查 `app.signingConfigs` 数组是否有配置项：`"signingConfigs": []` 或字段缺失表示未配置签名；非空数组表示已有签名配置，不能将占位配置视为有效签名。文件不存在、读取失败或 JSON5 解析失败时，明确报告无法完成核验。

签名配置检查以该文件的 `app.signingConfigs` 为依据，禁止通过全局或递归搜索 `.p12`、`.cer`、`.p7b`、`.csr` 文件判断是否已配置签名，包括使用 `-Recurse -Include *.p12,*.cer,*.p7b,*.csr`。证书文件存在不代表当前 ASCF 工程已配置签名，证书存放在工程外也不代表未配置签名。

构建因签名、证书或 Profile 报错时，保留原始错误，暂停受阻步骤。开发者在 IDE 中手动完成配置后，再从该步骤继续。

#### 6.2 自动检测真机并安装（硬性）

转换验证默认包含真机安装。`npm run build:ascf` 与 `npm run dev:ascf` 成功后，Agent 必须继续在 Taro 工程根检查设备，不能仅以这两步编译成功结束转换验证。用户明确仅需源码转换/本地编译或禁止装机时除外。

```bash
hdc list targets
```

未发现非空真机 target 时，不得执行安装或热更新。应要求用户连接手机、开启开发者模式并授权 HDC 调试。若 `hdc` 不可用，先请用户确认 DevEco Studio 安装位置，再按该安装位置配置 toolchains 路径；不得臆测磁盘目录或扫描整盘。

发现可用真机后，核验第 6.1 节的真实 appId 与有效签名；多台设备且目标不明确时先确认目标，不得任意选择或向全部设备安装。目标明确且前置就绪后，Agent 自动从 Taro 工程根执行，不把命令交给用户自行执行，也不重复询问是否进入装机阶段：

```bash
npm run run:ascf 2>&1
```

**直接使用第 3.2 节已配置的 `run:ascf` 脚本：npm 工程从 Taro 工程根执行 `npm run run:ascf`；pnpm 工程从同一位置执行 `pnpm run run:ascf`。不要再单独执行 `ascf build assembleHap` 或 `ascf build assembleAndInstallHap -r . --logging debug`，也不要调用默认执行 assembleHap 的 `ascf_build` 工具。用户可见待办和进度必须描述实际的 `npm run run:ascf`（或 pnpm 对应命令），不能将其改写为直接执行 assembleHap。** 脚本内部的 `cd ./ascf-project && ascf build assembleAndInstallHap -r . --logging debug` 仅用于解释执行原理，不能作为另一条重复操作。成功后，以 `<ASCF工程根>/entry/build/default/outputs/default` 中本次生成的 `.hap` 为准。构建失败时，根据原始错误修改 Taro 源码、Taro 配置或有依据的 ASCF 配置后再重试；禁止改走 `hvigor` 等平行构建路径掩盖 ASCF 构建失败。

#### 6.3 安装结果与收尾

`npm run run:ascf 2>&1`（pnpm 工程为 `pnpm run run:ascf 2>&1`）退出成功且输出确认安装成功后，立即返回：

> **真机验证**：已成功安装到真机，请在手机上运行并确认调试效果。

随后结束本次转换安装流程。不再自动启动应用、抓取业务日志、轮询、等待用户操作或验证业务效果；由用户自行在手机上运行和调试。必要时随收尾简要列出修改文件、实际命令与工作目录，但不得因此开启下一轮工作。安装成功不等于业务验证成功；仅生成 HAP、命令失败/超时或未确认安装时，不得报告真机安装完成，应说明实际结果与阻塞项。

此收尾规则适用于普通转换安装；用户另行明确要求“实际运行、抓日志、修复白屏”时，按第 7 节继续已授权的启动诊断与修复验证，不以安装成功提前结束该排障任务。

热更新不是本次安装后的自动步骤。仅用户明确另行要求热更新时，保持真实 appId、有效 `signingConfigs` 和真机连接，从 Taro 工程根执行：

```bash
npm run watch:ascf
```

### 7. 运行反馈与白屏问题回修（按需）

本节用于用户提供运行结果或明确要求实际运行、诊断白屏时的回修，不替代第 5.2 节预检。普通转换任务仍按第 6.3 节安装后收尾；已授权的运行诊断按以下方法完成。

#### 7.1 先确认运行的是当前工程

1. 从当前壳工程的 `AppScope/app.json5` 读取 `bundleName`，从 `entry/src/main/module.json5` 读取启动 Ability；通过 `hdc list targets` 确认目标设备。不要沿用其他工程的包名、设备号或旧 PID。
2. 核对当前 Taro 源码、`ascf/ascf_src`、`entry/src/main/resources/rawfile` 与本次 HAP 的生成关系，结合时间、源码特征或哈希确认使用的是本次产物。包名相同不代表代码相同。
3. 日志中出现当前工程不存在的组件、框架或业务文案时，先排查其他窗口向同一设备安装/热更新同一个元服务 ID 的干扰。暂停冲突操作后重新验证；证据不足时不要直接认定缓存损坏，也不要无依据清空应用数据。
4. 应用未安装或产物来源不明确时，按第 6 节从当前 Taro 根依次编译、检查并安装。每一步失败立即停止后续步骤，不能让旧 rawfile 或旧 HAP 被重新安装后冒充修复结果。

#### 7.2 在冷启动之前开始采集日志

先检查本机 `hdc shell hilog -h` 支持的参数。已有缓冲日志可用 `hilog -x` 读取，但启动后才读取可能因日志覆盖而漏掉最早的异常；没有匹配到错误不代表启动正常。

在一个终端或受控后台进程中先启动采集，再在另一个终端停止并启动**目标应用**。以下 PowerShell 示例的变量必须替换为第 7.1 节核实的值：

```powershell
$taskTarget = '<已确认的设备号>'
$taskBundle = '<当前工程的 bundleName>'
$taskAbility = '<当前工程的启动 Ability>'
# 终端一：先开始采集；若当前版本使用其他日志标签，应据实际日志调整
hdc -t $taskTarget shell hilog -T 'ascf-app,ascf-service,ascf-native' > ascf-coldstart.log
# 终端二：使用同样的变量值，采集启动后再执行
hdc -t $taskTarget shell aa force-stop $taskBundle
hdc -t $taskTarget shell aa start -a $taskAbility -b $taskBundle
```

- 单次采集通常限定在冷启动前后 30～60 秒；取得异常后立即结束采集进程。等待用户、任务结束或异常退出时也应停止，不能留下长期收集全机日志的后台任务。只保留当前应用的必要脱敏片段。
- 用启动时间、应用标识和本次 PID 关联日志；重启后重新获取 PID。初始采集不要绑定上一次启动的 PID，也不要先截取全机日志最后几十行再找根因。
- 重点保留 `ascf-app` 中的 `JSVM error stack`、`JSVM error message` 及完整调用栈。筛选错误时保留上下文；服务侧无错误时再检查视图侧日志和截图，避免仅凭白屏截图判断原因。
- `hdc shell` 涉及宿主与设备两层 shell。未经正确转义的 `|` 会被当成管道；可将日志保存后在宿主侧用 `Select-String` / `rg` 搜索，避免远端正则被误执行为命令。
- 若安装成功但启动提示锁屏（本次案例为 `10106102`），分别记录“已安装、未能启动”，请用户解锁后继续。锁屏不需要重新构建，也不能通过关闭开发者模式来解决调试流程。

#### 7.3 用首个异常确定修复位置

1. 区分入口模块求值、App 注册、生命周期、页面渲染和首次异步请求。若入口已抛错、App 尚未注册，优先修复入口导入链，不先改样式或路由；后续 `dispatchEvent`、页面数据为空等错误可能只是连锁反应。
2. 将调用栈中的文件、行号和 Webpack 模块 ID 对回本次生成代码，再定位 Taro 源码或已安装依赖的实际版本。不能把另一次构建的模块 ID 当成固定标识，也不能仅凭某段风险代码存在就断言它已执行。
3. 本次案例中，`yet-another-abortcontroller-polyfill@0.0.4` 在模块求值时执行 `Object.create(EventTarget.prototype)`，真机首个异常为 `ReferenceError: EventTarget is not defined`。此前的 `event-target-polyfill` 向 `root.EventTarget` 写属性，未使该执行上下文中的裸标识符可用。这是该工程与运行环境的证据，不代表所有 ASCF 版本。
4. 修复应覆盖依赖加载本身及后续调用方。本次在 ASCF 分支排除旧补丁，并在 Taro 的 `ascf.webpackChain` 中使用 Webpack `ProvidePlugin`，将 `AbortController` / `AbortSignal` 绑定到已有 `abortcontroller-polyfill@1.7.8` 的模块导出，覆盖 React Query 的传递依赖。它提供模块内绑定，不依赖向全局对象写属性；不要无依据给所有工程套用此方案。
5. 使用此方案时，先核对依赖及导出，模块位置用 `require.resolve('abortcontroller-polyfill/dist/cjs-ponyfill.js')` 解析，保留 `.js` 扩展名，避免 ESM 的完整路径解析失败。替代实现也须检查自身顶层全局访问，不能只验证旧依赖已删除。

#### 7.4 分开验证产物、行为与真机结果

- **产物**：按第 6 节重新执行 `build:ascf`，确认危险模块已不再被入口执行、替代实现确实绑定到调用方；`dev:ascf` 成功后核对 rawfile，再执行 `run:ascf`。不得手改生成目录。
- **本地行为**：可将实际依赖经相同注入方式打包，在缺少浏览器全局、且全局对象属性与裸标识符分离的隔离环境中测试。涉及取消信号时，检查状态、原因、监听/移除、错误传播，以及实际 QueryClient 的查询、重试、取消和取消后再查询。本地通过仅证明这些测试条件下的行为。
- **目标环境**：复测冷启动的应用注册、生命周期和可见首屏，再验证受影响功能。若仅错误消失但首屏仍为空，继续定位新的首个异常或渲染问题。需要取消底层网络请求时，还须验证请求确实终止，不能把信号变化当成网络已取消。
- **验收来源**：分别记录“编译通过”“安装成功”“启动通过”“相关功能通过”，并注明由 Agent 实测、用户反馈或本地测试得出。本次案例为 Agent 抓到原始真机异常、完成修复及本地查询/取消/重试测试，修复包安装后因锁屏未完成 Agent 启动验收，随后由用户确认运行成功；不能改写成 Agent 已完成全部真机功能测试。

只有已授权的运行诊断才在修复安装后继续上述复测；普通转换安装仍按第 6.3 节结束。未取得冷启动或功能证据的项标记“未验证”。

## 修改归属速查

| 关注点 | 权威修改位置 |
| --- | --- |
| 页面、组件、样式、应用逻辑 | Taro 源码 |
| 仅 ASCF 目标的输出选择 | Taro 配置 |
| 生成的页面与资源 | Taro 构建产物；不得手工维护 |
| app ID、签名、HarmonyOS 模块配置 | ASCF 壳工程及其受支持的配置 |
| HAP/HSP/rawfile/build 目录 | 构建产物；不得存放源码资源 |

出现兼容性问题时，先判断根因属于 Taro 源码、Taro 配置、ASCF 配置，还是构建工具链。应在权威层做最小修改，重新生成后再判断结果。
## 进度与待办管理

1. 按本次任务范围列出待办事项，覆盖工程检查、壳工程准备、配置、依赖、源码适配、Taro 编译、产物检查、ASCF 编译，以及按需执行的签名、设备检查和安装。
2. 开始、完成或遇到阻塞时更新清单，区分“待处理”“进行中”“已完成”和“受阻”；只有实际完成的事项才能标记为已完成。
3. 编译、签名或安装失败时，说明原始错误、已完成步骤和继续执行所缺的条件。恢复后从受阻步骤继续，不重复已经完成的转换。
4. 待办及进度说明使用实际的 npm / pnpm 命令，保持已确认的包管理器和工作目录。
5. 采用一套连续编号，每项描述一个具体动作。收尾分别报告编译、产包、安装及业务验证结果，未执行或未确认的事项明确标注。

## 执行要点

### Taro 源码与 ASCF 产物的单向关系（硬性）

`<ASCF工程根>/ascf/ascf_src` 是由 Taro 编译产生的 ASCF 源码产物，后续 ASCF 编译会继续将其封装为 HAP/HSP 等构建产物。它不是 Taro 工程的权威业务源码。

- 页面、组件、样式、业务逻辑、全局配置及需要长期保留的适配，应修改在 Taro 源码工程中。
- **不得直接在 ASCF 工程的 `ascf/ascf_src` 中修改业务代码作为最终修复。** 该目录会在下一次 `npm run build:ascf` 时被覆盖，直接修改会丢失且造成 Taro 源码与 ASCF 产物不一致。
- 仅当问题确实属于 ASCF 壳工程的元服务 ID、签名、HarmonyOS 模块或由官方文档明确要求的壳工程配置时，才可最小修改 ASCF 工程对应配置；修改前必须确认其不会被 Taro 构建覆盖。
- 不得编辑 `entry/src/main/resources/rawfile/`、`ascf/ascf_build/`、`entry/build/` 或其他构建输出目录来修复业务问题。

### Taro 源码变更后的强制闭环（硬性）

首次转换时，先按第 5 节集中完成主题适配及白屏风险预检、修复，再按第 6 节统一验证，不要求每改一个文件就编译一次。完成构建后，只要 Taro 源码工程中的页面、组件、样式、配置、资源或业务逻辑再次发生修改，就必须在本轮修改完成后按下列顺序重新验证：

1. 在 **Taro 工程根**执行 `npm run build:ascf`，将最新 Taro 源码重新编译为 ASCF 源码工程，更新到 `<ASCF工程根>/ascf/ascf_src`。
2. 检查本次生成产物是否包含预期页面、资源和配置；若生成失败，应修改 Taro 源码或 Taro 配置后再次执行 `npm run build:ascf`，不得转而手改 `ascf/ascf_src`。
3. 在 **Taro 工程根**执行 `npm run dev:ascf`，由脚本进入 ASCF 工程编译该 ASCF 源码工程。`dev:ascf` 只是编译/构建 ASCF 工程，不需要签名或关联真实 appId；执行前核验 ASCF 工程路径不含中文，且实际 Node 与构建依赖兼容。工具链和依赖未变时复用本轮核验结果，变化后重新核验。
4. 编译成功后，按第 6.2 节自动执行 `hdc list targets`；目标真机明确且真实 appId、签名就绪时，由 Agent 在 **Taro 工程根**执行 `npm run run:ascf 2>&1`，重新构建并安装到真机，不让用户自行执行。用户明确仅需源码转换/本地编译或禁止装机时除外；设备或签名未就绪时报告阻塞，不能宣称真机验证完成。
5. 命令退出成功且输出确认安装成功后，按第 6.3 节报告 **真机验证** 并结束本次转换安装流程；用户自行在手机上运行和调试，不继续执行应用操作或等待业务验收。pnpm 工程在上述步骤中始终使用对应的 `pnpm run ...` 命令。

`npm run dev:ascf` 或 `npm run run:ascf` 失败时，应保留原始输出，判断问题发生在 Taro 编译、ASCF 壳工程配置、签名或设备环节；只有在相应权威层做出修改后，才重新从上述闭环开始验证。不得以跳过 `npm run build:ascf` 的方式让旧 ASCF 产物掩盖最新 Taro 源码问题。

### 禁止回写与重复转换

Taro → ASCF 是每次源码构建时的编译过程，而不是一次性执行 `ascf convert` 的迁移。已经存在有效 ASCF 壳工程时，后续业务迭代只需使用 `npm run build:ascf` 更新生成产物；禁止为了“重新转换”而对 Taro 源码执行 `ascf convert -i`，也不得无依据删除或重建现有 ASCF 壳工程。
