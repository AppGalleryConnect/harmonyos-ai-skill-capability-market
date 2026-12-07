# python-hypium

为上层测试工作流提供封装好的 Python Hypium 公共接口，统一设备操作、状态验证和截图与布局树采集。Skill 指导 AI 正确使用这些接口；本仓库不是官方 Hypium 框架，也不是端到端测试流水线。

## 目录

- [使用场景](#使用场景)
- [快速使用](#快速使用)
- [技术架构](#技术架构)
- [公共接口：操作与状态验证](#公共接口操作与状态验证)
- [输出与职责边界](#输出与职责边界)
- [完整流程示例](#完整流程示例)
- [开发与验证](#开发与验证)

## 使用场景

| 上层需求 | 提供的公共能力 |
|---|---|
| 导航到页面并操作控件 | 点击、输入、范围内定位与页面条件检查 |
| 从已知起点执行操作 | 应用重启与起始锚点确认 |
| 在不同设备状态下采证 | 受限滚动、折叠切换、旋转与状态读回 |
| 将页面证据交给判定模块 | 成对输出截图与布局树 |

## 快速使用

### 1. 安装 Skill

```bash
git clone https://gitcode.com/harmonytest/python-hypium.git
```

将完整仓库安装到 Agent 可发现的 `python-hypium` 目录。任务使用哪个版本，就加载该任务内的 Skill，避免误用全局同名版本。

设备执行需要目标项目已安装的 Python Hypium、可用的 HDC 和设备连接；具体 API、Runner 与依赖版本以目标项目为准。

### 2. 提供输入

提供目标项目、测试场景与预期结果。可补充源码、现有用例、截图、布局树和控件 ID。调用公共运行库时，由工作流提供已连接的 driver、设备 SN、应用标识、输出目录和起始锚点。

### 3. 选择入口

- **编写用例**：按 [SKILL.md](SKILL.md) 执行，先确认项目现有测试约定。
- **复用公共操作**：先读 [运行时 API](references/runtime-api.md)，通过 `scripts/hypium_runtime.py` 使用公共接口。
- **独立脚本**：没有工作流模板时，使用 [用例模板](assets/case_template.py)，填写前置条件检查、页面导航和场景操作三个函数。已有工作流生成器或 driver 时直接复用。

## 技术架构

![Python Hypium Skill：调用上下文、公共接口、操作结果与证据](docs/architecture.svg)

上层决定测试目标、操作顺序和预期结果，通过公共接口控制设备并获取证据。Skill 提供接口使用指导，公共运行库负责执行与状态验证。

## 公共接口：操作与状态验证

**核心思想：复用公共操作接口，以操作后的实际状态作为成功依据。**

- **状态闭环**：点击后验证目标页面；重启后验证起始锚点；折叠与旋转后读回设备状态。命令发出不代表目标已达成。
- **有界执行**：等待、重试和滚动均设边界；失败保留原因，不以无限尝试或削弱断言换取通过。
- **成对采证**：同一采集点输出截图和布局树，验证文件有效；两者顺序采集，不承诺原子快照。

| 能力 | 公共接口 | 关键约束 |
|---|---|---|
| 控件操作 | `click`、`find_component`、`input_text`、`press_back` | 使用原生 Hypium 选择器；操作后由调用方断言结果 |
| 页面与条件检查 | `require_visible`、`require_condition`、`click_in_scope` | 唯一性和可见范围检查不等于遮挡或可点击性证明 |
| 重启与锚点确认 | `restart_to_anchor` | 保留应用数据，不用 Back 恢复，不代替卸载重装或登录 |
| 受限滚动 | `swipe_verified`、`scroll_to_edge` | 有界验证与停止规则，不保证精确位移或绝对到达边界 |
| 设备状态、折叠与旋转 | `device_state`、`fold_state`、`set_fold_state`、`try_rotate` | 切换需要设备支持及必要标定；以实测状态确认 |
| 截图与布局树 | `capture_pair` | 拒绝覆盖已有证据；失败清理部分产物 |

参数、返回值和失败行为以 [运行时 API](references/runtime-api.md) 为准。设备形态标定可由调用方通过 `device_registry_path` 提供，库不内置一多测试的设备分配策略。

## 输出与职责边界

输出包括操作返回值或异常、截图与布局树；成功恢复锚点时还生成 `start-anchor.json` 和诊断证据。

| python-hypium 负责 | 调用方负责 |
|---|---|
| 公共设备操作、状态验证、证据采集与接口使用指导 | 用例设计与设备分配、driver 生命周期、构建安装、登录及首次启动准备、套件编排、UX 判定与汇总报告 |

截图与布局树可以交给独立 `ux-judge` 使用；本 Skill 不调用模型、不定义 UX 判定规则，也不生成业务 `case.json`。

## 完整流程示例

场景：从已确认的首页进入搜索页，输入关键词，验证结果后采证。应用已安装，账号与测试数据由调用方准备。

| 步骤 | 处理 | 验证或输出 |
|---|---|---|
| 确认契约 | 检查现有测试和 Hypium 版本 | 使用项目支持的选择器、Runner 与断言 |
| 恢复起点 | 重启应用并核验 `home_anchor` | 锚点未确认则停止该用例 |
| 导航与操作 | 点击搜索入口，输入关键词 | 确认进入搜索页且结果符合预期 |
| 采集证据 | 调用 `capture_pair` | `01-result.jpeg` + `01-result.json` |
| 交回工作流 | 返回证据路径或失败信息 | 调用方继续 UX 判定或报告流程 |

以下仅展示公共 API 的调用方式。`driver` 已由调用方连接，`case_dir` 为本次独立输出目录；示例定位值需替换为目标应用的真实 key / 文本。

```python
from pathlib import Path
from hypium import BY
from hypium_runtime import HypiumOperations, capture_pair

# 调用方先将任务内 python-hypium/scripts 加入 sys.path。
ops = HypiumOperations(
    driver, case_dir,
    device_sn=device_sn,
    app_package=bundle_name,
    app_ability=ability_name,
)
if not ops.restart_to_anchor(anchor_key="home_anchor"):
    raise RuntimeError("起始锚点未确认")

ops.click_in_scope({"key": "toolbar"}, {"key": "search_entry"})
ops.require_visible({"key": "search_input"})
ops.input_text(BY.key("search_input"), "example")
ops.require_visible({"text": "Expected result"})

capture_pair(
    driver,
    Path(case_dir) / "01-result.jpeg",
    Path(case_dir) / "01-result.json",
)
```

布局树校验接口接收 `{"key": ...}` / `{"text": ...}`；直接设备操作接收 `BY.key(...)` 等 Hypium 选择器，两种参数不可混用。

## 开发与验证

```bash
python -m unittest discover -s tests -v
```

| 文件 | 用途 |
|---|---|
| [SKILL.md](SKILL.md) | Agent 的执行指引与质量要求 |
| [hypium_runtime.py](scripts/hypium_runtime.py) | 公共 API 入口，`API_VERSION = 2` |
| [hypium_advanced.py](scripts/hypium_advanced.py) | 滚动、重启、折叠和旋转的共享实现 |
| [运行时 API](references/runtime-api.md) | 使用公共库前优先阅读的接口契约 |
| [用例模板](assets/case_template.py) | 无工作流模板时的独立用例骨架 |
| [evals.json](evals/evals.json) | Skill 用例编写能力的评测场景 |

公共接口契约与模板测试位于 `tests/`。原生 API 必须与项目安装版本匹配；需要实现中未说明的能力或定位库错误时，再阅读实现源码。

### 长任务屏幕准备

屏幕准备遵循设备当前电源设置：`wake_and_unlock()` 熄屏自动唤醒，无密码的滑动锁自动注入上滑手势解锁并逐次复核（凭据锁如实报错由人工处理）；`ensure_screen_awake()` 仅唤醒不解锁。`set_screen_always_on()` 已弃用，工作流不再修改设备电源设置。也提供无需创建 driver 的 `scripts/screen_control.py` 命令。使用边界见[运行时 API](references/runtime-api.md#屏幕唤醒与解锁)。
