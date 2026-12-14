---
name: ux-judge
description: Use when the user asks to judge UI/UX evidence, run Harmony multi-form UX health checks, rejudge existing captures, or audit visual issues from screenshots and layout trees. Judgment is performed by the host platform's current model via a subagent; this skill assembles judgment jobs, validates and archives answers. Input is an existing case directory or run directory; output is judgments, result summaries, and optional run-level aggregation.
---

# UX Judge Skill

This skill performs multimodal UI/UX judgment. It does not operate devices and does not generate test cases. Device execution and evidence collection remain the caller's responsibility.

## Judgment model (subagent mode, v2.2.4)

There is no model configuration and no direct API call. The judgment model is the host platform's **current model**: the caller's Agent spawns a subagent (multimodal) that reads the assembled job manifest, views the referenced screenshots, and answers under the job's answer contract. All deterministic guarantees stay in this skill's scripts: prompt assembly, deterministic skips, resume filtering, audit chains, result schema, archiving, and run-level aggregation.

The three-step flow (per case):

```text
① python assets/hypium/llm_judge.py --case-dir <case_dir> --emit-jobs
      → writes <case_dir>/judgment-jobs.json (zero model calls)
② subagent answers: read judgment-jobs.json, view each item's images,
   judge per system_prompt + item prompt + layout tree, write
   <case_dir>/subagent-answers.json
③ python assets/hypium/llm_judge.py --case-dir <case_dir> --ingest-answers
      → validates, applies audit chains, writes judgments/ + result.json
      (method="subagent", tokens all zero), refreshes 03 when in a run layout
```

If emit reports zero jobs (all items pre-judged deterministically or resumable), `result.json` is already published — the caller imports it directly without spawning a subagent. If emit reports `env_block`, the blocked `result.json` is already published the same way.

## Interface

The judge consumes explicit evidence packages:

```text
case.json
captures.json
```

and writes:

```text
judgment-jobs.json        (emit output — the subagent work manifest)
subagent-answers.json     (subagent output, written by the caller's subagent)
judgments/{itemId}.json
result.json
03-ux-health-report.json (when the case sits in a run layout)
```

## Input contract

### Single case layout

Use `--case-dir` for one evidence package. The directory name is not required to be `case`, and it does not need to be inside a run directory.

```text
<case_dir>/
├─ case.json          # Required. Explicit evidence schema and role bindings.
├─ captures.json      # Required. Non-empty JSON array of capture records.
├─ screenshot.png     # Referenced by captures.json, relative to <case_dir>.
└─ layout.json        # Referenced by captures.json, relative to <case_dir>.
```

The judge writes these files back into the same case directory:

```text
<case_dir>/judgment-jobs.json      (emit)
<case_dir>/subagent-answers.json   (subagent)
<case_dir>/judgments/<itemId>.json (ingest)
<case_dir>/result.json             (ingest)
```

### Run layout (aggregation only)

`--run-dir` supports `--refresh-only` only: it aggregates existing `result.json` files under `<run_dir>/cases/` into `<run_dir>/03-ux-health-report.json`. Judgment itself is always per-case via `--case-dir`.

When a single case is judged with `--case-dir`, the run report is refreshed automatically when that case is laid out as `<run_dir>/cases/<case_dir>`.

### captures.json schema

`captures.json` must contain a JSON array. An empty array is treated as `no_evidence` and the case is blocked without any judgment work.

Each capture record has the following shape:

```json
[
  {
    "capture_id": "page_top",
    "name": "initial",
    "form": "portrait",
    "purpose": "Initial page state before interaction",
    "screenshot": "screenshots/initial.png",
    "layout_tree": "layout-trees/initial.json",
    "device_state": {
      "display_width": 1000,
      "display_height": 2000,
      "orientation": "portrait",
      "density": 480,
      "rotation": "0"
    }
  }
]
```

Field contract:

| Field | Required | Type | Meaning |
|---|---|---|---|
| `screenshot` | Required for a useful judgment | string | Image path relative to the case directory. Captures without this field cannot be judged. |
| `layout_tree` | Recommended | string | Layout-tree path relative to the case directory. Used by layout-sensitive checks and deterministic skip rules. |
| `capture_id` | Required | string | Unique ID declared by case.json.capturePoints. |
| `name` | Optional | string | Display label only; does not select evidence. |
| `form` | Optional | string | Declared device form, such as `portrait`, `landscape`, or a form label. Values containing `land`/`port` are checked against measured orientation. |
| `purpose` | Optional | string | Added to the prompt as semantic context for the image. |
| `device_state` | Recommended | object | Measured device state. Missing fields reduce precision and disable some safeguards. |
| `device_state.display_width` | Recommended | number | Display width in px. |
| `device_state.display_height` | Recommended | number | Display height in px. |
| `device_state.orientation` | Recommended | string | `portrait` or `landscape`. Used to detect declared-versus-measured form mismatch. |
| `device_state.density` | Optional | number | Device density in dpi. Used to convert `vp` criteria to px. |
| `device_state.rotation` | Optional | string or number | Used to select one layout tree per orientation for multi-orientation judgments. |
| `foreground_package` | Optional | string | Foreground app package at capture time. Compared with `case.json.app_package` when both exist. |

### Explicit evidence references (required)

Before generating case.json and operation scripts, read each selected rule's `evidenceRequirements` in `assets/hypium/ux_judge_prompts.json`. Plan capture points and bind the rule's evidence roles to unique capture IDs. Follow [the explicit evidence contract](references/explicit-evidence.md), its [schema](references/evidence.schema.json), and [example](references/explicit-evidence-example.json). In this mode screenshots are selected exclusively by IDs, never by filenames or tags. Run `--case-dir <case_dir> --check-input` before judgment. The existing output contract remains unchanged.

### case.json schema

`case.json` is required. Use `evidence_schema: "ux-judge.evidence/v1"`, declare `capturePoints`, and provide each detection item as an object with `itemId` and `evidence` role bindings. There is no default all-rules fallback and no filename/tag-based selection.

See [the complete example](references/explicit-evidence-example.json) and [JSON schema](references/evidence.schema.json).

Library items use their declared `evidenceRequirements`. Custom inline items may define `name`, `checkpoints`, `expected`, and `prompt`, and bind the `observations` role. Optional context fields remain supported: `caseId`, `title`, `pageName`, `app_package`, `category`, and `baseline_image` (a path or an orientation-to-path object).

Legacy packages must use the `legacy-filename-tag-evidence-selection` tag or be migrated to explicit references. The output contract is unchanged.

## Commands

Assemble judgment jobs (step ①, zero model):

```bash
python assets/hypium/llm_judge.py --case-dir <case_dir> --emit-jobs
```

Validate and archive subagent answers (step ③, zero model):

```bash
python assets/hypium/llm_judge.py --case-dir <case_dir> --ingest-answers
```

Pre-check evidence without any judgment:

```bash
python assets/hypium/llm_judge.py --case-dir <case_dir> --check-input
```

Refresh the run-level report without new judgment:

```bash
python assets/hypium/llm_judge.py --run-dir <run_dir> --refresh-only
```

`--refresh-only` only aggregates existing `result.json` files. The report model name is inferred from existing judgments and falls back to `unknown` when no judgment exists.

Options: `--items id,id` limits which items are emitted (partial rejudgment; ingest still merges other current-evidence judgments into the summary). `--rejudge` ignores existing judgments (full rejudgment) and appends the evidence-strengthening rejudge directive to each emitted prompt. `--no-det-skip` disables the deterministic UX-H-04 skip. `--answers <file>` overrides the answers path for ingest.

## Answer contract (subagent)

`subagent-answers.json` must be a JSON object matching the manifest's `answer_contract`:

```json
{
  "schema_version": "ux-judge.answers/v1",
  "case_id": "…",
  "results": [
    {"item_id": "UX-H-01", "verdict": "pass|fail|skip", "reason": "…",
     "checks": [{"intent": "…", "verdict": "…", "evidence": "…"}],
     "issues": []}
  ]
}
```

Rules enforced at ingest: every emitted item must be answered exactly (missing or extra item_ids are rejected); `verdict` must be `pass`, `fail`, or `skip`; the overall verdict is corrected to the worst check (`aggregate_checks`, fail > skip > pass); `case_id` must match the job manifest. Answers referencing evidence outside the item's manifest are flagged `invalid_capture_reference`.

## Statistics semantics

`passed` counts only real `pass` verdicts. `skipped` counts inapplicable checks separately, and `skipped_items` is excluded from the run-level `pass_rate` denominator. Case-level `success` remains the gate semantics: every effective verdict is `pass` or `skip`, and no judgment is interrupted.

`tokens` is always zero in subagent mode and `method` is `"subagent"` (decision 2026-10-27): the platform subagent's real usage does not flow back into this skill's scripts. Reports must not treat the zero as an anomaly; use `method` to distinguish judgment modes. In subagent mode an infrastructure failure means ingest never runs (`result.json` absent = pending judgment); the `interrupted` placeholder is no longer produced.

## Rule artifacts

assets/agent_ux_health.md is the source-of-truth UX health standard.

assets/hypium/ux_judge_prompts.json holds rule metadata, evidence requirements and prompt_file references. Each referenced Markdown file under assets/hypium/prompts/ contains the rule prompt sent to the model. Paths resolve relative to the selected JSON file. Updating agent_ux_health.md alone does not change judgment behavior; synchronize the referenced runtime prompt. See [prompt maintenance](references/prompt-maintenance.md).

The global system prompt is assets/hypium/prompts/system.md. llm_judge.py loads its text verbatim as SYSTEM_PROMPT and adds rule text, device information and evidence at job assembly time. Keep global rules in system.md and per-rule criteria in the corresponding UX-H-xx.md; do not duplicate prompt bodies in Python or JSON.

## Regression test

Run after moving or editing the judge:

```bash
python assets/hypium/test_llm_judge_parse.py
python -X utf8 tests/test_minimal_migration.py
```


## Public output contract

The authoritative single-case output is `<case_dir>/result.json`, validated against
[references/result.schema.json](references/result.schema.json). Consumers must check
`schema_version = "ux-judge.result/v1"` before reading it. Unknown versions must fail
explicitly; do not guess field meanings. Additive fields are compatible. Breaking
field or meaning changes require a new version and an updated schema here.

- `case_id`: `case.json.caseId`, falling back to the evidence directory name.
- `judgment_status`: `completed` means judgment finished (it may find defects),
  `blocked` means evidence/environment prevented judgment, `interrupted` means a
  model/tool call failed. It is independent of app execution status.
- `method`: `"subagent"` in v2.2.4+ mode (optional; absent means legacy direct-API
  output).
- `results`: per-check `item_id`, `verdict`, `reason`, plus available `issues`,
  `checks`, model and evidence details. `interrupted=true` is infrastructure failure,
  never an app defect. `pass`, `fail`, `skip`, `blocked` retain their distinct meanings.
- `passed` counts only pass; `failed` excludes interrupted calls; `skipped` does not
  mean a passed check. `success` allows pass/skip and rejects interruption.
- `tokens` contains this invocation's prompt/completion/total usage (all zero in
  subagent mode; see Statistics semantics).
- `exec_result`, when present, preserves the caller's execution result. The caller
  must archive its own execution evidence before invoking judgment.

A calling Agent reads this Skill's input contract and command instructions, prepares
inputs, then consumes this public output. Callers must not duplicate internal prompt,
preprocessing or command construction logic. Run-level reports and HTML are presentation
artifacts, not substitutes for this single-case interchange contract. Preserve the raw
result when mapping it into a caller-specific report. This contract does not perform
AI comparison against hidden ground-truth issues; evaluation review remains external.

### Evidence validation and partial rejudgment

Before any job is emitted, the judge validates that each selected item matches captures and that its screenshot and any declared layout files exist. A mismatch raises an input error with the item ID, requested tags and available names/tags; it is not a UX skip. Producers should explicitly write semantic `tag` values (for example `initial`, `after_swipe`, `scroll_1`).

`--items` limits which items are emitted as jobs. The output summary also retains other existing judgments whose files are no older than captures.json, in detection order. Stale evidence results are excluded. Existing execution evidence is retained. A re-emit with `--items <id> --rejudge` appends the evidence-strengthening directive; an audit-triggered rejudge whose verdict flips keeps the original judgment and records `rejudge_conflict` (single-sample noise does not overturn the original), while a standards-update rejudge (no audit warning on the prior) adopts the new verdict.

Jobs stale relative to refreshed evidence are rejected at ingest (`judgment-jobs.json` older than `captures.json` → re-emit).

### Audit chain and needs_rejudge

The post-answer audit chain (generic-reason lint, unsubstantiated fail, UX-H-01 fabricated margins, invalid capture references, UX-H-03 ungrounded background exemption) runs mechanically at ingest — quality gates do not move to the model. Items whose answers are audit-flagged and lack quantitative evidence are listed in `needs_rejudge` in the result and printed at ingest. Subagent mode does not auto-rejudge: the caller re-emits those items with `--items <id> --rejudge`, has the subagent re-answer, and ingests again.
