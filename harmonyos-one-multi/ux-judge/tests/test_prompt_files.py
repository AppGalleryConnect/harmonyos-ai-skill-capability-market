import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("prompt_file_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(judge)


def test_bundled_prompts_are_resolved():
    items = judge.load_prompt_library(judge.DEFAULT_PROMPTS_FILE)
    assert len(items) == 6
    for item in items:
        expected = Path(judge.DEFAULT_PROMPTS_FILE).parent / item["prompt_file"]
        assert item["prompt"] == expected.read_text(encoding="utf-8")
    assert judge.SYSTEM_PROMPT == (ROOT / "assets/hypium/prompts/system.md").read_text(encoding="utf-8")


def test_paths_resolve_from_library_and_preserve_whitespace(tmp_path, monkeypatch):
    (tmp_path / "rule.md").write_text("\n规则\n\n", encoding="utf-8")
    library = tmp_path / "library.json"
    library.write_text(json.dumps({"items": [{"id": "custom", "prompt_file": "rule.md"}]}), encoding="utf-8")
    monkeypatch.chdir(ROOT)
    assert judge.load_prompt_library(library)[0]["prompt"] == "\n规则\n\n"


def test_inline_library_still_supported(tmp_path):
    library = tmp_path / "library.json"
    library.write_text(json.dumps([{"id": "custom", "prompt": "inline"}]), encoding="utf-8")
    assert judge.load_prompt_library(library)[0]["prompt"] == "inline"


@pytest.mark.parametrize("contents", [None, " \n"])
def test_missing_or_empty_prompt_fails(tmp_path, contents):
    if contents is not None:
        (tmp_path / "rule.md").write_text(contents, encoding="utf-8")
    library = tmp_path / "library.json"
    library.write_text(json.dumps({"items": [{"id": "custom", "prompt_file": "rule.md"}]}), encoding="utf-8")
    with pytest.raises((FileNotFoundError, ValueError)):
        judge.load_prompt_library(library)


def test_conflicting_sources_fail(tmp_path):
    library = tmp_path / "library.json"
    library.write_text(json.dumps({"items": [{"id": "custom", "prompt_file": "rule.md", "prompt": "inline"}]}), encoding="utf-8")
    with pytest.raises(ValueError, match="not both"):
        judge.load_prompt_library(library)
