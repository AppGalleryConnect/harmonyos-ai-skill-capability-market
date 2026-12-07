#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_llm_judge_parse.py — parse_json_answer 回归测试（v2.2.59 修复防回归；v2.2.4 起为 llm_judge 模块级函数）

背景（EvalExercise run-20261008-152351 实证）：模型在 evidence/screenshot 字段原样
回显 Windows 反斜杠路径（如 "screenshots\\04_popup_open_1.jpeg" 的 \\0/\\4 非法转义）
→ json.loads 抛 Invalid \\escape → 判定被记「调用失败」=假 FAIL（UX-H-05 两次）。
修复：解析失败含 escape 时把不构成合法 JSON 转义的反斜杠加倍重试（仅修转义层，
不动语义字段）；\\u 豁免收窄为「\\u+恰 4 位 hex」，覆盖 "C:\\users\\..." 绝对路径。

覆盖：
  T1 纯 JSON 直通过
  T2 markdown 包裹 + 前后杂文
  T3 事故复现：相对路径 \\0/\\4 非法转义 → 修复后解析成功且字段值保留单反斜杠
  T4 修复路径下合法转义（\\n \\t \\" \\uXXXX）语义不被破坏（同段混合非法转义触发修复）
  T5 绝对路径 \\u+非4hex（C:\\users\\...）→ 修复成功（收窄豁免前此例修复后仍二次解析失败）
  T6 无 JSON / 截断 JSON → ValueError
  T7 非 escape 类语法错（未加引号的值）→ JSONDecodeError 照抛（确认只修转义类错误）

已知边界（超出修复假设，不保证）：同一输出内混用「正确 \\\\ 转义 + 原样回显」——
修复假设模型整段原样回显（事故中 temperature=0 确定性复现印证），混合场景下正确
转义段的第二个反斜杠可能被误加倍；又如 \\run/\\temp 的 \\r/\\t 恰为合法转义会静默
解析为控制字符（无报错，修复不触发）——均属静默损坏类，解析层无法区分意图。

用法：
  python test_llm_judge_parse.py
退出码：0 = 全部通过；1 = 存在失败
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from llm_judge import parse_json_answer  # v2.2.4 起模块级函数（原 LLMJudge 静态方法）

CASES = []


def case(name):
    def deco(fn):
        CASES.append((name, fn))
        return fn
    return deco


@case("T1 纯 JSON 直通过")
def t1():
    out = parse_json_answer('{"verdict":"pass","confidence":0.9}')
    assert out["verdict"] == "pass"
    assert out["confidence"] == 0.9


@case("T2 markdown 包裹 + 前后杂文")
def t2():
    text = '判定如下：\n```json\n{"verdict":"skip","reason":"页面无输入框"}\n```\n以上。'
    out = parse_json_answer(text)
    assert out["verdict"] == "skip"


@case("T3 事故复现：相对路径 \\0/\\4 非法转义修复")
def t3():
    raw = r'{"verdict":"fail","issues":[{"screenshot":"screenshots\04_popup_open_1.jpeg"}]}'
    out = parse_json_answer(raw)
    assert out["issues"][0]["screenshot"] == r"screenshots\04_popup_open_1.jpeg"


@case("T4 修复路径下合法转义语义保留")
def t4():
    # 同段含非法 \4（触发修复）与合法 \n \t \" \uXXXX —— 修复后合法转义按 JSON 语义还原
    raw = ('{"reason":"a\\nb\\tc","q":"x\\"y","zh":"\\u4e2d文",'
           '"shot":"screenshots\\04_popup_open_1.jpeg"}')
    out = parse_json_answer(raw)
    assert out["reason"] == "a\nb\tc"
    assert out["q"] == 'x"y'
    assert out["zh"] == "中文"
    assert out["shot"] == r"screenshots\04_popup_open_1.jpeg"


@case("T5 绝对路径 \\u+非4hex（收窄豁免验证）")
def t5():
    raw = r'{"path":"C:\users\chenglu\work\05_x.jpeg","verdict":"pass"}'
    out = parse_json_answer(raw)
    assert out["path"] == r"C:\users\chenglu\work\05_x.jpeg"


@case("T6 无 JSON / 截断 JSON → ValueError")
def t6():
    for text in ("模型拒绝回答", '{"verdict":"pass","reason":"xx"'):
        try:
            parse_json_answer(text)
            raise AssertionError(f"应抛 ValueError：{text[:30]}")
        except ValueError:
            pass


@case("T7 非 escape 类语法错 → JSONDecodeError 照抛")
def t7():
    try:
        parse_json_answer('{"verdict": pass}')
        raise AssertionError("应抛 JSONDecodeError")
    except json.JSONDecodeError:
        pass


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print("=" * 60)
    print("test_llm_judge_parse.py — parse_json_answer 回归测试")
    print("=" * 60)
    failed = 0
    for name, fn in CASES:
        try:
            fn()
            print(f"  [PASS] {name}")
        except AssertionError as e:
            failed += 1
            print(f"  [FAIL] {name}: {e}")
        except Exception as e:  # noqa: BLE001 意外异常同样计失败
            failed += 1
            print(f"  [FAIL] {name}: 意外异常 {type(e).__name__}: {e}")
    print("=" * 60)
    print(f"通过 {len(CASES) - failed}/{len(CASES)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
