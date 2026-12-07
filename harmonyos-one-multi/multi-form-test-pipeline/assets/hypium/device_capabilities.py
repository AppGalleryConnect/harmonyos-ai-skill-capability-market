"""只读设备身份，按精确型号表输出兼容 coverage-devices.json 的断点能力。"""
import argparse
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess

DEFAULT_REGISTRY = Path(__file__).resolve().parents[2] / 'references/device-registry.json'


def command(args):
    result = subprocess.run(['hdc', *args], capture_output=True, text=True,
                            encoding='utf-8', errors='replace', timeout=15)
    if result.returncode:
        raise ValueError('HDC 命令失败：' + result.stderr.strip())
    return result.stdout.strip()


def connected_devices():
    out = command(['list', 'targets'])
    return list(dict.fromkeys(s for s in re.split(r'[\s,]+', re.sub(r'\[[^]]*\]', '', out))
                             if s and s != 'Empty'))


def read_identity(sn):
    return {key: command(['-t', sn, 'shell', 'param', 'get', field]) for key, field in (
        ('product', 'const.product.name'), ('model', 'const.product.model'))}


def normalized(value):
    return ' '.join(value.split()).casefold()


def resolve(sn, identity, registry):
    """只接受表中产品名或硬件型号的精确匹配；当前窗口不影响全部能力。"""
    records = registry['breakpoint_models']
    names = [k for k in records if normalized(k) == normalized(identity['product'])]
    models = [k for k, v in records.items() if identity['model'] and
              normalized(identity['model']) in [normalized(m) for m in v.get('productModels', [])]]
    matches = set(names + models)
    device = dict(sn=sn, **identity, profileMatched=False, states=[])
    if len(matches) != 1:
        device.update(status='identity_conflict' if matches else 'unmatched',
                      reason='产品名与硬件型号冲突或表项不唯一' if matches else '设备表没有精确匹配；不猜测断点')
        return device
    key = matches.pop(); profile = records[key]
    device.update(profileMatched=True, status='matched', profileKey=key,
                  matchBasis='product-name' if names else 'product-model',
                  deviceType=profile['deviceType'], form=profile['deviceType'])
    if profile['deviceType'] not in ('phone', 'foldable', 'tablet'):
        raise ValueError('设备表 deviceType 必须是 phone/foldable/tablet')
    if profile.get('foldFamily'):
        device['foldFamily'] = profile['foldFamily']
    device['controlConfig'] = deepcopy(profile.get('foldControl', {}))
    for bp, entries in profile['breakpoints'].items():
        if bp not in ('sm','md','lg','xl') or not entries:
            raise ValueError('设备表断点无效：' + key)
        for entry in entries:
            if entry.get('orientation') not in ('portrait','landscape') or set(entry)-{'foldState','orientation'}:
                raise ValueError('设备表进入参数无效：' + key)
            if entry.get('foldState') not in (None,'folded','expanded','full','half'):
                raise ValueError('设备表折叠参数无效：' + key)
            device['states'].append(dict(breakpoint=bp, **entry, basis='device-registry.json#breakpoint_models/' + key,
                                         verification='candidate'))
    return device


def probe(serials, registry, reader=read_identity):
    devices=[]
    for sn in dict.fromkeys(serials):
        try:
            devices.append(resolve(sn, reader(sn), registry))
        except (OSError, subprocess.TimeoutExpired, ValueError) as exc:
            devices.append(dict(sn=sn, status='probe_failed', profileMatched=False, states=[], reason=str(exc)))
    return dict(schema='coverage-devices/v1', observedAt=datetime.now(timezone.utc).isoformat(),
                mode='read-only-capabilities', devices=devices)




def form_breakpoints(form, registry):
    """设备形态对应的完整断点范围，探测分配与 verification 展开共用。"""
    if form not in ('phone','foldable','tablet'):
        raise ValueError('form 必须为 phone/foldable/tablet')
    points=set(registry['breakpoint_form_scope'][form])
    for model in registry['breakpoint_models'].values():
        if model['deviceType']==form:
            points.update(model['breakpoints'])
    if points-{'sm','md','lg','xl'} or not points:
        raise ValueError('设备表形态断点无效：'+form)
    return [bp for bp in ('sm','md','lg','xl') if bp in points]


def preferred_devices(devices):
    """共用断点进入方式优先级；只返回精确匹配的设备，不修改原探测资料。"""
    matched=deepcopy([d for d in devices if d.get('profileMatched')])
    # MD 优先双屏竖屏，LG 优先全面板横屏；其余保留表中的候选顺序。
    for device in matched:
        device['states'].sort(key=lambda state: (0 if state['breakpoint']=='md' and state.get('orientation')=='portrait' and state.get('foldState')=='expanded' else 1 if state['breakpoint']=='md' and state.get('orientation')=='portrait' else 0 if state['breakpoint']=='lg' and state.get('orientation')=='landscape' else 2))
    return matched


def allocate_forms(forms, devices, registry, covered=()):
    """形态限定所需断点，不强制实际设备类型；复用确定性覆盖分配算法。"""
    if __package__:
        from .issue_coverage import allocate
    else:
        from issue_coverage import allocate
    forms=list(dict.fromkeys(forms))
    if not forms or set(forms)-{'phone','foldable','tablet'}:
        raise ValueError('forms 必须为 phone/foldable/tablet')
    sources={bp:[] for bp in ('sm','md','lg','xl')}
    for form in forms:
        for bp in form_breakpoints(form,registry):
            sources[bp].append(form)
    required=[bp for bp in sources if sources[bp]]
    if set(covered)-set(sources):
        raise ValueError('已覆盖断点无效')
    completed=[bp for bp in required if bp in covered]
    targets=[dict(id=bp,breakpoint=bp,source='device-registry.json#breakpoint_form_scope',
                  sourceForms=sources[bp],requirement='验证 '+bp+' 断点') for bp in required if bp not in completed]
    if not required:
        raise ValueError('设备表没有所选形态的断点定义')
    if not targets:
        return dict(requestedForms=forms,requiredBreakpoints=required,alreadyCoveredBreakpoints=completed,assignments=[],unavailable=[])
    matched=preferred_devices(devices)
    plan=allocate([dict(issueId='FORM-COVERAGE',targets=targets)],matched)
    assignments=[]
    by_sn={d['sn']:d for d in matched}
    for assignment in plan['assignments']:
        device=by_sn[assignment['device_sn']]
        state=assignment['states'][0]['deviceState']
        bp=state['breakpoint']
        candidates=[{k:s[k] for k in ('foldState','orientation') if k in s}
                    for s in device['states'] if s['breakpoint']==bp]
        assignments.append(dict(breakpoint=bp,sourceForms=sources[bp],device_sn=device['sn'],
                                deviceType=device['deviceType'],product=device['product'],
                                foldFamily=device.get('foldFamily'),entry=candidates[0],
                                entryCandidates=candidates,basis=state['basis'],verification='candidate'))
    return dict(requestedForms=forms,requiredBreakpoints=required,alreadyCoveredBreakpoints=completed,assignments=assignments,
                unavailable=[dict(breakpoint=r['target']['breakpoint'],sourceForms=r['target']['sourceForms'],
                                  reason=r['reason']) for r in plan['unavailable']])


def runtime_registry(registry, devices):
    result=deepcopy(registry)
    for device in devices:
        if device.get('profileMatched') and device.get('controlConfig'):
            result.setdefault('fold_control',{}).setdefault('per_device',{}).setdefault(device['sn'],{}).update(deepcopy(device['controlConfig']))
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sn', nargs='+', help='仅探测指定在线设备；任务内必须传授权 SN')
    parser.add_argument('--forms', nargs='+', choices=('phone','foldable','tablet'), help='按所选形态的断点需求分配在线设备（不强制实际设备类型）')
    parser.add_argument('--covered-breakpoints', nargs='+', choices=('sm','md','lg','xl'), default=[], help='调用方确认已验证的断点；本次仅分配新增断点，需与 --forms 一起使用')
    parser.add_argument('--registry', type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument('--output', type=Path)
    args=parser.parse_args()
    try:
        if args.covered_breakpoints and not args.forms:
            raise ValueError('--covered-breakpoints 需要与 --forms 一起使用')
        registry=json.loads(args.registry.read_text(encoding='utf-8-sig'))
        connected=connected_devices()
        requested=list(dict.fromkeys(args.sn or connected))
        if not requested: raise ValueError('没有已连接设备')
        if set(requested)-set(connected): raise ValueError('指定设备不在线：'+', '.join(sorted(set(requested)-set(connected))))
        result=probe(requested,registry)
        if args.forms:
            result['allocation']=allocate_forms(args.forms,result['devices'],registry,args.covered_breakpoints)
        if args.output:
            args.output.parent.mkdir(parents=True,exist_ok=True)
            runtime=args.output.with_name(args.output.stem+'-registry.json')
            if runtime.resolve()==args.registry.resolve() or args.output.resolve()==args.registry.resolve():
                raise ValueError('输出不能覆盖源设备表')
            runtime.write_text(json.dumps(runtime_registry(registry,result['devices']),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
            result['deviceRegistryPath']=str(runtime.resolve())
            args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(result,ensure_ascii=False,indent=2))
    except (OSError,ValueError,KeyError,subprocess.TimeoutExpired) as exc:
        parser.exit(2,str(exc)+'\n')


if __name__=='__main__': main()
