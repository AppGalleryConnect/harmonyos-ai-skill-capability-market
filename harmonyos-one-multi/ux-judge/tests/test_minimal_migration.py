from __future__ import annotations
import json, os, pathlib, subprocess, sys
import tempfile
ROOT = pathlib.Path(__file__).resolve().parents[1]
SUBPROCESS_ENV = {**os.environ, "PYTHONIOENCODING": "utf-8"}
ANSWERS_SCHEMA = "ux-judge.answers/v1"
JOBS_SCHEMA = "ux-judge.jobs/v1"


def _run(args_list, cwd=None):
    return subprocess.run(
        [sys.executable, str(ROOT / "assets/hypium/llm_judge.py")] + args_list,
        capture_output=True, text=True, encoding="utf-8", env=SUBPROCESS_ENV, cwd=cwd)


def _build_case(tmp, form="portrait", orientation="portrait"):
    """最小可判定 fixture：1 捕获点（真 PNG + 布局树）+ UX-H-01 显式证据绑定。"""
    case = pathlib.Path(tmp) / "case"
    case.mkdir()
    capture = {"capture_id": "initial", "captureId": "initial", "name": "initial",
               "form": form, "screenshot": "initial.png", "layout_tree": "initial.json",
               "device_state": {"display_width": 1000, "display_height": 2000,
                                "orientation": orientation, "density": 480}}
    (case / "captures.json").write_text(json.dumps([capture]), encoding="utf-8")
    (case / "case.json").write_text(json.dumps({
        "caseId": "CASE-1", "title": "case one",
        "evidence_schema": "ux-judge.evidence/v1",
        "capturePoints": [{"id": "initial", "description": "top"}],
        "detectionItems": [{"itemId": "UX-H-01", "evidence": {"page_top": ["initial"]}}],
    }), encoding="utf-8")
    from PIL import Image
    Image.new("RGB", (4, 3), "red").save(case / "initial.png", format="PNG")
    (case / "initial.json").write_text(json.dumps({
        "attributes": {"type": "Column", "visible": True, "bounds": "[0,0][4,3]"},
        "children": [{"attributes": {"type": "Text", "text": "hello", "visible": True}}]
    }, ensure_ascii=False), encoding="utf-8")
    return case


def _write_answers(case, results, case_id="CASE-1", schema=ANSWERS_SCHEMA):
    payload = {"schema_version": schema, "case_id": case_id, "results": results}
    (case / "subagent-answers.json").write_text(
        json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def test_runtime_files_present():
    expected = [ROOT / p for p in [
        "assets/hypium/llm_judge.py", "assets/hypium/ux_judge_prompts.json",
        "assets/agent_ux_health.md", "assets/hypium/test_llm_judge_parse.py"]]
    assert all(p.is_file() for p in expected)
    # v2.2.4：config 体系退役——出厂模板不再随仓分发
    assert not (ROOT / "config.example.yaml").exists()


def test_prompt_library_shape():
    data = json.loads((ROOT / "assets/hypium/ux_judge_prompts.json").read_text(encoding="utf-8"))
    assert data["version"] == "2.2.2"
    assert [x["id"] for x in data["items"]] == [f"UX-H-{i:02d}" for i in range(1, 7)]
    ux_h02 = next(x for x in data["items"] if x["id"] == "UX-H-02")
    assert [r["role"] for r in ux_h02["evidenceRequirements"]] == ["before_scroll", "after_scroll"]


def test_parser_regression():
    result = subprocess.run([sys.executable, str(ROOT / "assets/hypium/test_llm_judge_parse.py")],
                            capture_output=True, text=True, encoding="utf-8", env=SUBPROCESS_ENV)
    assert result.returncode == 0, result.stdout + result.stderr


def test_case_dir_missing_renders_clean_error():
    with tempfile.TemporaryDirectory() as tmp:
        missing = pathlib.Path(tmp) / "missing-case"
        result = _run(["--case-dir", str(missing), "--emit-jobs"])
        assert result.returncode != 0
        assert str(missing) in result.stderr
        assert "--case-dir" in result.stderr
        assert "Traceback" not in result.stderr


def test_run_dir_only_supports_refresh_only():
    with tempfile.TemporaryDirectory() as tmp:
        run = pathlib.Path(tmp) / "run"
        run.mkdir()
        result = _run(["--run-dir", str(run)])
        assert result.returncode == 2
        assert "--refresh-only" in result.stderr
        assert "Traceback" not in result.stderr


def test_mode_flag_required():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        result = _run(["--case-dir", str(case)])
        assert result.returncode == 2
        assert "--emit-jobs" in result.stderr
        assert "Traceback" not in result.stderr


def test_case_and_run_dir_are_mutually_exclusive():
    result = _run(["--case-dir", "one", "--run-dir", "two"])
    assert result.returncode == 2
    assert "not allowed with argument" in result.stderr


def test_items_trims_and_rejects_no_match():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        result = _run(["--case-dir", str(case), "--emit-jobs", "--items", " NOPE "])
        assert result.returncode != 0
        assert "--items" in result.stderr
        assert "NOPE" in result.stderr
        assert "Traceback" not in result.stderr


def test_refresh_only_does_not_require_config():
    with tempfile.TemporaryDirectory() as tmp:
        run = pathlib.Path(tmp) / "run"
        case = run / "cases" / "case"
        case.mkdir(parents=True)
        result = {"case_dir": str(case), "execution_status": "executed", "total": 2,
                  "passed": 1, "failed": 0, "skipped": 1, "blocked": 0, "success": True,
                  "results": [{"model": "test-model"}]}
        (case / "result.json").write_text(json.dumps(result), encoding="utf-8")
        proc = _run(["--run-dir", str(run), "--refresh-only"], cwd=tmp)
        assert proc.returncode == 0, proc.stdout + proc.stderr
        report = json.loads((run / "03-ux-health-report.json").read_text(encoding="utf-8"))
        assert report["model"] == "test-model"
        assert report["skipped_items"] == 1
        assert report["pass_rate"] == 100.0


def test_baseline_relative_path_resolves_from_case_dir():
    from importlib.util import spec_from_file_location, module_from_spec
    path = ROOT / "assets/hypium/llm_judge.py"
    spec = spec_from_file_location("llm_judge_for_test", path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    with tempfile.TemporaryDirectory() as tmp:
        case = pathlib.Path(tmp) / "case"
        case.mkdir()
        (case / "baseline.png").write_bytes(b"png")
        resolved = module.resolve_baseline({"baseline_image": "baseline.png"},
                                           "portrait", str(case))
        assert resolved == {"path": str(case / "baseline.png"), "desc": "baseline.png"}


def test_emit_ingest_roundtrip():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        # ① emit：作业清单结构（prompt 组装/图片引用/压缩布局树/回答契约）
        r = _run(["--case-dir", str(case), "--emit-jobs"])
        assert r.returncode == 0, r.stdout + r.stderr
        jobs = json.loads((case / "judgment-jobs.json").read_text(encoding="utf-8"))
        assert jobs["schema_version"] == JOBS_SCHEMA
        assert jobs["case_id"] == "CASE-1"
        assert jobs["method"] == "subagent"
        assert jobs["system_prompt"]
        assert len(jobs["items"]) == 1
        job = jobs["items"][0]
        assert job["item_id"] == "UX-H-01"
        assert job["prompt"].startswith("【检测项】")
        assert job["images"][0]["path"] == "initial.png"
        assert "hello" in (job["layout_tree_text"] or "")
        assert jobs["answer_contract"]["schema_version"] == ANSWERS_SCHEMA
        assert jobs["answer_contract"]["answers_file"] == "subagent-answers.json"
        # ② subagent 回答（模拟产物）
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass",
            "reason": "顶部留白 12px，小于 24px 阈值",
            "checks": [{"intent": "顶部留白不超阈值", "verdict": "pass",
                        "evidence": "首行 bounds [0,0] 距屏顶 12px"}],
            "issues": [],
        }])
        # ③ ingest：校验落盘（method/tokens 契约 + judgments 归档）
        r2 = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r2.returncode == 0, r2.stdout + r2.stderr
        result = json.loads((case / "result.json").read_text(encoding="utf-8"))
        assert result["schema_version"] == "ux-judge.result/v1"
        assert result["method"] == "subagent"
        assert result["tokens"] == {"prompt_tokens": 0, "completion_tokens": 0,
                                    "total_tokens": 0}
        assert result["total"] == 1 and result["passed"] == 1
        assert result["success"] is True
        assert result["judgment_status"] == "completed"
        assert result["results"][0]["model"] == "subagent"
        assert result["results"][0]["screenshots_used"] == ["initial.png"]
        judgment = json.loads((case / "judgments" / "UX-H-01.json").read_text(encoding="utf-8"))
        assert judgment["verdict"] == "pass"
        assert judgment["method"] == "subagent"
        assert judgment["checks"]


def test_ingest_aggregates_checks_verdict():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        _run(["--case-dir", str(case), "--emit-jobs"])
        # checks 含 fail 而总体声明 pass → aggregate_checks 只升不降（审计链校正）
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass",
            "reason": "顶栏高度 96px 超出 72px 基准",
            "checks": [{"intent": "顶栏高度", "verdict": "fail",
                        "evidence": "bounds [0,0][1000,96] 高 96px"}],
        }])
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode == 0, r.stdout + r.stderr
        result = json.loads((case / "result.json").read_text(encoding="utf-8"))
        assert result["failed"] == 1
        assert result["success"] is False
        assert result["results"][0]["verdict"] == "fail"


def test_ingest_rejects_incomplete_or_mismatched_answers():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        _run(["--case-dir", str(case), "--emit-jobs"])
        # 缺答
        _write_answers(case, [])
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "缺答" in r.stderr
        assert "Traceback" not in r.stderr
        # 多答（清单外 item）
        _write_answers(case, [{
            "item_id": "UX-H-99", "verdict": "pass", "reason": "x"}])
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "多余" in r.stderr
        # 身份不一致
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass", "reason": "x"}], case_id="CASE-2")
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "case_id" in r.stderr
        # verdict 非法
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "blocked", "reason": "x"}])
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "verdict 非法" in r.stderr
        # schema 缺失
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass", "reason": "x"}], schema=None)
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "schema_version" in r.stderr


def test_emit_env_block_writes_blocked_result():
    with tempfile.TemporaryDirectory() as tmp:
        # 声明 landscape 实测 portrait → E3 form_mismatch：零判定，直接 blocked result
        case = _build_case(tmp, form="landscape", orientation="portrait")
        r = _run(["--case-dir", str(case), "--emit-jobs"])
        assert r.returncode == 0, r.stdout + r.stderr
        jobs = json.loads((case / "judgment-jobs.json").read_text(encoding="utf-8"))
        assert jobs["env_block"]["kind"] == "form_mismatch"
        assert jobs["items"] == []
        result = json.loads((case / "result.json").read_text(encoding="utf-8"))
        assert result["judgment_status"] == "blocked"
        assert result["blocked"] == 1
        assert result["execution_status"] == "env_mismatch"
        assert result["method"] == "subagent"


def test_emit_resume_filters_answered_items():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        _run(["--case-dir", str(case), "--emit-jobs"])
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass", "reason": "留白 12px 达标",
            "checks": [{"intent": "留白", "verdict": "pass", "evidence": "12px"}]}])
        _run(["--case-dir", str(case), "--ingest-answers"])
        # 断点续判：合法判定在场 → 重发 emit 零作业 + 直接再发布（resumed 计数）
        r = _run(["--case-dir", str(case), "--emit-jobs"])
        assert r.returncode == 0, r.stdout + r.stderr
        jobs = json.loads((case / "judgment-jobs.json").read_text(encoding="utf-8"))
        assert jobs["items"] == []
        assert "UX-H-01" in jobs["resumable"]
        result = json.loads((case / "result.json").read_text(encoding="utf-8"))
        assert result["resumed"] == 1
        assert result["total"] == 1
        # --rejudge 破除续判：全量作业 + 重判指令拼入 prompt
        r2 = _run(["--case-dir", str(case), "--emit-jobs", "--rejudge"])
        assert r2.returncode == 0, r2.stdout + r2.stderr
        jobs2 = json.loads((case / "judgment-jobs.json").read_text(encoding="utf-8"))
        assert len(jobs2["items"]) == 1
        assert jobs2["items"][0]["rejudge"] is True
        assert "重判" in jobs2["items"][0]["prompt"]


def test_ingest_rejects_stale_jobs_after_evidence_refresh():
    with tempfile.TemporaryDirectory() as tmp:
        case = _build_case(tmp)
        _run(["--case-dir", str(case), "--emit-jobs"])
        _write_answers(case, [{
            "item_id": "UX-H-01", "verdict": "pass", "reason": "x",
            "checks": [{"intent": "i", "verdict": "pass", "evidence": "e"}]}])
        # 证据在组包后被替换（captures.json 更新）→ 作业作废拒绝落盘
        captures_path = case / "captures.json"
        st = captures_path.stat()
        os.utime(captures_path, ns=(st.st_mtime_ns + 10_000_000_000,) * 2)
        r = _run(["--case-dir", str(case), "--ingest-answers"])
        assert r.returncode != 0
        assert "captures.json" in r.stderr
        assert "Traceback" not in r.stderr


if __name__ == "__main__":
    if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
        sys.stdout.reconfigure(encoding="utf-8")
    tests = [(name, fn) for name, fn in sorted(globals().items())
             if name.startswith("test_") and callable(fn)]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"[PASS] {name}")
        except AssertionError as e:
            failed += 1
            print(f"[FAIL] {name}: {e}")
        except Exception as e:  # noqa: BLE001 意外异常同样计失败
            failed += 1
            print(f"[FAIL] {name}: {type(e).__name__}: {e}")
    print(f"通过 {len(tests) - failed}/{len(tests)}")
    sys.exit(1 if failed else 0)
