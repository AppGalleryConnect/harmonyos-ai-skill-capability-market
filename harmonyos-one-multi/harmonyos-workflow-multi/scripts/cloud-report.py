#!/usr/bin/env python3
"""云测试结果报告生成器。

读取 `.onemulti/cloud-test/<taskGroupId>/` 下的接口数据，下载证据截图，
生成自包含的三节式 HTML 报告（测试总览 / 测试设备 / 问题明细）。

输入目录结构（由云测接入方写入）::

    <taskGroupId>/
    ├─ overview.json            测试结果总览
    ├─ problems.json            问题总览
    └─ detail-<taskId>.json     问题详情（每设备/子任务一个）

证据截图按问题总览 errorTask[].errorPositions 关联问题详情 screenshotUrls，
下载到 `<taskGroupId>/screenshots/pos-<position>.jpeg`；下载失败不阻断报告，
在页面中显示失效占位。

用法::

    python3 cloud-report.py <工程根>/.onemulti/cloud-test/<taskGroupId>/ [--output <html路径>]

输出默认 `<工程根>/.onemulti/output/cloud-test-report-<taskGroupId>.html`；
无法从输入路径上溯出 `.onemulti` 根时，回退输出到输入目录内。
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path


DOWNLOAD_TIMEOUT = 20
CATEGORY_NAMES = {24: "UX 测试"}


# ---------------------------------------------------------------------------
# 数据解析
# ---------------------------------------------------------------------------

def _load_json(path: Path) -> dict:
    try:
        with path.open("r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        raise SystemExit(f"[cloud-report] 无法读取 {path}: {exc}")


def _extract_payload(obj) -> dict | list | None:
    """从接口响应中提取业务数据，兼容裸数据与三种包装格式。

    解包优先级：
    1. 裸业务数据（接入方 downloadReport 直接 JSON.stringify 落盘，无 {code,msg} 外壳）→ 原样返回。
       判定条件：不含 code+data 配对，或 data 不是 dict/list，视为裸数据。
    2. 标准 {code, msg, data} 响应 → 返回 data。
    3. MCP structuredContent 包装 → 递归解包 structuredContent。
    4. MCP content[0].text 包装 → 解析 JSON 后递归解包。
    """
    if isinstance(obj, list):
        return obj
    if not isinstance(obj, dict):
        return None
    # 标准 {code, msg, data} 响应外壳：code 和 data 同时存在时取 data
    if "code" in obj and isinstance(obj.get("data"), (dict, list)):
        return obj["data"]
    # MCP structuredContent 包装
    result = obj.get("result")
    if isinstance(result, dict):
        structured = result.get("structuredContent")
        if isinstance(structured, dict):
            return _extract_payload(structured)
        content = result.get("content")
        if isinstance(content, list) and content and isinstance(content[0], dict):
            text = content[0].get("text")
            if isinstance(text, str):
                try:
                    return _extract_payload(json.loads(text))
                except json.JSONDecodeError:
                    return None
    # 裸业务数据：原样返回
    return obj


def load_task_group(task_dir: Path) -> dict:
    """读取并校验一个云测任务组目录，返回归一化数据。"""
    overview_path = task_dir / "overview.json"
    problems_path = task_dir / "problems.json"
    missing = [p.name for p in (overview_path, problems_path) if not p.exists()]
    detail_paths = sorted(task_dir.glob("detail-*.json"))
    if missing:
        raise SystemExit(
            f"[cloud-report] 目录缺少必要文件: {', '.join(missing)} (dir={task_dir})"
        )
    if not detail_paths:
        raise SystemExit(f"[cloud-report] 目录缺少 detail-*.json (dir={task_dir})")

    # overview: 裸 TestResultData（{categoryResults, analysisSummary}）或 {code,data} 外壳
    overview = _extract_payload(_load_json(overview_path)) or {}
    if not isinstance(overview, dict):
        overview = {}
    # problems: 裸 ProblemItem[] 数组或 {code,data} 外壳
    problems = _extract_payload(_load_json(problems_path)) or []
    if not isinstance(problems, list):
        problems = []

    details: dict[str, dict] = {}
    for path in detail_paths:
        task_id = path.stem[len("detail-"):]
        data = _extract_payload(_load_json(path)) or {}
        if not isinstance(data, dict):
            data = {}
        details[task_id] = data

    return {
        "taskGroupId": task_dir.name,
        "overview": overview,
        "problems": problems,
        "details": details,
    }


def _maybe_json(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (json.JSONDecodeError, TypeError):
            return None
    return value


def _collect_devices(overview: dict, details: dict[str, dict]) -> list[dict]:
    """设备以 detail 为准（每子任务一个，文件名即 taskId），overview 清单补充遗漏设备。"""
    devices = []
    seen_sn = set()
    for task_id, data in sorted(details.items()):
        info = dict(_maybe_json(data.get("deviceInfo")) or {})
        key = info.get("sn") or info.get("serialNumber") or info.get("displayName") or task_id
        if key in seen_sn:
            continue
        seen_sn.add(key)
        info["taskId"] = task_id
        devices.append(info)
    for info in ((overview.get("analysisSummary") or {}).get("deviceTestResult") or {}) \
            .get("completeDeviceModels") or []:
        key = info.get("sn") or info.get("serialNumber") or info.get("displayName")
        if key and key not in seen_sn:
            seen_sn.add(key)
            devices.append(dict(info))
    return devices


def _index_shots(details: dict[str, dict]) -> tuple[dict[str, dict[int, dict]], float | None]:
    """建立 taskId -> 截图位置索引，并取最长子任务耗时作为测试时长。"""
    shots_by_task: dict[str, dict[int, dict]] = {}
    duration = None
    for task_id, data in details.items():
        shots = _maybe_json(data.get("screenshotUrls")) or []
        shots_by_task[task_id] = {int(s.get("position", -1)): s for s in shots
                                  if isinstance(s, dict)}
        span = data.get("timeSpan")
        if isinstance(span, (int, float)) and (duration is None or span > duration):
            duration = span
    return shots_by_task, duration


def _collect_evidences(problems: list[dict],
                       shots_by_task: dict[str, dict[int, dict]]) -> list[dict]:
    """按问题出错位置关联详情截图，供后续下载与页面展示。"""
    evidences = []
    for problem in problems:
        for task in problem.get("errorTask") or []:
            task_id = str(task.get("taskId") or "")
            for pos in task.get("errorPositions") or []:
                shot = shots_by_task.get(task_id, {}).get(int(pos))
                if shot:
                    evidences.append({
                        "ruleNumber": problem.get("ruleNumber") or "",
                        "taskId": task_id,
                        "position": int(pos),
                        "url": shot.get("tempUrl") or "",
                        "packageName": shot.get("packageName") or "",
                    })
    return evidences


def normalize(task_dir: Path, group: dict) -> dict:
    """把接口数据整理为 HTML 渲染所需的结构。"""
    overview = group["overview"]
    details = group["details"]
    problems = group["problems"]
    shots_by_task, duration = _index_shots(details)
    return {
        "taskGroupId": group["taskGroupId"],
        "summary": (overview.get("analysisSummary") or {}).get("overallAnalysis") or {},
        "categoryResults": overview.get("categoryResults") or [],
        "devices": _collect_devices(overview, details),
        "problems": problems,
        "duration": duration,
        "evidences": _collect_evidences(problems, shots_by_task),
    }


# ---------------------------------------------------------------------------
# 截图下载
# ---------------------------------------------------------------------------

def download_evidences(task_dir: Path, data: dict) -> dict[int, str]:
    """下载证据截图到 screenshots/，返回 position -> 相对 task_dir 的文件名。"""
    shot_dir = task_dir / "screenshots"
    shot_dir.mkdir(parents=True, exist_ok=True)
    ok: dict[int, str] = {}
    for ev in data["evidences"]:
        pos = ev["position"]
        name = f"pos-{pos}.jpeg"
        dest = shot_dir / name
        if dest.exists() and dest.stat().st_size > 0:
            ok[pos] = name
            continue
        if not ev["url"]:
            continue
        try:
            req = urllib.request.Request(ev["url"], headers={"User-Agent": "cloud-report/1.0"})
            with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as resp, \
                    dest.open("wb") as fh:
                fh.write(resp.read())
            ok[pos] = name
        except (urllib.error.URLError, OSError, TimeoutError):
            if dest.exists() and dest.stat().st_size == 0:
                dest.unlink()
    return ok


# ---------------------------------------------------------------------------
# HTML 渲染
# ---------------------------------------------------------------------------

HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>云测试报告</title>
<style>
:root{--red:#e54545;--red-bg:#fdeeee;--green:#1fa96e;--green-bg:#e9f7f0;
--orange:#e6810c;--orange-bg:#fdf3e4;--blue:#2f6fed;--text:#24292f;
--muted:#6a737d;--line:#e8ecf0;--bg:#f5f7fa;--card:#fff}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif;background:var(--bg);color:var(--text);line-height:1.6}
.hero{background:linear-gradient(135deg,#1f3a8f 0%,#2f6fed 60%,#4f8ef7 100%);color:#fff;padding:36px 24px 30px}
.hero-inner{max-width:1080px;margin:0 auto}
.hero h1{font-size:26px;font-weight:700;letter-spacing:1px}
.hero .meta{margin-top:10px;font-size:13px;opacity:.92;display:flex;flex-wrap:wrap;gap:8px 18px}
.hero .verdict{display:inline-flex;align-items:center;gap:8px;background:#fff;color:var(--red);font-weight:700;font-size:15px;padding:5px 16px;border-radius:999px;margin-top:14px}
main{max-width:1080px;margin:0 auto;padding:24px 16px 48px}
section{margin-top:28px}
h2{font-size:19px;font-weight:700;display:flex;align-items:center;gap:10px;margin-bottom:14px}
h2 .no{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;background:var(--blue);color:#fff;font-size:14px}
h2 .sub{font-size:13px;color:var(--muted);font-weight:400}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;box-shadow:0 1px 3px rgba(16,24,40,.05)}
.stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;text-align:center}
.stat .num{font-size:30px;font-weight:800;line-height:1.2}
.stat .lab{font-size:13px;color:var(--muted);margin-top:4px}
.stat.pass .num{color:var(--green)}.stat.fail .num{color:var(--red)}.stat.warn .num{color:var(--orange)}
.passbar{height:10px;background:var(--red-bg);border-radius:6px;overflow:hidden;margin-top:14px}
.passbar>span{display:block;height:100%;background:var(--green);border-radius:6px}
.passbar-lab{font-size:12px;color:var(--muted);margin-top:6px;text-align:right}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{padding:9px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{color:var(--muted);font-weight:600;white-space:nowrap;width:130px;background:#fafbfc}
tr:last-child td{border-bottom:none}
.badge{display:inline-block;font-size:12px;font-weight:600;border-radius:6px;padding:2px 10px}
.badge.red{background:var(--red-bg);color:var(--red)}.badge.green{background:var(--green-bg);color:var(--green)}
.badge.blue{background:#eaf1fe;color:var(--blue)}.badge.gray{background:#f0f2f5;color:var(--muted)}
.issue{border-left:4px solid var(--red)}
.dev-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}
.dev-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;box-shadow:0 1px 3px rgba(16,24,40,.05)}
.dev-card .head{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:6px}
.dev-card .head .name{font-size:16px;font-weight:700}
.dev-card .head .model{font-size:12px;color:var(--muted)}
.dev-kv{display:flex;font-size:13px;padding:6px 0}
.dev-kv .k{width:90px;color:var(--muted);flex-shrink:0}
.dev-kv .v{color:var(--text);word-break:break-all}
.issue-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px}
.issue-head .title{font-size:16px;font-weight:700}
.ruledesc{font-size:14px;color:#444;background:#fafbfc;border:1px solid var(--line);border-radius:8px;padding:12px 14px;white-space:pre-wrap;margin:10px 0}
.evi-grid{display:flex;flex-wrap:wrap;align-items:flex-start;gap:14px;margin-top:8px}
.evi{display:inline-block;vertical-align:top}
.evi img{display:block;max-width:100%;height:auto;border:1px solid var(--line);border-radius:10px;background:#f0f2f5}
.evi .cap{font-size:11px;color:var(--muted);margin-top:4px;word-break:break-all}
.evi .broken{width:170px;min-height:180px;border:1px dashed #d0a02a;border-radius:10px;background:var(--orange-bg);color:#8a5a10;font-size:12px;display:flex;align-items:center;justify-content:center;text-align:center;padding:8px}
</style>
</head>
<body>
<header class="hero">
  <div class="hero-inner">
    <h1>云测试报告</h1>
    <div class="meta" id="heroMeta"></div>
    <div id="heroVerdict"></div>
  </div>
</header>
<main>
  <section>
    <h2><span class="no">1</span>测试总览</h2>
    <div class="stat-grid" id="statGrid"></div>
    <div class="card" style="margin-top:14px">
      <div class="passbar" id="passBar"></div>
      <div class="passbar-lab" id="passBarLab"></div>
      <table style="margin-top:14px" id="catTable"></table>
    </div>
  </section>
  <section>
    <h2><span class="no">2</span>测试设备</h2>
    <div class="dev-grid" id="devGrid"></div>
  </section>
  <section>
    <h2><span class="no">3</span>问题明细 <span class="sub" id="issueSub"></span></h2>
    <div id="issueList"></div>
  </section>
</main>
<script>
const DATA = __DATA__;
const $ = s => document.querySelector(s);
const CAT = {24:'UX 测试'};
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDur = s => {s=+s||0;const h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=Math.floor(s%60);return (h?h+'小时':'')+m+'分'+sec+'秒';};

// 证据截图按比例展示：宽高中较小的一边固定为 EVI_MIN，较大的一边等比缩放，
// 竖屏长截图与横屏截图都不再被强行压成同一宽度
const EVI_MIN = 200;
function fitEvi(img){
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if(!nw || !nh) return;
  if(nw <= nh){
    // 竖图：宽为较小边，固定宽度，高度等比
    img.style.width = EVI_MIN+'px';
    img.style.height = (EVI_MIN*nh/nw).toFixed(1)+'px';
  } else {
    // 横图：高为较小边，固定高度，宽度等比
    img.style.height = EVI_MIN+'px';
    img.style.width = (EVI_MIN*nw/nh).toFixed(1)+'px';
  }
}

(function(){
  const d=DATA, o=d.summary;
  const fail=(o.failedCategories||[]).length>0;
  const meta=[];
  if(d.appLabel) meta.push('<span>被测应用：'+esc(d.appLabel)+'</span>');
  meta.push('<span>测试类型：'+esc(CAT[d.taskCategory]||d.taskCategory||'-')+'</span>');
  meta.push('<span>测试时长：'+fmtDur(d.duration)+'</span>');
  meta.push('<span>报告生成：'+esc(d.generatedAt)+'</span>');
  $('#heroMeta').innerHTML=meta.join('');
  $('#heroVerdict').innerHTML=fail?'<div class="verdict">&#9888; 测试未通过</div>'
    :'<div class="verdict" style="color:#1fa96e">&#10003; 测试通过</div>';
})();

(function(){
  const o=DATA.summary;
  const r=(DATA.categoryResults||[])[0]?DATA.categoryResults[0].ruleInfo||{}:{};
  const total=o.totalRuleNum||0;
  const pass=(r.passedErrorCount||0)+(r.passedWarningCount||0);
  // 未通过只统计错误级规则；警告级规则单列，两者不混算
  const fail=r.failedErrorCount||0;
  const warn=r.failedWarningCount!=null?r.failedWarningCount:(o.waringRuleNum||0);
  const pct=total?Math.round(pass/total*100):0;
  const stat=(n,lab,cls)=>'<div class="stat '+cls+'"><div class="num">'+n+'</div><div class="lab">'+lab+'</div></div>';
  $('#statGrid').innerHTML=stat(total,'检测规则总数','')+stat(pass,'通过','pass')+
    stat(fail,'未通过','fail')+stat(warn,'警告','warn')+
    stat(o.deviceNum||(DATA.devices||[]).length,'测试设备数','');
  $('#passBar').innerHTML='<span style="width:'+pct+'%"></span>';
  $('#passBarLab').textContent='规则通过率 '+pct+'%（'+pass+'/'+total+'）';
  $('#catTable').innerHTML=(DATA.categoryResults||[]).map(c=>{
    const i=c.ruleInfo||{};
    const cTotal=(i.totalErrorCount||0)+(i.totalWarningCount||0)+(i.totalUnexecutedCount||0);
    return '<tr><th>'+esc(CAT[c.category]||c.category)+'</th><td>'+
      (c.executeStatus===3?'<span class="badge green">已完成</span>':'<span class="badge gray">状态 '+c.executeStatus+'</span>')+
      ' 规则 '+cTotal+' 条，通过 '+((i.passedErrorCount||0)+(i.passedWarningCount||0))+
      ' 条，未通过 '+(i.failedErrorCount||0)+' 条，警告 '+(i.failedWarningCount||0)+' 条'+
      ((i.totalUnexecutedCount||0)?'，未执行 '+i.totalUnexecutedCount+' 条':'')+'</td></tr>';
  }).join('');
})();

(function(){
  const kv=(k,v)=>'<div class="dev-kv"><span class="k">'+k+'</span><span class="v">'+esc(v||'-')+'</span></div>';
  $('#devGrid').innerHTML=(DATA.devices||[]).map(d=>{
    const osMain=((d.sysType||'')+' '+(d.sysVersion||'')).trim();
    const osOhos=d.openHarmonyVersion?('OpenHarmony '+d.openHarmonyVersion):'';
    const os=[osMain,osOhos].filter(Boolean).join(' · ');
    return '<div class="dev-card"><div class="head"><span class="name">'+esc(d.displayName||d.typeAlias||'-')+'</span>'+
      '<span class="badge '+(d.deviceForm==='PHYSICAL'?'blue':'gray')+'">'+(d.deviceForm==='PHYSICAL'?'真机':'模拟器')+'</span>'+
      '<span class="model">'+esc(d.model||'')+'</span></div>'+
      kv('子任务ID',d.taskId)+kv('操作系统',os)+kv('API Level',d.apiName)+kv('屏幕分辨率',d.resolution)+
      kv('CPU 架构',d.cpuAbi)+kv('系统版本号',d.version)+kv('序列号 (SN)',d.sn||d.serialNumber)+'</div>';
  }).join('');
})();

(function(){
  const ps=DATA.problems||[];
  $('#issueSub').textContent='共发现 '+ps.length+' 个未通过项';
  $('#issueList').innerHTML=ps.map(p=>{
    const tasks=(p.errorTask||[]).map(t=>{
      const dev=t.deviceInfo||{};
      const positions=(t.errorPositions||[]);
      const evis=positions.map(pos=>{
        const e=(DATA.evidenceShots||[]).find(x=>x.ruleNumber===p.ruleNumber&&x.position===pos);
        if(e&&e.file){
          return '<div class="evi"><a href="'+esc(e.relPath)+'" target="_blank"><img loading="lazy" src="'+
            esc(e.relPath)+'" onload="fitEvi(this)"'+
            ' onerror="this.outerHTML=\'<div class=broken>本地截图加载失败</div>\'"></a>'+
            '<div class="cap">#'+pos+' '+esc(e.packageName||'')+'</div></div>';
        }
        return '<div class="evi"><div class="broken">证据截图未下载<br>（位置 #'+pos+'）</div><div class="cap">#'+pos+'</div></div>';
      }).join('');
      return '<div style="margin-top:10px;font-size:13px;color:#555">'+
        '<div>发生设备：'+esc(dev.displayName||'-')+'（'+esc(dev.model||'')+' / '+esc(dev.sysType||'')+' '+esc(dev.sysVersion||'')+'）</div>'+
        '<div>出错位置（截图序号）：'+esc(positions.join('、')||'-')+'</div>'+
        (evis?'<div class="evi-grid">'+evis+'</div>':'')+'</div>';
    }).join('');
    return '<div class="card issue" style="margin-bottom:16px">'+
      '<div class="issue-head"><span class="badge red">未通过</span>'+
      '<span class="badge blue">'+esc(p.useCaseCn||p.useCase||'')+'</span>'+
      '<span class="title">规则 '+esc(p.ruleNumber)+'</span>'+
      '<span class="badge gray">出现 '+p.count+' 次</span></div>'+
      '<div class="ruledesc">'+esc(p.ruleDesc)+'</div>'+
      '<div style="font-size:13px">改善建议：请对照'+
      '<a href="'+esc(p.ruleUrl)+'" target="_blank" style="color:var(--blue)">华为官方 UX 规范（规则 '+esc(p.ruleNumber)+'）</a>进行适配整改。</div>'+
      tasks+'</div>';
  }).join('');
})();
</script>
</body>
</html>
"""


def build_report(task_dir: Path, data: dict, shots: dict[int, str], out_path: Path,
                 app_label: str) -> None:
    payload = {
        "taskGroupId": data["taskGroupId"],
        "appLabel": app_label,
        "generatedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "taskCategory": (data["categoryResults"][0].get("category")
                         if data["categoryResults"] else None),
        "summary": data["summary"],
        "categoryResults": data["categoryResults"],
        "devices": data["devices"],
        "problems": data["problems"],
        "duration": data["duration"],
        "evidenceShots": [],
    }
    # 相对路径：HTML 在 output/ 下，截图在 cloud-test/<id>/screenshots/
    try:
        prefix = Path(os.path.relpath(task_dir, out_path.parent)).as_posix() + "/"
    except ValueError:
        prefix = ""
    for ev in data["evidences"]:
        file = shots.get(ev["position"])
        payload["evidenceShots"].append({
            "ruleNumber": ev["ruleNumber"],
            "position": ev["position"],
            "packageName": ev["packageName"],
            "file": file,
            "relPath": (f"{prefix}screenshots/{file}" if file else None),
        })
    html = (HTML_TEMPLATE
            .replace("__TASK_GROUP__", str(data["taskGroupId"]))
            .replace("__DATA__", json.dumps(payload, ensure_ascii=False)))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as fh:
        fh.write(html)


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------

def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="云测试结果 HTML 报告生成器")
    parser.add_argument("task_dir", help="云测任务组目录 <工程>/.onemulti/cloud-test/<taskGroupId>/")
    parser.add_argument("--output", default=None, help="输出 HTML 路径（默认 output/cloud-test-report-<id>.html）")
    parser.add_argument("--app", default="", help="被测应用名（仅用于展示；缺省不显示该字段）")
    args = parser.parse_args()

    task_dir = Path(args.task_dir).resolve()
    if not task_dir.is_dir():
        raise SystemExit(f"[cloud-report] 目录不存在: {task_dir}")

    group = load_task_group(task_dir)
    data = normalize(task_dir, group)

    shots = download_evidences(task_dir, data)
    failed = len(data["evidences"]) - len({e["position"] for e in data["evidences"]} & set(shots))

    if args.output:
        out_path = Path(args.output).resolve()
    else:
        om_root = task_dir.parent.parent if task_dir.parent.name == "cloud-test" else None
        if om_root is not None and om_root.name == ".onemulti":
            out_path = om_root / "output" / f"cloud-test-report-{task_dir.name}.html"
        else:
            out_path = task_dir / f"cloud-test-report-{task_dir.name}.html"

    app_label = args.app

    build_report(task_dir, data, shots, out_path, app_label)
    print(f"[cloud-report] 报告已生成: {out_path}")
    print(f"[cloud-report] 证据截图: 成功 {len(shots)} 张，失败/缺失 {failed} 张（目录 {task_dir / 'screenshots'}）")


if __name__ == "__main__":
    try:
        main()
    except SystemExit as exc:
        if str(exc).startswith("[cloud-report]"):
            print(exc, file=sys.stderr)
            sys.exit(2)
        raise
