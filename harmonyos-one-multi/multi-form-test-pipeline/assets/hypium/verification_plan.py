"""将 decisions.json 的 verification 确定性展开为独立断点检查目标。

v2.2.152 字段迁移：开发侧 decisions 将 verificationPlan（检查定义）与
verificationResults（结果跟踪）合并为单数组 verification——每条目在原定义
字段（form/check/checkId/routeId/orientation/foldState/断点与序列约束）基础上
增加 status/reason 状态对。展开只消费定义字段，status/reason 属开发侧结果
跟踪，不进入 targets。旧字段 verificationPlan 已退役：在场即报错（用户裁决
2026-10-28 方案 B——后续产物不再携带该字段，不做兼容读取）。
"""
import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import sys

if __package__:
    from .device_capabilities import DEFAULT_REGISTRY, form_breakpoints
    from .test_input import load_test_input
else:
    from device_capabilities import DEFAULT_REGISTRY, form_breakpoints
    from test_input import load_test_input

ORDER=('sm','md','lg','xl')


def explicit_breakpoints(row):
    if 'breakpoint' in row and 'breakpoints' in row:
        raise ValueError('不能同时填写 breakpoint 与 breakpoints')
    if 'breakpoint' not in row and 'breakpoints' not in row:
        return None
    value=row.get('breakpoints') if 'breakpoints' in row else row['breakpoint']
    points=[value] if isinstance(value,str) else value
    if not isinstance(points,list) or not points or any(not isinstance(p,str) or p not in ORDER for p in points):
        raise ValueError('指定断点必须为 sm/md/lg/xl 的非空值或列表')
    return [bp for bp in ORDER if bp in points]



def fallback_plans(issue):
    """无验证计划时，从形态范围及问题/修复描述构造检查，不预先判定通过。"""
    forms=issue.get('targetForms')
    if not isinstance(forms,list) or not forms or any(not isinstance(f,str) or f not in ('phone','foldable','tablet') for f in forms):
        raise ValueError(issue['issueId']+' 缺少有效 targetForms 测试范围')
    descriptions=[]
    for field,label in (('problem','原始问题'),('proposal','修复目标'),('expected_result','预期结果'),('expectedResult','预期结果')):
        value=issue.get(field)
        if value is None:
            continue
        if not isinstance(value,str):
            raise ValueError('回退检查的 '+field+' 必须为文本')
        if value.strip():
            descriptions.append(label+'：'+value.strip())
    if not descriptions:
        raise ValueError(issue['issueId']+' 缺少问题描述或修复目标，无法生成检查内容')
    check='根据以下原始要求检查修复是否正确，不预设通过。'+'；'.join(descriptions)
    shared={key:deepcopy(issue[key]) for key in ('breakpoint','breakpoints','orientation','foldState','deviceConstraint','entryTiming','sequenceId','sequenceOrder','verifyStates','routeId') if key in issue}
    return [dict(shared,form=form,check=check) for form in dict.fromkeys(forms)]


def expand(decisions, registry, issue_ids=None):
    issues=decisions.get('issues')
    if not isinstance(issues,list):
        raise ValueError('decisions.json 缺少 issues 数组')
    all_ids=[i.get('issueId') for i in issues]
    if any(not isinstance(i,str) or not i.strip() for i in all_ids) or len(set(all_ids))!=len(all_ids):
        raise ValueError('issueId 必须非空且唯一')
    selected=set(issue_ids or all_ids)
    if selected-set(all_ids):
        raise ValueError('未知 issueIds：'+', '.join(sorted(selected-set(all_ids))))
    output=[]
    for ii,issue in enumerate(issues):
        if issue['issueId'] not in selected:
            continue
        if 'verificationPlan' in issue:
            raise ValueError(issue['issueId']+' 含旧版 verificationPlan 字段（v2.2.152 起由 verification 取代）；条目结构兼容，可将该数组整体改名为 verification 迁移')
        plans=issue.get('verification')
        fallback=plans is None or plans==[]
        if fallback:
            plans=fallback_plans(issue)
        elif not isinstance(plans,list):
            raise ValueError(issue['issueId']+' verification 必须为数组；已填写但错误时不回退')
        targets=[]
        for pi,plan in enumerate(plans):
            if not isinstance(plan,dict):
                raise ValueError('verification 条目必须为对象')
            form=plan.get('form')
            scope=form_breakpoints(form,registry)
            check=plan.get('check')
            if not isinstance(check,str) or not check.strip():
                raise ValueError('verification.check 必须为非空检查内容')
            states=plan.get('verifyStates',[{}])
            if not isinstance(states,list) or not states or any(not isinstance(s,dict) for s in states):
                raise ValueError('verification.verifyStates 必须为非空对象列表')
            parent_points=explicit_breakpoints(plan)
            for si,state in enumerate(states):
                own_points=explicit_breakpoints(state)
                if parent_points is not None and own_points is not None and not set(own_points)<=set(parent_points):
                    raise ValueError('子状态断点超出 verification 指定范围')
                points=own_points if own_points is not None else parent_points
                settings={**plan,**state}
                if settings.get('sequenceId') and points is None:
                    raise ValueError('前后对比序列必须明确各状态断点，不能猜测序列展开')
                points=scope if points is None else points
                route=settings.get('routeId',issue.get('routeId',''))
                identity=dict(checkId=plan.get('checkId',''),check=check,routeId=route,page=issue.get('page',''))
                key=hashlib.sha256(json.dumps(identity,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
                source=(f'issues[{ii}].targetForms[{issue["targetForms"].index(form)}]' if fallback
                        else f'issues[{ii}].verification[{pi}]')
                if 'verifyStates' in plan and not fallback: source+=f'.verifyStates[{si}]'
                for bp in points:
                    target=dict(id=f'v{pi+1}-s{si+1}-{bp}',breakpoint=bp,source=source,
                                requirement=check,sourceForms=[form],checkKey=key)
                    for field in ('orientation','foldState','deviceConstraint','entryTiming','sequenceId','sequenceOrder'):
                        if field in settings:
                            target[field]=deepcopy(settings[field])
                    targets.append(target)
        output.append(dict(issueId=issue['issueId'],targets=targets,verifications=deepcopy(plans),verificationSource='targetForms' if fallback else 'verification',page=issue.get('page','')))
    return dict(schema='verification-coverage/v1',issues=output)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--decisions',type=Path)
    parser.add_argument('--registry',type=Path,default=DEFAULT_REGISTRY)
    parser.add_argument('--issue-ids',nargs='+')
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    try:
        # 测试侧契约（onemulti.test-input/v1）：run 内绑定输入在场且合法即生效，
        # 范围锁死为其 issueIds；缺失或不正确一律走根级 decisions 现状路，行为零变化。
        manifest,reason=load_test_input(args.output.parent)
        if manifest:
            if args.decisions is not None:
                print('已探测到 test-input.json：采用绑定范围与地址（忽略 --decisions）',file=sys.stderr)
            decisions_path,scope=manifest['decisions'],manifest['issueIds']
            if args.issue_ids:
                beyond=sorted(set(args.issue_ids)-set(scope))
                if beyond:
                    raise ValueError('issueIds 超出 test-input 绑定范围：'+', '.join(beyond))
                scope=list(dict.fromkeys(args.issue_ids))
        else:
            if reason:
                print('test-input.json 不正确，走现状路：'+reason,file=sys.stderr)
            if args.decisions is None:
                raise ValueError('未探测到有效的 test-input.json，且未提供 --decisions')
            decisions_path,scope=args.decisions,args.issue_ids
        decisions=json.loads(decisions_path.read_text(encoding='utf-8-sig'))
        registry=json.loads(args.registry.read_text(encoding='utf-8-sig'))
        result=expand(decisions,registry,scope)
        with args.output.open('x',encoding='utf-8') as stream:
            json.dump(result,stream,ensure_ascii=False,indent=2)
        print('断点检查目标：'+str(sum(len(i['targets']) for i in result['issues'])))
    except (OSError,ValueError,KeyError,TypeError) as exc:
        parser.exit(2,str(exc)+'\n')


if __name__=='__main__': main()
