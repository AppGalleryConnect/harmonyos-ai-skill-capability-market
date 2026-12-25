# Atomic ASCF Convert — 示例

以下路径仅为示例；执行时请替换为你的本机目录。

**Windows（CMD）下 `ascf` 命令行路径**  
`ascf generate`、`ascf convert` 等需要在参数中写**本机绝对路径**时，在 **CMD** 里请用 **英文双引号**包住整条路径，并使用 **反斜杠**（与资源管理器地址栏一致），例如 **`"E:\agcDemo\payment_demo\weixindemo-ascf"`**。未加引号时，`\` 可能被当作转义字符，导致 **「路径解析」类错误**；从 JSON、Agent 会话等拼接命令时，字符串里的 `\` 在 JSON 中需写成 `\\`，但你在 CMD 窗口**手工粘贴的一行命令**里仍应是 **`"D:\git\...\tongheng-ascf"`** 这种形式（见下文标记为 **cmd** 的代码块）。  
仅用正斜杠且**不加引号**（如 `E:/agcDemo/...`）在部分环境或封装调用下也可能与 `\` 混用产生歧义；**稳妥做法**仍是：**CMD 下路径一律 `"..."` 引号 + 反斜杠**。PowerShell 同样建议对路径加引号。  
在 **Git Bash** 等类 Unix shell 中，仍可使用正斜杠路径（见下文标记为 **bash** 的代码块）。

**占位符约定**

| 占位符 | 含义 |
|--------|------|
| `{miniprogram}` | 小程序根目录（微信/支付宝等，含 `app.json`） |
| `{ascf-root}` | ASCF 工程根目录：由 **`ascf generate ... {ascf-root}`** 生成壳工程后，**`ascf convert -o`** 指向的同一目录 |

**支持的平台**：本技能及 `ascf convert` 支持 **微信小程序**、**支付宝小程序** 等主流小程序平台（以 `@atomicservice/ascf-toolkit` 实际版本支持为准）。

**与 [SKILL.md](SKILL.md) 的关系**：`SKILL.md` 给出**必须遵守的阶段规则**；本文按**场景**给出命令、清单与风险，执行时二者对照使用。

---

## 场景 1：安装 CLI 并准备小程序依赖

**用户意图**  
全局安装 `ascf`，并在小程序侧装好 `npm` 依赖，避免转换或后续步骤缺包。

**期望输出**  
终端可执行 `ascf --version`；小程序根目录下 `node_modules` 完整。

**操作步骤**

```bash
npm install @atomicservice/ascf-toolkit -g
ascf --version
```

在小程序根目录：

```bash
cd E:/agcDemo/ibaleine-weapp-master
npm install
```

**执行清单**

- [ ] `ascf` 在**当前终端** PATH 中可用（与安装 Node 的终端一致）
- [ ] 小程序根已执行 `npm install`

**风险与阻塞**

- 命令未找到：检查 npm 全局 `prefix` 与 PATH（Windows 尤其常见）。
- 公司代理或私有 registry：需先配置 `npm` 再装依赖。

**结论**  
完成后再进入场景 2；否则 `convert` 易出现依赖相关告警或失败。

---

## 场景 2：`ascf generate` 创建壳工程并执行 convert

**用户意图**  
用 **`ascf generate`** 在目标路径生成标准 ASCF 壳工程，再 **`ascf convert`** 将小程序迁入；**`ascf/`** 以转换结果为准（必要时整目录替换 generate 留下的 `ascf/`）。

**Agent 注意**：凡涉及 **`ascf convert`**，**必须先**在 `{ascf-root}` 执行 **`ascf generate`**（或用户已提供等价可用壳工程）。不得在未经 `generate` 的空白目录上直接 `convert`。`generate` 后确认 `{ascf-root}/AppScope/app.json5` 与 `{ascf-root}/hvigorfile.ts` 存在；`convert` 后确认 `ascf/ascf_src` 与报告目录符合预期。

**期望输出**  
`{ascf-root}` 下 `ascf/` 为小程序转换产物（含 `ascf_src`、`__ascfConvertReport` 等）。

<a id="example-weixindemo-to-weixindemo-ascf"></a>
### 示例：`weixindemo` → `weixindemo-ascf`（端到端）

**用户输入（示例）**  
要把 `E:\agcDemo\payment_demo\weixindemo` 这个**微信小程序**转换成 **ASCF 元服务小程序**，并生成一个新的 ASCF 工程目录用于后续适配与编译。

**目标输出（示例）**  
生成并使用新的 ASCF 工程根：`E:\agcDemo\payment_demo\weixindemo-ascf`（后续接口适配、编译、真机等都以该目录为准）。

**操作步骤（与 `SKILL.md` 阶段一对齐）**

1. 找到小程序所在父目录，并创建新的 ASCF 工程根目录（推荐命名：`<小程序目录名>-ascf`）：
   - 小程序根：`E:\agcDemo\payment_demo\weixindemo`
   - 父目录：`E:\agcDemo\payment_demo`
   - 新建：`E:\agcDemo\payment_demo\weixindemo-ascf`（这就是后面的 `<ASCF 工程根>` / `-o`）

2. 在 `weixindemo-ascf` 上执行 **`ascf generate`** 生成壳工程（与 [SKILL.md](SKILL.md) 阶段一步骤 2 默认命令一致；**最后一项**为工程根；正式环境请替换 `--appId` / 文案 / `--deviceTypes`）。**Windows CMD** 请使用**带双引号的反斜杠路径**（避免路径解析错误）：

   ```cmd
   ascf generate --tid HelloASCF --appId 1111111111111111111 --appName x --appDesc x --appNameEn x --appDescEn x --deviceTypes phone "E:\agcDemo\payment_demo\weixindemo-ascf"
   ```

   若 `--appDesc` 等参数值含空格或中文，同样用引号包住该参数，例如：`--appDesc "同程旅游元服务"`。

3. 执行转换（`-i` 小程序根；`-o` 为同一路径）。**Windows CMD** 示例（`-i` / `-o` 均加引号）：

   ```cmd
   ascf convert -i "E:\agcDemo\payment_demo\weixindemo" -o "E:\agcDemo\payment_demo\weixindemo-ascf"
   ```


   ```bash
   ascf convert -i E:/agcDemo/payment_demo/weixindemo -o E:/agcDemo/payment_demo/weixindemo-ascf
   ```

4. 将转换好的 ASCF 工程加入到当前工作区，后续工作均针对 `weixindemo-ascf`：
   - **Cursor / VS Code**：「文件 → 将文件夹添加到工作区」→ 选择 `E:\agcDemo\payment_demo\weixindemo-ascf`
   - **DevEco Studio**：「打开」→ 选择 `E:\agcDemo\payment_demo\weixindemo-ascf`

**操作步骤**

1. 在目标 ASCF 根（示例 `{ascf-root}` = `E:\agcDemo\ibaleine-weapp-ascf`）执行 **`ascf generate`**（**最后一项**为 `{ascf-root}`；默认参数同 [SKILL.md](SKILL.md) 阶段一；正式环境请替换 `--appId` 与 `--deviceTypes` 等）：

   ```cmd
   ascf generate --tid HelloASCF --appId 1111111111111111111 --appName x --appDesc x --appNameEn x --appDescEn x --deviceTypes phone "E:\agcDemo\ibaleine-weapp-ascf"
   ```

2. 执行转换（`-i` 为小程序根；`-o` 为同一路径）。**Windows CMD**（若需以 **`convert` 的 `ascf/`** 覆盖 **`generate` 的 `ascf/`**，先备份再整目录替换）：

   ```cmd
   ascf convert -i "E:\agcDemo\ibaleine-weapp-master" -o "E:\agcDemo\ibaleine-weapp-ascf"
   ```

   若小程序根在子目录（如 `miniprogram/`），**Windows CMD**：

   ```cmd
   ascf convert -i "E:\agcDemo\ibaleine-weapp-master\miniprogram" -o "E:\agcDemo\ibaleine-weapp-ascf"
   ```

   **Git Bash** 等下仍可用正斜杠：

   ```bash
   ascf convert -i E:/agcDemo/ibaleine-weapp-master/miniprogram -o E:/agcDemo/ibaleine-weapp-ascf
   ```

3. **将 ASCF 工程添加到 IDE 工作区（可视化必备）**  
   转换完成后，必须将生成的 ASCF 工程根目录添加到 IDE 工作区，以便可视化查看工程结构和源码：
   - **Cursor / VS Code**：「文件 → 将文件夹添加到工作区」→ 选择 `E:\agcDemo\ibaleine-weapp-ascf`
   - **DevEco Studio**：「打开」→ 选择 `E:\agcDemo\ibaleine-weapp-ascf` 工程根目录

**执行清单**

- [ ] 已在 `{ascf-root}` 成功执行 **`ascf generate`**（或用户已提供等价壳工程）
- [ ] 目标路径与 CLI 对「目录须空 / 须不存在」等要求一致（以 `ascf generate --help` 为准），已避开误覆盖或已备份
- [ ] `ascf convert` 的 **`-i`**、**`-o`** 与 [SKILL.md](SKILL.md) 阶段一规则一致；**`ascf/`** 已与转换结果对齐（含必要时整目录替换）
- [ ] **ASCF 工程已添加到 IDE 工作区**（可视化查看工程结构、`ascf_src` 目录、转换报告等）

**风险与阻塞**

- **`-i`** 指到仓库根而非小程序根：转换异常或目录结构不对。
- 未先 **`ascf generate`**、`-o` 非合法壳工程：`convert` 可能失败或产物不符合约定。
- 重复 `convert`：注意是否覆盖已手改过的 `ascf_src`，改前备份。
- **未手动将 `-o` 加入工作区**：IDE 源码树可能仍指向小程序根，难以可视化 **`ascf/ascf_src`**；须用户按 [SKILL.md](SKILL.md) **阶段二第 5 步**自行「添加到工作区」或 DevEco 打开 **`-o`**。Agent 不依赖 IDE CLI 代加工作区。
- **Windows 路径未加引号**：`-i` / `-o` 或 `generate` 最后一项含 `\` 时易触发路径解析错误；请用本文 **CMD** 示例写法。

**结论**  
成功后（且用户已按 SKILL **阶段二第 5 步**将 **`-o`** 加入工作区或 DevEco 打开该根）进入场景 3 处理报告；或按需进入场景 4 / 5 做构建与真机。

---

## 场景 3：打开转换报告并做接口适配

**用户意图**  
在工作区已导入的前提下，根据 **`__ascfConvertReport`** 处理不兼容项，并在对照文档后修改 `ascf_src` 等。

**期望输出**  
阻塞项减少或清零；本地 **`devecocli build`**（场景 4）可通过或仅剩非阻塞告警（以团队标准为准）。

**前置条件**  
场景 2 已完成，**ASCF 工程已添加到 IDE 工作区**。

**操作步骤**

1. 在 IDE 工作区中确认工程结构已加载，然后打开转换报告（浏览器或 IDE 内置预览均可）：

   ```text
   E:\agcDemo\ibaleine-weapp-ascf\ascf\ascf_src\__ascfConvertReport\index.html
   ```

2. 按报告条目在 **`ascf/ascf_src/`** 与相关配置中定位文件；**先查官方 / 接口文档**再改 API、组件或语法。
3. 修改后执行 **`devecocli build`**（见场景 4）做验证；若再次执行 `ascf convert`，先评估覆盖范围并备份。

**执行清单**

- [ ] 已打开 `index.html` 并区分阻塞项与提示项
- [ ] 每项改动有可溯源的文档或报告依据
- [ ] 明确编辑的是 **ASCF 工程**下的 `ascf_src`，勿误改原小程序仓库（若同开多文件夹）

**风险与阻塞**

- 无报告盲目改接口：易与 ASCF / 元服务实际 API 不一致。
- 报告与 DevEco / `ascf` 版本不一致：以当前工具链文档为准。

**结论**  
报告驱动适配是迭代主循环；与 [SKILL.md](SKILL.md) 阶段二一致。

---

## 场景 4：仅编译（不安装到设备）

**用户意图**  
验证工程能否编过，**不**推送到手机。

**期望输出**  
运行 `devecocli build`（或官方文档中的等价命令）并记录编译结果。若构建因签名受阻，请开发者在 IDE 中完成配置后再继续。按阶段三的要求重新读取 `AppScope/app.json5` 中最新的 `app.bundleName`。

**操作步骤**

在 **ASCF 工程根**（`{ascf-root}`）下执行；该目录须为你在**场景 2** 中 **`ascf generate` 与 `ascf convert -o`** 的同一工程根。**不要**把下文路径当作固定值——仅演示「先 `cd` 再 `devecocli build`」；请换成**本机**新生成/选定的 ASCF 根路径。

```bash
cd /path/to/your/ascf-project-root
devecocli build
```

**Windows CMD**（跨盘符时用 `cd /d`；路径加引号）：

```cmd
cd /d "E:\path\to\your\ascf-project-root"
devecocli build
```

需要清理旧产物时，在同一 ASCF 工程根先执行 `devecocli build clean`，成功后再执行 `devecocli build`；不要把清理作为每次构建或排错的默认步骤。

（若你环境中的子命令或参数与上文不同，以 `devecocli help build` 与 [reference.md](reference.md) 为准。）

**执行清单**

- [ ] 当前 product 的 `app.signingConfigs` 已检查；缺失时已执行 `devecocli signature generate` 并验证配置。
- [ ] 已结合场景 3 处理完当前阶段阻塞项（如有）

**风险与阻塞**

- 与场景 5 混淆：本场景**不**解决 **`hdc` / `devecocli run --device {deviceId}` 装机**，但**仍需**编译前签名检测与提醒（见 SKILL.md）。
- 签名报错：保留原始错误，提示开发者在 IDE 中手动完成签名配置。

**结论**  
编译通过后，再考虑场景 5 做真机安装。

---

<a id="ascf-device-install"></a>

## 场景 5：真机安装（签名、DevEco CLI、定向 HDC）

**用户意图**  
将 **HAP** 构建并安装到**已连接**的设备。

**期望输出**  
仅安装请求核验安装成功；真机运行/调试请求还须实际启动并核验启动结果，不能以“可启动”代替已启动；与 [SKILL.md](SKILL.md) 阶段三第 9、10 步一致。

**操作步骤**

1. 真机安装前，请确认开发者已在 IDE 中完成元服务关联与签名配置，核对当前工程的包名与配置签名信息：
   - **`AppScope/app.json5`**：`bundleName` = `com.atomicservice.` + 元服务 ID（**纯数字组成**，替换模板占位符）——**须为本轮装机前重新读取的最新值**。 
   - **`build-profile.json5`**：`app.signingConfigs` **非空**，且与签名配置一致。

2. 确认设备连接并区分真机与模拟器：

   ```bash
   hdc list targets
   ```
   
   去掉空行和 `[Empty]`，将以 `127.0.0.1:` 开头的行归为模拟器，其余行归为真机：

  - 没有真机、但存在模拟器：联动 [`harmony-emulator-debugging`](../../../harmony-emulator-debugging/SKILL.md)，由该 Skill 完成模拟器选择、编包、定向推包、安装与启动，不在本场景继续执行真机 `devecocli run --device {deviceId}`。
  - 真机和模拟器都不存在：停止并说明没有已连接设备；用户要求启动模拟器时，转由 `harmony-emulator-debugging` 检测或拉起。
  - 1 台真机：保存该真机完整 target 为 `deviceId`，走下方构建安装运行流程。
  - **2 台及以上真机**：列出全部候选及完整 target，主动询问用户选择并等待明确答复，不代选；确认后保存完整 target 为本轮 deviceId，取消时停止。

3. **仅有 1 台真机时**，在 **ASCF 工程根**（`{ascf-root}`）构建、安装并启动；命令中的 `{deviceId}` 替换为上一步保存的完整 target；`cd` 目标同场景 4，须为你本机实际的 **`-o`** 目录，勿照搬示例：

   ```bash
   cd /path/to/your/ascf-project-root
   devecocli run --device {deviceId}
   ```

   **Windows CMD（仍仅适用于 1 台真机）**：

   ```cmd
   cd /d "E:\path\to\your\ascf-project-root"
   devecocli run --device {deviceId}
   ```

   `devecocli run --device {deviceId}` 完成后若需手动启动或验证运行（`hdc -t {deviceId} shell aa start -a {abilityName} -b {bundleName}`），**必须先重新读取一次最新的 `AppScope/app.json5 → app.bundleName`** 再执行——构建 / 签名链路可能已改写包名，**禁止**沿用本轮早先读取或上一轮构建的旧值去 `aa start`（见 SKILL.md 阶段三「`bundleName` 实时重读」）。
4. **有 2 台及以上真机时，禁止执行未指定 `--device` 的 `devecocli run`**。本流程使用定向 HDC 安装，在 ASCF 工程根只构建 signed HAP：

   ```bash
   devecocli build clean
   devecocli build
   ```

   从 `AppScope/app.json5 → app.bundleName` 及当前 product 的覆盖值**重新读取**最新生效的 `bundleName`（**勿沿用本轮会话早先读取的旧值**，见 SKILL.md 阶段三「`bundleName` 实时重读」）；从 `build-profile.json5 → modules` 按本次实际运行模块名称找到 `srcPath` 得到 `moduleRoot`，再从 `{moduleRoot}/src/main/module.json5` 中的 `mainElement`、`abilities` 及入口配置确认实际 `abilityName`，不假定首个模块或首个 Ability 就是启动入口。从本轮构建输出中定位实际存在的 **signed `.hap` 完整文件路径**作为 `hapPath`，不得只凭固定目录或文件名猜测。生成单次唯一的 `tmpDir = data/local/tmp/<uid>`，使用用户选择并已保存的 `deviceId` 定向安装；以下启动步骤适用于运行/调试请求：

   ```text
   hdc -t {deviceId} shell aa force-stop {bundleName}
   hdc -t {deviceId} shell mkdir -p {tmpDir}
   hdc -t {deviceId} file send "{hapPath}" "{tmpDir}"
   hdc -t {deviceId} shell bm install -p {tmpDir}
   hdc -t {deviceId} shell rm -rf {tmpDir}
   hdc -t {deviceId} shell aa start -a {abilityName} -b {bundleName}
   ```

   任一步失败即停止并返回原始输出。Windows 的本地 `hapPath` 优先使用完整反斜杠路径并整体加双引号，且必须保留 `.hap` 扩展名；设备侧 `tmpDir` 始终使用 `/`。macOS / Unix 的本地路径使用 `/` 并按 shell 规则加引号。

   若已通过 `hdc -t {deviceId} install -r "{hapPath}"` 完成安装，不要重复推包；运行/调试请求继续在**同一目标设备**执行 `hdc -t {deviceId} shell aa start -a {abilityName} -b {bundleName}`。本地 HDC 绝对路径可按本机工具发现结果使用，但必须保留 `-t`；启动前仍现场重读包名和启动 Ability。检查启动命令退出状态及设备返回内容；锁屏、Ability 不存在等失败分别报告为启动阻塞，不能仅以 HDC 客户端退出码或安装成功宣布已运行。

5. 若 `bm install` 报 **dependent module does not exist**（常见错误码 `9568305` / `95683052`），且主模块依赖 `com.huawei.hms.ascfruntime`，必须用所选设备查询共享库，不能用普通应用查询代替：

   ```text
   hdc -t {deviceId} shell bm dump-shared -n com.huawei.hms.ascfruntime
   ```

   `bm dump -n` / `bm dump -a` 查询普通应用，不能据此判定 ASCF Runtime HSP 是否安装。

**执行清单**

- [ ] `hdc list targets` 能看到目标设备
- [ ] 仅检测到模拟器时已联动 `harmony-emulator-debugging`，未误走真机 `devecocli run --device {deviceId}`
- [ ] 多真机时已主动询问用户选择并保存完整 `deviceId`，所有 HDC 命令均带 `-t {deviceId}`
- [ ] 签名、`bundleName`、`signingConfigs` 已按上文自检（**`bundleName` 为本次重读的最新值**，非早先缓存）
- [ ] 单真机 `devecocli run --device {deviceId}` 后手动 `aa start` 前，已再次重读最新 `bundleName`
- [ ] 单真机可用 **`devecocli run --device {deviceId}`**；多真机使用 **`devecocli build` + 定向 HDC**
- [ ] 用户要求真机运行/调试时，已有实际启动成功证据；HDC 安装后未遗漏同目标 `aa start`，启动受阻时分别报告安装、启动状态

**风险与阻塞**

- USB 调试、驱动、无线调试未就绪：`hdc` 无设备。
- 多真机时调用未指定 `--device` 的 `devecocli run`：目标不明确，应先选择设备，再指定目标或按本文流程使用定向 HDC。
- 签名或 Profile 与包名不一致：安装失败。
- 将 **`devecocli build`**（场景 4）与 **`devecocli run --device {deviceId}`** 混为一谈：二者**均须在编译前检测 / 就绪元服务签名**（见 SKILL.md）；**装机**另须核对 `bundleName` 与设备等。

**结论**  
装机闭环：场景 1→2→3→（4）→5；失败时保留终端完整输出与 DevEco Build 日志。更多排错见 [reference.md](reference.md)。

---

## 场景 6：将 ASCF / 小程序纳入 IDE 工作区

**用户意图**  
在 IDE 中同时查看小程序与 ASCF 工程，便于对照与调试。

**期望输出**  
索引与运行配置指向正确工程；Agent 改码时不混淆路径。

**操作步骤**

- **Cursor / VS Code**：「文件 → 将文件夹添加到工作区」→ 选择 `{ascf-root}`；如需对照，再添加小程序根目录。
- **DevEco Studio**：打开 `{ascf-root}` 下的工程（以 `.code-workspace` 或模块入口为准，取决于 `ascf generate` 生成的结构）。

**执行清单**

- [ ] 工作区中至少包含 ASCF **`{ascf-root}`**
- [ ] 多文件夹时，明确 **当前编辑文件属于小程序还是 `ascf_src`**

**风险与阻塞**

- 误在小程序目录改「以为已转换」的逻辑：应以 ASCF 侧为准继续迭代。

**结论**  
与场景 3、4 并行使用，提升迭代效率。

---

## 附录：总检查清单（可复制）

```text
- [ ] DevEco Studio 可用
- [ ] 小程序根目录已 npm install
- [ ] 已全局安装 @atomicservice/ascf-toolkit，ascf 可执行
- [ ] 已在 -o 执行 ascf generate（或已有等价壳工程）
- [ ] ascf convert -i / -o 路径正确
- [ ] 已打开 __ascfConvertReport/index.html 并处理阻塞项
- [ ] （若仅 devecocli build）**编译前：`signingConfigs` 已检测；**编译是否通过
- [ ] 真机安装前：签名就绪；bundleName / signingConfigs 已核对
- [ ] 单真机时 devecocli run --device {deviceId} 成功；多真机时已由用户选定 deviceId，并以 devecocli build + `hdc -t` 定向安装成功
```
