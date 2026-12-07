"""从case生成Hypium骨架；AI填写后用--check检查，不会覆盖已有脚本。"""
import argparse
import ast
import json
import re
from pathlib import Path
from execution_plan import build_plan
from navigation_policy import navigation_errors


def check_script(source):
    tree = ast.parse(source)
    if re.search(r"\{\{[A-Z_]+\}\}", source):
        raise ValueError("仍有模板占位符")
    pending = [n.name for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and
               any(isinstance(x, ast.Raise) and isinstance(x.exc, ast.Call) and
                   isinstance(x.exc.func, ast.Name) and x.exc.func.id == "NotImplementedError"
                   for x in ast.walk(n))]
    if pending:
        raise ValueError("AI尚未填写：" + ", ".join(pending))
    functions = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    for name in ("verify_preconditions", "navigate", "scenarios"):
        if name not in functions:
            raise ValueError("缺少必要函数：" + name)
    for name in ("verify_preconditions", "scenarios"):
        body = functions[name].body
        substantive = [n for n in body if not isinstance(n, ast.Pass) and not
                       (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant))]
        if not substantive:
            raise ValueError(name + "不能空实现")
    if not any(isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "capture" for n in ast.walk(functions["scenarios"])):
        raise ValueError("scenarios必须包含证据capture调用")
    for call in ast.walk(tree):
        if isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute) and call.func.attr == "capture":
            if not any(k.arg == "capture_id" for k in call.keywords):
                raise ValueError("capture必须显式传入capture_id；不从文件名推断")
    errors = navigation_errors(source)
    if errors:
        raise ValueError("；".join(errors))
    return tree


def notes(lines):
    return "\n".join("    # " + line for text in lines for line in str(text).splitlines())


def render(case, meta, device_sn, lib_dir):
    build_plan([case])
    if case.get("detectionItems") and (case.get("evidence_schema") != "ux-judge.evidence/v1" or not case.get("capturePoints") or any(not isinstance(d, dict) or not d.get("evidence") for d in case["detectionItems"])):
        raise ValueError("先按任务 ux-judge 的公开契约规划 capturePoints 与 evidence 引用，再生成脚本")
    for field in ("package", "ability"):
        if not isinstance(meta.get(field), str) or not meta[field]:
            raise ValueError("app-meta缺少" + field)
    if not device_sn:
        raise ValueError("必须明确设备序列号")
    template = (Path(lib_dir) / "script_template.py").read_text(encoding="utf-8")
    # 去掉面向生成器的大段说明，实例只保留当前用例需要的提示。
    tree = ast.parse(template)
    tree.body = tree.body[1:]
    cid = case.get("caseId") or case["id"]
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            replacements = {"{{CASE_ID}}": cid, "{{DEVICE_SN}}": device_sn,
                            "{{APP_PACKAGE}}": meta["package"], "{{APP_ABILITY}}": meta["ability"],
                            "{{SKILL_HYPIUM_LIB_DIR}}": str(Path(lib_dir).resolve())}
            for old, new in replacements.items():
                node.value = node.value.replace(old, new)
    # 非法占位符表达式先换成pass，公共部分由模板继续提供。
    for i, node in enumerate(tree.body):
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Set):
            tree.body[i] = ast.Pass()
    for node in ast.walk(tree):
        if isinstance(node, ast.Try):
            node.body = [
                (ast.Expr(value=ast.Call(func=ast.Name(id="verify_preconditions", ctx=ast.Load()), args=[], keywords=[]))
                 if any(isinstance(x, ast.Name) and x.id == "LOGIN_ANON_PREFLIGHT" for x in ast.walk(n)) else ast.Pass())
                if isinstance(n, ast.Expr) and isinstance(n.value, ast.Set) else n for n in node.body]
    source = ast.unparse(ast.fix_missing_locations(tree))
    # 固定模板中两个业务函数，用注释携带真实用例语义。
    parsed = ast.parse(source)
    lines = source.splitlines()
    replacements = []
    steps = case.get("test_steps") or case.get("steps") or []
    for node in parsed.body:
        if not isinstance(node, ast.FunctionDef) or node.name not in ("navigate", "verify_target", "scenarios"):
            continue
        common = ["用例：" + str(case.get("title") or cid),
                  "页面：" + str(case.get("page") or case.get("pageName") or ""),
                  "前置条件：" + json.dumps(case["preconditions"], ensure_ascii=False)]
        # v2.2.112 契约：计划验证形态与形态标注（ADAPT）——scenarios 按形态分组
        # 采集，capture_id 命名可读出所属形态（stateMap 是元数据，不进判定 prompt）
        if case.get("verifyStates"):
            common.append("计划验证形态：" + json.dumps(case["verifyStates"], ensure_ascii=False))
        if case.get("stateMap"):
            common.append("形态标注 stateMap（转换期声明，不进判定 prompt）："
                          + json.dumps(case["stateMap"], ensure_ascii=False))
        if node.name == "navigate":
            hints = ["AI填写：从已验证的起始锚点导航到目标页面；根据源码与route-map填写真实runner调用。",
                     "route-map从launch记录，但这里不重复重启、引导处理或登录；目标即起点时明确说明并pass。",
                     "优先稳定key/text；每个关键导航后验证目标；禁止猜坐标或连续BACK恢复。",
                     "目标是弹层时用runner.require_visible(locator, scope=target_scope)；同名控件操作用click_in_scope，禁止用底层页面文本否定弹层。"]
        elif node.name == "verify_target":
            hints = ["AI填写：选择目标页面/弹层的固定、唯一可见锚点，直接调用runner.require_visible({'key':实际ID或'text':实际文本}, scope=必要时的目标容器)。",
                     "也可assert runner.verify_page(实际目标页, [独有关键词])；不能只调用verify_page后忽略False。",
                     "目标等于起始页时仍需校验；不得用导航入口、底层页面或注释代替校验；失败停止，禁止继续scenarios采集。"]
        else:
            hints = ["AI填写：逐条实现用例动作与检查点，使用Runner采集截图和布局树，捕获点必须覆盖判据。",
                     "被测弹框/引导不得提前清理；所有设备操作经runner；禁止只写pass或宣称已执行。",
                     "动态前置条件须由源码确定并先执行，例如选择今天后用runner.require_condition验证添加入口，失败立即停止，禁止猜测日期。",
                     "动态条件：" + json.dumps(case.get("businessPreconditions") or [], ensure_ascii=False),
                     "目标容器：" + json.dumps(case.get("targetScope"), ensure_ascii=False),
                     "弹层截图使用runner.capture(name, purpose, scope=target_scope, capture_id=已规划ID)，完整树和截图保留，scope身份不成立不保存有效捕获。",
                     "预期：" + str(case.get("expected_result") or ""),
                     "证据契约：读取任务指定ux-judge的evidenceRequirements；使用runner.capture(name, purpose, capture_id=计划ID)，不按文件名/tag映射。",
                     "采集点：" + json.dumps(case.get("capturePoints") or [], ensure_ascii=False),
                     "判定前按ux-judge公开命令运行--check-input；失败先修复采集计划或脚本，禁止猜测角色。",
                     "判定项：" + json.dumps(case.get("detectionItems") or [], ensure_ascii=False)]
        hints += ["步骤%d：%s" % (i + 1, json.dumps(step, ensure_ascii=False)) for i,step in enumerate(steps)]
        body = "def " + node.name + "():\n" + notes(common + hints) + "\n    raise NotImplementedError(" + repr("AI填写 " + node.name) + ")"
        replacements.append((node.lineno - 1, node.end_lineno, body))
    for a,b,body in sorted(replacements, reverse=True):
        lines[a:b] = body.splitlines()
    source = "\n".join(lines) + "\n"
    preflight = "def verify_preconditions():\n" + notes([
        "AI填写：根据本例登录/首次启动要求验证当前状态，不能只凭起始控件存在就认定登录状态。",
        "需要人工登录/清数据时由执行计划先处理；这里仅校验，失败停止，不擅自登录、退出或清数据。",
        "起始锚点必须固定首屏、唯一可见且不依赖轮播/异步内容。runner.require_visible检查可见性和唯一性。",
        "业务前置条件：" + json.dumps(case.get("businessPreconditions") or [], ensure_ascii=False),
        json.dumps(case["preconditions"], ensure_ascii=False)
    ]) + "\n    raise NotImplementedError('AI填写 verify_preconditions')\n\n"
    source = source.replace("def navigate():", preflight + "def navigate():", 1)
    # 在导入Hypium或连接设备之前拒绝未完成实例。
    guard = """import ast as _ast
from pathlib import Path as _Path
_tree = _ast.parse(_Path(__file__).read_text(encoding='utf-8'))
if any(isinstance(n, _ast.Raise) and isinstance(n.exc, _ast.Call) and isinstance(n.exc.func, _ast.Name) and n.exc.func.id == 'NotImplementedError' for n in _ast.walk(_tree)):
    raise SystemExit('模板尚未填完：请实现verify_preconditions/navigate/verify_target/scenarios，禁止上设备执行')
"""
    source = ("# 自动生成公共骨架；AI只填写下方四个函数，勿改公共启动、证据验证和收尾逻辑。\n"
              "# 接口：本任务 python-hypium/references/runtime-api.md；一多 references/hypium-runner-api.md。\n"
              "# runner 已连接指定设备并负责重启/锚点/close，勿再创建 driver 或重复实现公共操作。\n"
              "# 点击示例：assert runner.click_smart(ident='实际ID'), '入口缺失'；随后 require_visible 验证目标。\n"
              "# 采集示例：runner.capture('01_target', '目标首屏', capture_id='本例已规划ID')。\n"
              "# require_visible/click_in_scope 接收 key/text 字典；click/input_text 接收 BY 选择器。\n"
              "# click_smart/click_if_exist 返回 bool 须检查；click/input_text 无成功返回值，不要 assert。\n"
              "# 缺失控件或前置条件失败即停止，不吞错继续；仅契约缺失/库异常时查实现源码。\n"
              + guard + source)
    ast.parse(source)
    return source


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case-dir")
    parser.add_argument("--meta")
    parser.add_argument("--sn")
    parser.add_argument("--check", help="只检查已填充脚本，不连接设备")
    args = parser.parse_args()
    if args.check:
        check_script(Path(args.check).read_text(encoding="utf-8"))
        print("脚本已填充，语法通过；仍需scenario_coverage_lint与设备验证")
        return
    if not args.case_dir or not args.meta or not args.sn:
        parser.error("生成需要--case-dir --meta --sn")
    root = Path(args.case_dir)
    case = json.loads((root / "case.json").read_text(encoding="utf-8"))
    meta = json.loads(Path(args.meta).read_text(encoding="utf-8"))
    source = render(case, meta, args.sn, Path(__file__).parent)
    target = root / "hypium_script.py"
    with target.open("x", encoding="utf-8") as f:
        f.write(source)
    print(target.resolve())

if __name__ == "__main__":
    main()
