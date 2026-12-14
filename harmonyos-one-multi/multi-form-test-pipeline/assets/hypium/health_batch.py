"""Adapt 全部闭环后统一生成 Health；判定由当前 Agent 经 subagent 逐例完成。

两段式（v2.2.148）：① --prompts 生成（止于 prepared，并给出待判定清单）；
② Agent 逐例走 subagent 编排——ux_result_import --mark-judging → ux-judge
--emit-jobs → 子 Agent 答题 → --ingest-answers → --result 接入；③ 全部完成后
--complete 收口校验（失败复核终态门禁）。不操作设备，不改 Adapt。"""
import argparse
from datetime import datetime, timezone
import json
import hashlib
from pathlib import Path
import time
import subprocess
import sys

if __package__:
    from .case_lifecycle import sync_case
    from .process_lock import process_lock
    from .health_cases import prepare, health_cases, read, write
    from .issue_execution_plan import next_group, read_cases, case_terminal, write_artifacts
else:
    from case_lifecycle import sync_case
    from process_lock import process_lock
    from health_cases import prepare, health_cases, read, write
    from issue_execution_plan import next_group, read_cases, case_terminal, write_artifacts


def now():
    return datetime.now(timezone.utc).isoformat()


def actual_usage(root):
    usage = {'prompt_tokens': 0, 'completion_tokens': 0, 'total_tokens': 0}
    for case in health_cases(root):
        path = root/'cases'/case['caseId']/'result.json'
        try:
            tokens = read(path).get('tokens') or {}
            for key in usage:
                value = tokens.get(key, 0)
                if type(value) is int and value >= 0:
                    usage[key] += value
        except (OSError, ValueError, AttributeError):
            continue
    return usage


def stage_boundary(root, stage):
    """平台任务由脚本自动提交边界；独立运行无平台客户端时不依赖平台。"""
    task = root.parents[3] if len(root.parents) > 3 else None
    client = task / "stage-events-client.json" if task else None
    if not client or not client.is_file():
        return
    subprocess.run([sys.executable, str(task / "stage-timing.py"),
                    str(task / "stage-timings.json"), stage, "--complete"], check=True)


def finish(root, phase):
    pending = []
    for case in health_cases(root):
        # 复核可能直接写入 result.json，完成门禁与展示生命周期必须一起收敛。
        sync_case(root/'cases'/case['caseId'])
        ok, reason = case_terminal(root, case)
        result_path = root/'cases'/case['caseId']/'result.json'
        if ok and read(result_path).get('judgment_status') != 'completed':
            ok, reason = False, 'Health 判定中断或未完整完成，先补判后再确认阶段'
        if not ok:
            pending.append(dict(caseId=case['caseId'], reason=reason))
    phase['pending'] = pending
    phase['status'] = 'review_required' if pending else 'completed'
    phase['updated_at'] = now()
    if pending:
        phase.pop('completed_at', None)
        phase.pop('duration_ms', None)
    if not pending:
        phase['completed_at'] = phase.get('completed_at') or now()
        phase['duration_ms'] = max(0, round((datetime.fromisoformat(phase['completed_at']) - datetime.fromisoformat(phase['started_at'])).total_seconds()*1000))
    phase['usage'] = actual_usage(root)
    write(root/'health-phase.json', phase)
    if not pending:
        stage_boundary(root, 'health_checks')
    return phase


def run(root, prompts=None, complete=False, disabled=False):
    root = Path(root).resolve()
    if next_group(root)['status'] != 'completed':
        raise ValueError('所有 Adapt 必须先完成判定及必要复核，才能进入 Health')
    with process_lock(root/'.health-batch.lock'):
        stage_boundary(root, 'case_execution')
        return run_locked(root, prompts, complete, disabled)


def run_locked(root, prompts, complete, disabled):
    try:
        path = root/'health-phase.json'
        phase = read(path) if path.exists() else dict(schema='onemulti.health-phase/v1', started_at=now(), status='preparing')
        if disabled:
            if health_cases(root) or path.exists() and not phase.get('disabled'):
                raise ValueError('不能将已经开始的 Health 阶段改为关闭')
            phase.update(disabled=True, status='completed', caseIds=[], duration_ms=0, generation_duration_ms=0, judgment_duration_ms=0, usage={}, completed_at=now())
            write(path, phase)
            stage_boundary(root, 'health_checks')
            return phase
        if complete:
            if phase.get('disabled'):
                stage_boundary(root, 'health_checks')
                return phase
            if not path.exists() or 'caseIds' not in phase:
                raise ValueError('尚未完整生成 Health，不能完成阶段')
            if set(phase['caseIds']) != {c['caseId'] for c in health_cases(root)}:
                raise ValueError('Health Case 集合与阶段清单不一致')
            return finish(root, phase)
        if not prompts:
            raise ValueError('需要锁定的 --prompts')
        # v2.2.148：config 退役（判定模型 = 平台当前模型，subagent 模式）——
        # 契约指纹只含 prompts；模型身份不再构成 Health 用例身份的一部分
        fingerprint = hashlib.sha256(Path(prompts).read_bytes()).hexdigest()
        if phase.get('configuration') and phase['configuration'] != fingerprint:
            raise ValueError('Health 阶段已锁定契约（prompts），不能中途切换')
        phase['configuration'] = fingerprint
        if phase.get('status') == 'completed':
            stage_boundary(root, 'health_checks')
            return phase
        write(path, phase)
        started = time.monotonic()
        sources, excluded = [], []
        for case in read_cases(root):
            folder = root/'cases'/case['caseId']
            receipt = read(folder/'execution-receipt.json')
            if receipt.get('status') in ('executed', 'completed') and (folder/'captures.json').is_file():
                sources.append(case['caseId'])
            else:
                excluded.append(dict(caseId=case['caseId'], reason=receipt.get('reason') or '没有有效采证，不生成 Health'))
        ids = prepare(root, sources, prompts)
        write_artifacts(root, refresh_index=True)
        phase.update(caseIds=ids, excludedSources=excluded, generation_duration_ms=round((time.monotonic()-started)*1000), status='prepared', updated_at=now())
        write(path, phase)
        # v2.2.148 两段式：生成止于 prepared。判定由当前 Agent 逐例经 subagent
        # 编排（ux_result_import --mark-judging → ux-judge --emit-jobs → 子 Agent
        # 答题 → --ingest-answers → --result 接入），失败项轻量复核；全部完成后
        # --complete 收口。此处给出待判定清单（result 缺席或未 completed）。
        pending = []
        for case in health_cases(root):
            folder = root/'cases'/case['caseId']
            if (folder/'result.json').is_file():
                result = read(folder/'result.json')
                if result.get('judgment_status') == 'completed':
                    continue  # Failed judgments await lightweight review, never call again just for review.
            pending.append(case['caseId'])
        phase['pending_judgment'] = pending
        phase['updated_at'] = now()
        write(path, phase)
        return phase
    except Exception as exc:
        if 'phase' in locals() and phase.get('status') != 'completed':
            phase.update(status='error', error=str(exc), updated_at=now(), usage=actual_usage(root))
            write(root/'health-phase.json', phase)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--run-dir', required=True)
    parser.add_argument('--prompts')
    parser.add_argument('--disabled', action='store_true', help='用户明确关闭 Health，记录零耗时阶段')
    parser.add_argument('--complete', action='store_true', help='判定与必要复核完成后重算完成状态及独立总耗时')
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.run_dir, args.prompts, args.complete, args.disabled), ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(2, str(exc)+'\n')

if __name__ == '__main__':
    main()
