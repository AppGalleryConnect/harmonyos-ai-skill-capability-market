# -*- coding: utf-8 -*-
"""new_run 去闸回归（v2.2.148：config 体系随 subagent 判定改造退役）。

判定模型 = 平台当前模型（ux-judge 2.2.4 emit-jobs / subagent 答题 /
ingest-answers 编排）——new_run 零配置依赖：无兄弟 ux-judge、无任何 config
文件时建 run 必须直接 rc=0；--skip-check/--check-config 链全部退场
（v2.2.145 rc=3 闸与 v2.2.147 单一事实源校验随之退役，演进记录见
CHANGELOG v2.2.148）。

沙箱式验证：复制 assets/hypium 脚本到临时 skill 树（不摆任何 ux-judge
兄弟目录），subprocess 跑 new_run.py 断言退出码与输出。
"""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
HYPium = REPO / "assets" / "hypium"


def make_skill_tree(root: Path):
    """临时部署树：<root>/skill（pipeline 脚本）。刻意不摆 ux-judge 兄弟目录——
    v2.2.148 起 run 创建对其零依赖。"""
    skill = root / "skill"
    (skill / "assets" / "hypium").mkdir(parents=True)
    for f in HYPium.glob("*.py"):
        shutil.copyfile(f, skill / "assets" / "hypium" / f.name)
    return skill


def run_new_run(skill: Path, project: Path, *extra):
    (project / ".onemulti").mkdir(parents=True, exist_ok=True)
    return subprocess.run(
        [sys.executable, str(skill / "assets" / "hypium" / "new_run.py"),
         "--project-root", str(project), *extra],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=120)


class NoConfigRunCreationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def _project(self, name):
        p = self.root / name
        p.mkdir(parents=True, exist_ok=True)
        return p

    def test_run_creation_without_any_config(self):
        # 无 ux-judge 兄弟目录、无任何 config → rc=0，run 根正常创建
        skill = make_skill_tree(self.root / "caseA")
        r = run_new_run(skill, self._project("projA"))
        self.assertEqual(r.returncode, 0)
        run_dir = Path(r.stdout.strip())
        self.assertTrue(run_dir.is_dir())
        # run 根与 skill 根零 config；无自检输出
        self.assertFalse((run_dir / "config.yaml").exists())
        self.assertFalse((skill / "config.yaml").exists())
        self.assertNotIn("配置自检", r.stdout + r.stderr)
        # stdout 路径协议：唯一一行 = run 根绝对路径
        self.assertEqual(len(r.stdout.strip().splitlines()), 1)

    def test_run_state_initialized(self):
        # v2.2.112 契约：建 run 即初始化 run-state.json（与去闸无关，回归锚点）
        skill = make_skill_tree(self.root / "caseB")
        r = run_new_run(skill, self._project("projB"))
        self.assertEqual(r.returncode, 0)
        run_dir = Path(r.stdout.strip())
        self.assertTrue((run_dir / "run-state.json").is_file())

    def test_skip_check_flag_retired(self):
        # --skip-check 随自检闸退场：未知参数 → argparse rc=2，不得静默接受
        skill = make_skill_tree(self.root / "caseC")
        r = run_new_run(skill, self._project("projC"), "--skip-check")
        self.assertEqual(r.returncode, 2)
        self.assertIn("unrecognized arguments", r.stderr)

    def test_print_only_dry_run(self):
        # dry-run 语义不变：只打印路径不创建
        skill = make_skill_tree(self.root / "caseD")
        project = self._project("projD")
        (project / ".onemulti").mkdir(parents=True, exist_ok=True)
        r = run_new_run(skill, project, "--print-only")
        self.assertEqual(r.returncode, 0)
        self.assertFalse(Path(r.stdout.strip()).exists())


if __name__ == "__main__":
    unittest.main()
