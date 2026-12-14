"""生成器与覆盖检查共用的目标页校验契约；只分析AST，不连接设备。"""
import ast


def _call(node, name):
    return (isinstance(node, ast.Call) and
             (isinstance(node.func, ast.Attribute) and
              isinstance(node.func.value, ast.Name) and node.func.value.id == "runner" and
              node.func.attr == name))


def navigation_errors(source):
    tree = ast.parse(source)
    functions = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    target = functions.get("verify_target")
    if target is None:
        return ["缺少verify_target：导航后必须验证目标页，即使目标就是起始页也要校验"]
    # 只接受函数主体中的必经校验；注释、字符串、死helper、if/try中的可选校验不算。
    guarded = False
    for stmt in target.body:
        if isinstance(stmt, ast.Expr) and _call(stmt.value, "require_visible") and stmt.value.args:
            guarded = True
            break
        if isinstance(stmt, ast.Assert) and _call(stmt.test, "verify_page") and stmt.test.args:
            guarded = True
            break
        if isinstance(stmt, (ast.Return, ast.Raise, ast.If, ast.Try, ast.For, ast.While, ast.With)):
            break
    errors = [] if guarded else ["verify_target必须直接调用runner.require_visible，或assert runner.verify_page；禁止忽略布尔返回值"]
    # 固定骨架的执行顺序：navigate → verify_target → scenarios。
    # 只接受模块/顶层try中的直接调用，不把未调用函数、条件分支当作执行入口。
    sequences = [tree.body]
    sequences.extend(n.body for n in tree.body if isinstance(n, ast.Try))
    ordered = False
    for sequence in sequences:
        names = [s.value.func.id for s in sequence
                 if isinstance(s, ast.Expr) and isinstance(s.value, ast.Call)
                 and isinstance(s.value.func, ast.Name)]
        if "navigate" in names and "verify_target" in names and "scenarios" in names:
            if names.index("navigate") < names.index("verify_target") < names.index("scenarios"):
                ordered = True
    if not ordered:
        errors.append("执行入口必须按navigate → verify_target → scenarios顺序调用；目标不符时不得采集证据")
    return errors
