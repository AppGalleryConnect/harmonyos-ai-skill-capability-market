# -*- coding: utf-8 -*-
"""app_meta.py —— 阶段3 应用元数据发现 + 依赖感知安装 + 装后即验（v2.2.33）

问题背景（v2.2.33 实证回灌）：
1. 入口 ability 并非都是 EntryAbility（EvalWeather/EvalExercise products/phone 的
   mainElement=PhoneAbility 实证）——执行链此前 4 处默认/硬编码 EntryAbility（hypium_lib
   构造默认值、init_device 兜底、script_template 占位符无来源指引、stage3 装后即验），
   非 EntryAbility 应用 aa start 必失败，且修复循环诊断清单无此项，4 轮烧完标 error。
2. 多产物工程（EvalMallSvc：entry HAP + business_home/business_mine 两个 HSP 共享包）
   单装 entry HAP 时 BMS 包内依赖校验不过——安装失败。此前流程只有
   `hdc install -r <signed.hap>` 单 HAP 口径。

职责（单一事实源，对齐 device_gate.py 模式；生成脚本/模板的 app_package+app_ability
一律从本脚本产出的 app-meta.json 取，不默认 EntryAbility）：
- 发现（--project-root）：AppScope/app.json5（bundleName/bundleType）+
  build-profile.json5 modules → 各模块 module.json5（type/mainElement/installationFree）
  → 入口 ability 名（mainElement，兜底 abilities[0].name）+ 可安装产物
  （*-signed.hap / *-signed.hsp）→ 落盘 app-meta.json
- 安装（--sn）：无条件重装（v2.2.52 回退 v2.2.41 已装跳过预检——bundle 名命中即
  跳过与阶段 3 步骤 3 ID 补齐重建后的重装冲突，新 ID 永不上设备）。安装本体依赖感知——多产物或
  bundleType=atomicService → 全部产物推送设备临时目录 + `bm install -p <dir>`（BMS
  按包内依赖整体安装）；单 HAP 普通应用保持 `hdc install -r` 原口径；
  `--dep <产物路径或目录>` 可重复指定跨包依赖（先装依赖）
- 装后即验（--sn）：`bm dump -n <bundle>` 提取设备侧真实 ability 集 →
  `aa start -a <工程侧发现名> -b <bundle>`；失败且设备侧存在其他 ability → 用设备侧
  mainAbility 改名重试一次（区分「工程侧读错/顶包」与「真起不来」），仍失败打印复位
  处方（uninstall + install）；成功打印 APP_META_OK / 失败 APP_META_FAIL（执行器可
  机械消费退出码）
- 安装回执（v2.2.63，run-20261008-191002 事故回灌）：安装成功把全部产物
  sha256 + 时间戳落 app-meta.json 的 install_receipt——「源码修改重建了产物但
  没重装 / 装的还是旧包」从此有机械对账面：`--check-receipt` 随时校验
  「磁盘当前产物 == 装上设备那份」；源码有修改时执行前可先查回执

用法：
  python app_meta.py --project-root <工程根>            # 仅发现，写 app-meta.json
  python app_meta.py --project-root <工程根> --sn <SN>  # 发现 + 安装 + 装后即验（成功落 install_receipt）
  python app_meta.py --project-root <根> --sn <SN> --dep <依赖hap/hsp/目录> [--dep ...]
  python app_meta.py --project-root <根> --sn <SN> --verify-only   # 已装，只验
  python app_meta.py --project-root <根> --sn <SN> --install-only  # 装，不验（冒烟自验可关）
                                                          # --mode auto|dir|single 可强制安装口径
  python app_meta.py --check-receipt [--out app-meta.json]  # 回执对账：磁盘产物 vs 装机回执
                                                          # （--project-root 此模式可省）

退出码：0=全链路成功；1=失败（打印 APP_META_FAIL: <reason>）。
"""

import argparse
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
import time

# GBK 控制台自愈（v2.2.22 D2 同源）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

_DEFAULT_OUT = "app-meta.json"


# ---------------------------------------------------------------- JSON5 容错解析

# 字符串字面量整体匹配（单/双引号，含转义）——先保护字符串再剥注释，
# 防 "https://..." 内的 // 被当注释误剥（EvalMallSvc module.json5 实证）
_STR_RE = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', re.S)


def load_json5(path):
    """读 JSON5：字符串保护分段剥注释/尾逗号，控制字符转空格，再 json.loads。"""
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read()
    except OSError:
        return None
    parts, pos = [], 0
    for m in _STR_RE.finditer(txt):
        parts.append((False, txt[pos:m.start()]))
        parts.append((True, m.group(0)))
        pos = m.end()
    parts.append((False, txt[pos:]))
    out = []
    for is_str, seg in parts:
        if is_str:
            out.append(seg)
            continue
        seg = re.sub(r"/\*.*?\*/", "", seg, flags=re.S)
        seg = re.sub(r"//[^\n]*", "", seg)
        seg = re.sub(r",(\s*[}\]])", r"\1", seg)
        out.append(seg)
    txt = "".join(out)
    # JSON5 允许字符串内裸控制字符（严格 JSON 拒绝）——替换为空格再解析
    txt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", txt)
    try:
        return json.loads(txt)
    except json.JSONDecodeError as e:
        print(f"  [warn] JSON5 解析失败 {path}: {e}")
        return None


# ---------------------------------------------------------------- 工程侧发现

def discover(project_root):
    """解析工程 → 元数据 dict。不猜：每字段都有来源，读不到标 None/空并告警。"""
    root = os.path.abspath(project_root)
    app_cfg = load_json5(os.path.join(root, "AppScope", "app.json5")) or {}
    app = app_cfg.get("app", {})
    package = app.get("bundleName")
    bundle_type = app.get("bundleType", "app")  # app / atomicService
    if not package:
        print("APP_META_FAIL: AppScope/app.json5 无 bundleName")
        return None

    bp = load_json5(os.path.join(root, "build-profile.json5")) or {}
    modules = []
    for m in bp.get("modules", []):
        src = m.get("srcPath")
        if not src:
            continue
        mpath = os.path.normpath(os.path.join(root, src))
        mj = load_json5(os.path.join(mpath, "src", "main", "module.json5")) or {}
        mod = mj.get("module", {})
        # 产物：签名 hap/hsp（多 product/多 target 都收；unsigned 不装）
        arts = sorted(
            glob.glob(os.path.join(mpath, "build", "*", "outputs", "*", "*-signed.hap"))
            + glob.glob(os.path.join(mpath, "build", "*", "outputs", "*", "*-signed.hsp"))
        )
        abilities = [a.get("name") for a in mod.get("abilities", []) if a.get("name")]
        # v2.2.54 旋转先验：ability 级 orientation 声明（portrait*/landscape*=锁向，
        # auto_*/unspecified=随系统）——仅报告语境与人工复核用，不做执行/生成门禁
        # （manifest 可被运行时 setPreferredOrientation 按页覆盖；运行时真值=
        # try_rotate 分型 rotation_locked_by_app + hypium_lib run 级旋转锁记忆）
        ori_map = {a.get("name"): a.get("orientation")
                   for a in mod.get("abilities", [])
                   if isinstance(a, dict) and a.get("name")}
        modules.append({
            "name": mod.get("name") or m.get("name"),
            "path": mpath,
            "type": mod.get("type", ""),            # entry / feature / shared / har
            "mainElement": mod.get("mainElement"),
            "installationFree": bool(mod.get("installationFree", False)),
            "abilities": abilities,
            "orientations": ori_map,
            "artifacts": arts,
        })

    entry_mods = [m for m in modules if m["type"] == "entry"]
    if not entry_mods:
        print("APP_META_FAIL: build-profile.json5 无 type=entry 模块")
        return None
    entry = entry_mods[0]
    ability = entry.get("mainElement") or (entry.get("abilities") or [None])[0]
    if not ability:
        print(f"APP_META_FAIL: 入口模块 {entry['path']} 无 mainElement/abilities")
        return None
    if entry.get("mainElement") not in (entry.get("abilities") or []) and entry.get("abilities"):
        print(f"  [warn] mainElement={ability} 不在 abilities 声明集 {entry['abilities']}——以 module.json5 实文为准")
    # v2.2.54 旋转先验：入口 ability 的 orientation 声明（None=未声明，随系统/运行时）
    ori_declared = (entry.get("orientations") or {}).get(ability)
    if ori_declared and not str(ori_declared).startswith("auto") \
            and ori_declared != "unspecified":
        print(f"  [info] 入口 ability 声明 orientation={ori_declared}（锁向先验——"
              f"横竖旋转类用例大概率 rotation_locked_by_app；仅提示，不做门禁）")

    artifacts = [a for m in modules for a in m["artifacts"]]
    if not artifacts:
        print(f"APP_META_FAIL: 全工程无 *-signed.hap/.hsp 构建产物（先 hvigorw assembleHap 或 DevEco 构建）")
        return None
    missing = [m["path"] for m in modules
               if m["type"] in ("entry", "feature", "shared") and not m["artifacts"]]
    if missing:
        print(f"  [warn] 以下 HAP/HSP/HSP 类模块无签名产物，装出的包可能缺依赖页：{missing}")

    install_mode = "dir" if (len(artifacts) > 1 or bundle_type == "atomicService") else "single"
    meta = {
        "package": package,
        "bundle_type": bundle_type,
        "ability": ability,
        "ability_source": f"entry module.json5 mainElement（{entry['path']}）",
        "orientation_declared": ori_declared,
        "entry_module": entry["path"],
        "modules": modules,
        "artifacts": artifacts,
        "install_mode": install_mode,
        "dependencies": [],
        "device_verify": None,
    }
    return meta


# ---------------------------------------------------------------- 设备侧执行

def _hdc(sn, *args, shell=False):
    """跑 hdc；shell=True 时 args 合并为一条 shell 命令（bm install -p 等需要）。"""
    cmd = ["hdc", "-t", sn]
    if shell:
        cmd += ["shell", " ".join(args)]
    else:
        cmd += list(args)
    r = subprocess.run(cmd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    out = (r.stdout or "") + (r.stderr or "")
    return r.returncode, out.strip()


def _push(sn, local, remote_dir):
    rc, out = _hdc(sn, "file", "send", local, remote_dir)
    if rc != 0 or "fail" in out.lower():
        print(f"  [push 失败] {local} -> {remote_dir}: {out}")
        return False
    return True


def _push_dir(sn, files, rdir):
    """清目录 → mkdir -p → 逐文件推送 → ls 校验齐全。

    实证（EvalMallSvc 真机）：hdc file send 目标目录不存在时不报 fail，
    会把远端路径静默落成单文件——push 输出不可靠，必须 ls 终验。
    """
    _hdc(sn, f"rm -rf {rdir}", shell=True)
    _hdc(sn, f"mkdir -p {rdir}", shell=True)
    for f in files:
        if not _push(sn, f, rdir):
            return False
    names = {os.path.basename(f) for f in files}
    _, lsout = _hdc(sn, f"ls {rdir}", shell=True)
    missing = names - {n for n in names if n in lsout}
    if missing:
        print(f"  [push 终验失败] {rdir} 缺文件: {sorted(missing)}")
        return False
    return True


def _collect_dep_files(dep):
    """--dep 参数归一化为文件清单：单文件直取；目录取其中全部 hap/hsp/app。"""
    dep = os.path.abspath(dep)
    if os.path.isfile(dep):
        return [dep]
    return sorted(
        glob.glob(os.path.join(dep, "*.hap")) + glob.glob(os.path.join(dep, "*.hsp"))
        + glob.glob(os.path.join(dep, "*.app"))
    )


def install(sn, meta, dep_paths=(), mode=None, verify_after=True):
    """依赖感知安装（无条件重装口径，v2.2.52 回退 v2.2.41 已装跳过预检——跳过预检
    致阶段 3 步骤 3 ID 补齐重建后的重装被静默跳过）。返回 (ok, install_log:list[str])。
    """
    mode = mode or meta["install_mode"]
    logs = []
    bundle = meta["package"]

    # ① 跨包依赖先行（--dep 逐个装；目录归一化为文件集）
    for i, dep in enumerate(dep_paths, 1):
        files = _collect_dep_files(dep)
        if not files:
            logs.append(f"[dep {i}] 无可装产物：{dep}")
            print(f"APP_META_FAIL: --dep {dep} 无 hap/hsp/app 文件")
            return False, logs
        rdir = f"/data/local/tmp/appmeta-dep{i}"
        if not _push_dir(sn, files, rdir):
            print(f"APP_META_FAIL: 依赖产物推送 {rdir} 失败")
            return False, logs
        rc, out = _hdc(sn, f"bm install -p {rdir}", shell=True)
        logs.append(f"[dep {i}] bm install -p {rdir}: rc={rc} {out}")
        print(f"  [dep {i}] {out}")
        if rc != 0 or "fail" in out.lower():
            print(f"APP_META_FAIL: 依赖 {dep} 安装失败（依赖不装，主包必失败）")
            return False, logs

    # ② 主包
    if mode == "dir":
        rdir = f"/data/local/tmp/appmeta-{re.sub(r'[^A-Za-z0-9._]', '_', bundle)}"
        if not _push_dir(sn, meta["artifacts"], rdir):
            print("APP_META_FAIL: 产物推送失败")
            return False, logs
        rc, out = _hdc(sn, f"bm install -p {rdir}", shell=True)
        logs.append(f"bm install -p {rdir}（{len(meta['artifacts'])} 个产物）: rc={rc} {out}")
        print(f"  {out}")
        if (rc != 0 or "fail" in out.lower()) and _is_entry_conflict(out):
            print(f"  共用包名残留冲突 → uninstall 复位后重装（skill 处方机械化）")
            rc, out = _uninstall_and_retry_dir(sn, meta, rdir, logs)
        if rc != 0 or "fail" in out.lower():
            print("APP_META_FAIL: bm install -p 失败（核对产物完整性/签名/包内依赖清单）")
            return False, logs
    else:
        hap = next((a for a in meta["artifacts"] if a.endswith(".hap")), None)
        if not hap:
            print("APP_META_FAIL: 单 HAP 模式但无 .hap 产物")
            return False, logs
        rc, out = _hdc(sn, "install", "-r", hap)
        logs.append(f"hdc install -r {hap}: rc={rc} {out}")
        print(f"  {out}")
        if (rc != 0 or "fail" in out.lower()) and _is_entry_conflict(out):
            print(f"  共用包名冲突（评测集多工程同 bundle）→ uninstall 复位后重装（skill 处方机械化）")
            rc2, out2 = _hdc(sn, f"bm uninstall -n {bundle}", shell=True)
            logs.append(f"bm uninstall -n {bundle}: rc={rc2} {out2}")
            print(f"  {out2}")
            if rc2 != 0 or "fail" in out2.lower() or "error" in out2.lower():
                logs.append(f"复位卸载失败（{out2}）——设备侧旧包未清除，重装预期仍撞")
            rc, out = _hdc(sn, "install", hap)
            logs.append(f"hdc install {hap}（复位后）: rc={rc} {out}")
            print(f"  {out}")
        if rc != 0 or "fail" in out.lower():
            print("APP_META_FAIL: hdc install 失败")
            return False, logs
    return True, logs


def _is_entry_conflict(out):
    """共用包名残留族失败（卸载复位可治）：

    - 9568267 entry already exist：同名包已装（换签名/换工程顶包）
    - 9568296 error bundle type：同名包 bundle 型不同（app↔atomicService，
      EvalMallSvc 真机实证：先装 EvalWeather(app) 再装 EvalMallSvc(元服务) 必撞）
    """
    return ("already exist" in out.lower()) or ("9568267" in out) or ("9568250" in out) or ("9568296" in out)


def _uninstall_and_retry_dir(sn, meta, rdir, logs):
    # v2.2.41 修复：原 `uninstall <pkg>` 非法 shell 命令（/bin/sh not found）→ 卸载
    # 静默失败 → 重装必撞同冲突（复位处方失效）。正令 = bm uninstall -n <bundle>。
    rc_u, out_u = _hdc(sn, f"bm uninstall -n {meta['package']}", shell=True)
    logs.append(f"bm uninstall -n {meta['package']}（共用包名复位）: rc={rc_u} {out_u}")
    if rc_u != 0 or "fail" in out_u.lower() or "error" in out_u.lower():
        logs.append("复位卸载失败——设备侧旧包未清除，重装预期仍撞")
    rc, out = _hdc(sn, f"bm install -p {rdir}", shell=True)
    logs.append(f"bm install -p {rdir}（复位后）: rc={rc} {out}")
    print(f"  {out}")
    return rc, out


def verify(sn, meta):
    """装后即验：bm dump 设备侧 ability 集 → aa start 工程侧名 → 失败换设备侧名重试。"""
    bundle, ability = meta["package"], meta["ability"]
    rc, dump = _hdc(sn, f"bm dump -n {bundle}", shell=True)
    if rc != 0 or not dump or "not found" in dump.lower() or "failure" in dump.lower():
        print(f"APP_META_FAIL: bm dump -n {bundle} 无安装记录（安装可能没成功）")
        return False
    dev_main = re.findall(r'"mainAbility"\s*:\s*"([^"]+)"', dump)
    dev_abilities = sorted(set(re.findall(r'"name"\s*:\s*"((?:[^"]*Ability|[^"]*Service))"', dump)))
    rc, out = _hdc(sn, f"aa start -a {ability} -b {bundle}", shell=True)
    ok = rc == 0 and "successfully" in out.lower()
    dev_verify = {
        "device_mainAbility": dev_main[0] if dev_main else None,
        "device_abilities": dev_abilities,
        "aa_start_project_name": ok,
        "aa_start_output": out,
    }
    meta["device_verify"] = dev_verify
    if ok:
        print(f"  aa start -a {ability} -b {bundle} ✓（工程侧发现名直接命中）")
        return True
    # 工程侧名失败 → 设备侧 mainAbility 改名重试一次（顶包/读错名两类根因）
    retry = dev_main[0] if dev_main else (dev_abilities[0] if dev_abilities else None)
    if retry and retry != ability:
        rc2, out2 = _hdc(sn, f"aa start -a {retry} -b {bundle}", shell=True)
        if rc2 == 0 and "successfully" in out2.lower():
            print(f"  ⚠ 工程侧 ability={ability} 启动失败，设备侧 {retry} 命中——"
                  f"ability_mismatch（顶包或工程侧解析错），更新 app-meta 的 ability 后重生成脚本")
            dev_verify["aa_start_device_name"] = True
            dev_verify["suggested_ability"] = retry
            return True
    print(f"APP_META_FAIL: aa start 双名失败（工程 {ability} / 设备 {retry or '无'}）——"
          f"处方：bm uninstall -n {bundle} 后重装；仍失败查签名与 deviceTypes")
    return False


# ---------------------------------------------------------------- 安装回执（v2.2.63）

def _sha256(path: str):
    """文件 sha256（1MB 分块）；不可读 → None。"""
    try:
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def build_receipt(meta: dict) -> dict:
    """装机回执：全部产物逐文件 sha256 + 整体摘要 + 时间戳。

    对账语义（源码修改后确认「装对包」的机械证据）：
    - 源码重建后忘重装 → 磁盘 sha 变、回执 sha 旧 → --check-receipt FAIL
    - 回执缺失（旧版本装的 / 从未装）→ FAIL，要求重装落回执
    - 设备侧被镜像恢复顶回旧包 → 安装回执只能证明最近一次安装的产物指纹；
      实际定位可用性由 Hypium 用例执行验证"""
    per = {}
    for a in meta.get("artifacts") or []:
        per[a] = _sha256(a)
    combined = hashlib.sha256(
        "\n".join(f"{k}={v}" for k, v in sorted(per.items())).encode("utf-8")
    ).hexdigest()
    return {"artifacts_sha256": per, "combined_sha256": combined,
            "installed_at": time.strftime("%Y-%m-%dT%H:%M:%S")}


def check_receipt(meta_path: str) -> int:
    """回执对账（--check-receipt）：app-meta.json 的 install_receipt vs 磁盘当前产物。
    rc=0 → APP_META_RECEIPT_OK（磁盘 == 装机）；rc=1 → APP_META_RECEIPT_FAIL（给出漂移清单+处方）。"""
    if not os.path.isfile(meta_path):
        print(f"APP_META_RECEIPT_FAIL: {meta_path} 不存在——安装从未在本工程跑过"
              "（或产物目录不对）；先执行安装：python app_meta.py --project-root <根> --sn <SN>")
        return 1
    try:
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
    except (json.JSONDecodeError, OSError) as e:
        print(f"APP_META_RECEIPT_FAIL: {meta_path} 读取失败: {e}")
        return 1
    rcpt = meta.get("install_receipt")
    if not rcpt or not rcpt.get("artifacts_sha256"):
        print("APP_META_RECEIPT_FAIL: app-meta.json 无 install_receipt（v2.2.63 前"
              "装的或只跑过发现）——重装一次以落回执：python app_meta.py "
              "--project-root <根> --sn <SN>")
        return 1
    drift = []
    for path, sha in sorted((rcpt.get("artifacts_sha256") or {}).items()):
        cur = _sha256(path) if os.path.isfile(path) else None
        if cur != sha:
            drift.append(f"{path}"
                         + ("（产物已不在磁盘）" if cur is None else "（sha256 漂移）"))
    if drift:
        print(f"APP_META_RECEIPT_FAIL: {len(drift)} 个产物与装机回执不符——"
              "重建后未重装（新 ID/新代码没上设备）或产物被替换：")
        for d in drift:
            print(f"    {d}")
        print("  处方：python app_meta.py --project-root <工程根> --sn <SN> 重装"
              "（自动刷新回执），再运行 Hypium 用例验证页面与控件定位")
        return 1
    n = len(rcpt.get("artifacts_sha256") or {})
    print(f"APP_META_RECEIPT_OK: 磁盘 {n} 个产物与装机回执完全一致"
          f"（installed_at={rcpt.get('installed_at')}）")
    return 0


# ---------------------------------------------------------------- CLI

def main():
    ap = argparse.ArgumentParser(description="app 元数据发现 + 依赖感知安装 + 装后即验")
    # v2.2.63：--project-root 不再硬必填——--check-receipt 只读 app-meta.json 对账，
    # 不需要工程在场（复盘/异地校验场景）；其余模式仍必填（下方显式报错）
    ap.add_argument("--project-root", default=None)
    ap.add_argument("--sn", default=None, help="设备 SN（缺省仅发现不安装）")
    ap.add_argument("--out", default=_DEFAULT_OUT, help="app-meta.json 输出路径")
    ap.add_argument("--dep", action="append", default=[],
                    help="跨包依赖（hap/hsp 文件或目录，可重复，先于主包安装）")
    ap.add_argument("--mode", choices=["auto", "dir", "single"], default="auto")
    ap.add_argument("--install-only", action="store_true")
    ap.add_argument("--verify-only", action="store_true")
    ap.add_argument("--check-receipt", action="store_true",
                    help="回执对账（不装不验）：磁盘当前产物 sha256 vs app-meta.json 的"
                         "install_receipt——漂移=重建后未重装或产物被替换")
    args = ap.parse_args()

    if args.check_receipt:
        return check_receipt(args.out)

    if not args.project_root:
        ap.error("--project-root 必填（仅 --check-receipt 模式可省）")

    meta = discover(args.project_root)
    if meta is None:
        return 1
    print(f"APP_META_DISCOVERED: package={meta['package']} bundleType={meta['bundle_type']} "
          f"ability={meta['ability']}（{meta['ability_source']}）")
    print(f"  产物 {len(meta['artifacts'])} 个，install_mode={meta['install_mode']}:")
    for a in meta["artifacts"]:
        print(f"    {a}")

    if args.sn:
        if not args.verify_only:
            ok, logs = install(args.sn, meta, dep_paths=args.dep,
                               mode=None if args.mode == "auto" else args.mode)
            meta["install_log"] = logs
            if not ok:
                _write(args.out, meta)
                return 1
            # v2.2.63：装机回执随安装落盘（--install-only 同样落——装了就有回执，
            # 对账只认「装的时候磁盘长什么样」；--verify-only 不动旧回执，
            # 磁盘若已漂移由 --check-receipt 揭发）
            meta["install_receipt"] = build_receipt(meta)
        if args.install_only:
            _write(args.out, meta)
            print("APP_META_INSTALLED（--install-only 跳过装后即验；"
                  "install_receipt 已落盘）")
            return 0
        if not verify(args.sn, meta):
            _write(args.out, meta)
            return 1
        print(f"APP_META_OK: {meta['package']} / {meta['ability']} 装好可起")
    _write(args.out, meta)
    return 0


def _write(out, meta):
    try:
        with open(out, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        print(f"  app-meta.json → {os.path.abspath(out)}")
    except OSError as e:
        print(f"  [warn] app-meta.json 写盘失败: {e}")


if __name__ == "__main__":
    sys.exit(main())
