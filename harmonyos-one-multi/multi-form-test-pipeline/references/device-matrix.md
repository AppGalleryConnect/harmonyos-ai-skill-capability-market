# 设备矩阵

目标设备的 **vp 尺寸与断点**基准。判断断点覆盖、构造设备矩阵、给用例绑 requires 时用它。

> **数据性质**：来自华为官方硬件规格与系列设计基线。
> **运行态实测值优先于本表** —— 分屏、自由窗口、多任务下的实际窗口尺寸与全屏基线不同；执行 agent 运行时以 harness 每轮注入的 `<device_state>.displayBounds` 为准（agent 无 `getWindowProperties` 工具，靠被动注入信号判定）。

> **不要凭硬件分辨率推 vp**：两者不是简单换算关系，受 densityDPI 与系统策略影响。

> **查不到不等于不支持**：某项规格在官方页上没写，就记「未公开」；某行合并了多个未逐一
> 核验的 SKU，就记「需精确 SKU 核验」。**规格页缺失是信息缺口，不是否定结论** ——
> 拿"表里没有"当"设备不支持"用，是这张表最容易被误用的方式。同理，
> 某个型号不在表里只说明表没收，不说明它不存在。

## 设备表述对齐

> **机器可读对应物**：本表的设备类型判定口径——trifold 关键词（「mate xt」，先于折叠词——超串）、折叠家族关键词（下表）、模拟器 SN 映射
> （「模拟器条目」表）、竖屏 vp 宽度阈值（stage2 口径）——同步维护于
> `references/device-registry.json`，阶段3 设备闸门 `assets/hypium/device_gate.py`
> 运行时加载。**新增设备/家族只改 JSON 一处**；两边互指防漂移，改本表须同步改 JSON
> （跑 `device_gate.py --selftest` 验证家族断言仍全过）。

确认任务范围时，用下表把开发者表述转换为统一设备类型、代表机型和目标形态。

| 开发者表述 | 统一设备类型 | 代表机型 | 默认覆盖形态 |
|---|---|---|---|
| “阔折叠”“胖折叠” | 阔折叠屏（**fold_family: wide**） | Pura X / Pura X Max | 外屏、内屏展开 |
| “双折叠” | 单铰链、两个展开区域（**fold_family: standard**） | Mate X5 / X6 / X7 | 外屏、内屏展开 |
| “三折叠” | 双铰链、三个展开区域（**trifold 独立 form 词**，v2.2.45 起生成侧镜像覆盖 targetForms 未声明的 fold 测试点） | Mate XT / XTs / XT2 | F 单屏、M 双屏、G 三屏（XT2 另有 N/V/M左 显示窗形态）；v2.2.42 UX-HEALTH 五面：外屏 / 内屏双屏横屏 / 内屏双屏竖屏 / 全屏横屏 / 全屏竖屏 |
| “小折叠” | 竖向折叠屏（**fold_family: small**，v2.2.45 暂不参与家族扇出——闸门 WARN + skip 留痕） | nova Flip / Flip S、Pocket 2 | 外屏、内屏展开 |
| “折叠屏” | 泛折叠屏 | Mate X5/X6/X7、Pura X、nova Flip/Pocket、Mate XT 系列 | 先确认是否覆盖普通大折叠、阔折叠、小折叠和三折叠 |

> **折叠家族层（v2.2.45）**：class=foldable 的设备再细分家族——`wide`（阔折，词表 `pura x`）/ `standard`（普折，`mate x`）/ `small`（小折，`flip`/`pocket` 等，暂不参与）→ 词表与 `sn_families` 注册同步维护于 `references/device-registry.json` fold_families。执行侧家族扇出：wide 与 standard 都在场时同一条 fold 用例各执行一次（`cases/{id}@wide|@std` 实例目录）；家族内多台在线只绑探测序第一台。trifold 不走家族扇出（form=trifold 独立用例）。

## 设备尺寸与断点

本表是 UI Skill 中设备 vp 尺寸和断点的唯一来源。相同设计基线的机型合并记录；
其他文档只引用本表，不再复制设备尺寸。

| 型号 / 状态 | 屏幕 | 设计基线 vp (w×h) | 横向断点 | 纵向断点 |
|---|---|---|---|---|
| 常规直板机：畅享 70X/90、Mate 60/70/80、nova 12–16、Pura 70/80/90 系列 | 6.6–7.0 英寸级 | 374 × 827 | `sm` | `lg` |
| Pura X View | 6.4 英寸 | 440 × 744 | `sm` | `lg` |
| Mate X5 / 外屏竖屏 | 6.4 英寸 | 360 × 835 | `sm` | `lg` |
| Mate X5 / 内屏展开 | 7.85 英寸 | 712 × 798 | `md` | `md` |
| Mate X6/X7 / 外屏竖屏 | 6.45–6.49 英寸 | 345 × 801 | `sm` | `lg` |
| Mate X6/X7 / 内屏展开 | 7.93–8 英寸 | 711 × 798 | `md` | `md` |
| Mate XT/XTs / F 单屏 | 6.4 英寸 | 350 × 776 | `sm` | `lg` |
| Mate XT/XTs / M 双屏 | 7.9 英寸 | 712 × 776 | `md` | `md` |
| Mate XT/XTs/XT2 / G 三屏 | 10.2 英寸 | 1107 × 776 | `lg` | `sm` |
| Mate XT2 / N 或 V 单屏（v2.2.40 退管理面——直发 hidumper 显示窗） | ≈6.4 英寸 | 1136×2232 / 1056×2232（显示层窗口） | `sm` | `lg` |
| nova Flip/Flip S、Pocket 2 / 内屏展开 | 6.94 英寸 | 364 × 860 | `sm` | `lg` |
| Pura X / 内屏展开 | 6.3 英寸 | 440 × 707 | `sm` | `lg` |
| Pura X / 外屏 | 3.5 英寸 | 326 × 326 | `sm` | `md` |
| Pura X Max / 内屏展开 | 7.7 英寸 | 939 × 664 | `lg` | `sm` |
| Pura X Max / 外屏 | 5.4 英寸 | 459 × 672 | `sm` | `lg` |
| 常规平板横屏：MatePad Air、Mini、Pro、11.5 S | 8.8–13.2 英寸级 | 1137 × 711 | `lg` | `sm` |
| MateBook Fold / 展开全屏 | 18 英寸 | 1831 × 1307 | `xl` | `sm` |
| MatePad Edge、MateBook Pro、MateBook 14 鸿蒙版 | 14.2 英寸 | 1642 × 1094 | `xl` | `sm` |

> **旋转态断点推导**（v2.2.42）：上表各行记**原生姿态**窗口；旋转后断点按旋转后窗口的宽/高宽比重算——三折五面用例：M 横 776×712vp=`md`|`md`、M 竖 712×776vp=`md`|`md`、G 横 1107×776vp=`lg`|`sm`、G 竖 776×1107vp=`md`|`lg`；阔折同口径：Pura X Max 内屏竖 664×939vp=`md`|`lg`。执行期以 `<device_state>.displayBounds` 实测为准。

## 模拟器条目（eval-v2 实测回填，2026-09-20）

本机评测环境三台模拟器（`const.product.model` 返回 `emulator`，requires.models 子串匹配用 `"emulator"`）。**模拟器行为与真机差异显著**，生成脚本/绑 requires 时按下表实测值，不要套真机型号行：

| SN | 物理分辨率 | 实测形态 | 可旋转 | 实测行为要点 |
|---|---|---|---|---|
| 127.0.0.1:5555 | 2880×1920 / 1920×2880 | 平板（横竖双向） | ✓ | 竖屏可达枚举实测为 ROTATION_90（非 0）；get/set 枚举基准错位（见 hypium_lib try_rotate 注释） |
| 127.0.0.1:5557 | 1828×2584（+外屏 1264×1848） | 折叠屏（展开态） | ✗（钳制） | 能横不能回竖（不对称）；折叠态切换不可达，FOLD-CLOSE 用例外屏由系统决定 |
| 127.0.0.1:5559 | 2232×3184（**宿主横置**，实际渲染 3184×2232） | 直板机（仅横屏） | ✗ | 天生横屏：reboot 不复竖屏、API 被传感器覆盖——「phone=竖屏」假设在此失效；3184px 横屏实测症状暴露最强（超宽） |

> 模拟器 vp 断点：densityDpi 各机不同（hdc hidumper 实测为准），**不要套用 `/2.5` 之类系数硬推**（probe_forms.read_density 已按实测 density 换算并标注推断性质）。

> 旋转写通道（v2.2.35，2026-09-28 实测）：真机折叠屏展开态走 4607 `-motion` 姿态注入（Mate X5 SN 22N0223A17012182 端到端横竖往返实证，ROTATION_MOTION_OK + delta 标定落缓存；自动旋转须开——执行链已内含 enable；Pura X Max 实测 delta=3、XT @M delta=0——delta 按设备标定）；**模拟器 -motion 为 no-op** → 模拟器旋转仅余 ④ 人工辅助兜底路径。上表 5555/5557 行的「枚举错位/不对称」为旧 uitest RPC 通道实证留档，新通道下不再适用。命令模板与受理规律详见 references/device-registry.json fold_control 节。

> 软件开合确认通道（v2.2.36 DMS-first，2026-09-28 三机实测）：开合态主源 DMS `PhysicalFoldStatus` 词表（folded/half/expanded/full；SUSPEND/灭屏期间仍可读），RS `foldScreenIds_`+双屏 powerStatus 回退（词表外值/字段缺失兜底；三机 DMS 词表 2026-09-28 全实测命中——X5 e238 收口，含 half 严格确认）。三折 Mate XT（SN 2SR0224906000877）：`-p`/`-z`/`-y` 全通但 `-y` 到三屏 G 档（状态层）仅 1/5 不可靠——**状态层 G 需人工物理展开**，且 `-y` 在 G 上重发会弹回 M（执行链幂等预检防）；**显示层 G v2.2.37 起软件可达——fold='full'（`-g` 全面板 modeset，full_form per_device 配置门控；易失：灭屏/开合命令弹回 M crop；e2e 全绿含 motion@G 旋转）**；RS 对三折恒单屏零区分度（旧版三 bug 根因）。Pura X Max（SN 6HQ0226213000123）：开合全通；内屏 SUSPEND（常亮 ~2min 过期）屏蔽 -motion 受理，唤醒后恢复。Mate XT2（三折二代 LAP-AL10，SN 86K0226808000032）2026-09-28 实测接入（v2.2.38 两词族/extra_forms → **v2.2.40 三形态模型，registry v1.7**）：测试面与 XT 词表统一——**folded（外屏 -m 1140×2442）/ expanded（内屏双屏 M右 -f 2048×2232）/ full（G -g）**，extra_forms 语义影子绑显示层稳定通道（绕开物理全开设备上 ~10s 瞬态的 -p/-y——旧词写 phys 被传感器再同步打回）；half 按别名落 M右 确认 expanded；query 窗口优先报语义名、覆盖全部 phys 类（半折悬停物理态读 expanded）；N/V/M左/outer/m_right 面板动物园退出管理面（直发 hidumper 底层知识，词表三家族随探针文档 §4A 散佚——管理面不受影响，词表外值照走 RS 回退）；full 语义收紧为显示层全面板（SECOND_EXPAND+非全面板窗口报 expanded）；旋转 expanded/full 有效、folded（外屏）诚实 False；显示窗分钟级稳态无保证（再同步三归宿=稳定/重标一致对/回 G，e243/e243b/e244 实证，回弹非灭屏触发）。词表与切换图详见 references/device-registry.json fold_control note（v2.2.44 起为穿刺主档）。

## 断点阈值

| 横向断点 | 窗口宽度 (vp) | 典型形态 |
|---|---|---|
| `xs` | [0, 320) | 超小窗口 |
| `sm` | [320, 600) | 直板机竖屏、折叠外屏 |
| `md` | [600, 840) | 折叠内屏展开、小平板竖屏 |
| `lg` | [840, 1440) | 平板横屏、三折展开 |
| `xl` | [1440, +∞) | PC / 大屏 |

| 纵向断点 | 高宽比 |
|---|---|
| `sm` | < 0.8 |
| `md` | [0.8, 1.2) |
| `lg` | ≥ 1.2 |

> **阈值不可硬编码。** 官方文档明确："个别设备可根据需求通过产品化配置调整断点阈值"。
> 测试判定断点时，读 harness 注入的 `<device_state>.displayBounds` 宽度数值对照本表阈值推断（agent 无 `getWindowWidthBreakpoint` 工具，靠被动注入信号判定）。

## 折叠形态与窗口尺寸的关系

**同一设备的不同折叠态可能有相同的窗口尺寸。** 实测 HarmonyOS 6.0.2(22)
foldable 模拟器：

| 形态 | 窗口尺寸 |
|---|---|
| 折叠 | 1080×2504 |
| 展开 | 2224×2496 |
| **悬停** | **2224×2496（与展开相同）** |

因此**不能用窗口尺寸判断折叠态**——折叠/展开/悬停的区分必须读 harness 注入的 `<device_state>.foldStatus`（`display.getFoldStatus()` 的外部可观测等价物，agent 无该 API 工具，靠被动注入）。
