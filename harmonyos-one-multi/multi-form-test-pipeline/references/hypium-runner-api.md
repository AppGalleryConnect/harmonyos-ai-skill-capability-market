# 一多用例编写接口

先读任务内 `python-hypium/references/runtime-api.md` 获取公共操作契约。本文只补充一多适配接口，不要求阅读 `hypium_lib.py` 源码。

## 固定入口

执行 `assets/hypium/generate_case_script.py --case-dir <绝对目录> --meta <app-meta.json> --sn <已分配设备>`。生成脚本已经导入 `HypiumCaseRunner`、连接指定设备、加载执行计划、重启并验证本例起始锚点，最终记录执行状态并 `close()`。只填 `verify_preconditions()`、`navigate()`、`verify_target()`、`scenarios()`，不再创建 driver、重复重启或改写收尾。

| 接口 | 参数、返回和失败处理 |
| --- | --- |
| `runner.click_smart(ident=None, text=None, type=None, wait_after=2.0)` | 按 ID、文本、类型依次查找并点击，返回 bool；必须断言返回值，再验证目标。类型兜底须确保目标唯一，不能用来随意选第一个控件。 |
| `runner.find_smart(ident=None, text=None, type=None)` | 返回组件或 None；只定位，不证明页面或业务状态正确。 |
| `runner.require_visible(locator, scope=None)` | 公共接口：唯一且可见才返回节点，否则抛错。字典定位与 BY 选择器不可混用。 |
| `runner.click_in_scope(scope, locator)` | 公共接口：容器与目标均须唯一；同名目标全局歧义时拒绝点击，需补唯一 ID。 |
| `runner.require_condition(name, check, scope=None)` | 公共接口：按源码编写树谓词，必须返回 True；失败停止。 |
| `runner.require_form(rotation=None, fold=None)` | 一多策略下确认设备形态；不可达抛 `FormUnreachable`，交生成模板归档，不能吞掉后继续截图。 |
| `runner.capture(name, purpose="", form="", scope=None, *, capture_id)` | 返回捕获记录，写截图、布局树与 captures.json。capture_id 必须已在本例 capturePoints 声明且未使用；name 是文件短名，不承担证据角色。scope 可用于验证目标弹层身份。错误直接传播。 |

`ident` 对应应用实际 ID；公共 `BY.key` 用于该版本支持的 key 定位。二者使用实际树和源码确认，不能盲目互换。已知稳定定位时不需要给每个调用都填三层降级参数。起点类型、登录状态、采集计划、调试重跑由一多协议决定；公共库不负责这些策略。

## 三个待填函数的示例

以下是假设工程中已确认存在这些 ID 的写法，不能照抄 ID 到未知应用：

```python
def verify_preconditions():
    runner.require_visible({"key": "home_anchor"})
    # 本例若要求登录/业务数据，还须验证对应真实状态；首页存在不代表已登录。

def navigate():
    assert runner.click_smart(ident="settings_entry"), "设置入口缺失"
    runner.require_visible({"key": "settings_page"})

def scenarios():
    runner.require_visible({"key": "settings_page"})
    # 这是页面静态 UX 用例；交互用例需先实现真实动作并验证效果。
    runner.capture("01_settings", "目标页首屏", capture_id="settings_top")
```

填写后运行生成器 `--check`，再运行 `scenario_coverage_lint` 和指定设备上的实际调试。静态检查通过不等于用例执行通过。每例执行成功后立即按所选 `ux-judge` 的公开契约判定，再执行下一例。

需要滚动、输入或形态切换时按公共 API 文档选方法；不得从方法名猜签名。仅在文档缺失、版本契约不符或库内部异常时读相应源码诊断，不为每例重复通读运行库。

## 目标页校验与定位失败

固定执行顺序为 `navigate()` → `verify_target()` → `scenarios()`。`verify_target()` 必须直接调用 `runner.require_visible({"key": "实际目标ID"})`（或唯一可见文本，弹层可指定 scope），也可使用 `assert runner.verify_page("真实目标页", ["独有关键词"])`。校验必须是函数主体的必经语句，禁止忽略布尔返回值、只写注释、放在未调用 helper 或可选分支中。目标就是起始页时同样校验。失败立即停止当前用例，不能在错误页继续采集。

`find_smart` / `click_smart` 指定 `ident` 后，可回退到明确传入的 `text`，但不会继续仅按 `type` 命中其他控件。未指定 ID 时保留类型定位；调用者仍需保证唯一性，并检查点击返回值。
