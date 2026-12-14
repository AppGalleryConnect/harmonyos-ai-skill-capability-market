# -*- coding: utf-8 -*-
"""I2 形态能力探测：每设备实测当前形态 + 旋转能力 + 软件开合能力 → forms-capability.json。
执行编排据此做用例-设备重映射（设备给不出目标形态时路由到能达形态的设备，
而非整体放弃——eval-v2 I2：形态覆盖广度 = 缺陷召回能力）。

v2.2.28：新增 4607 软件开合能力实测（fold_controllable）——折叠用例路由依据
（可软件折叠的设备可承接 fold-close/fold-open 用例；非折叠设备 state=None）。
命令/状态确认复用 hypium_lib 公开函数（parse 纯函数可离线回归）。
v2.2.35：旋转能力实测改 4607 -motion 姿态通道（send_posture，与 try_rotate ③
同源）——旧 uitest RPC 探针在折叠内屏被静默吞掉、恒报 False（v2.2.32 实证）。

断点判定纪律（device-matrix.md 红线）：**不凭分辨率硬推 vp**——densityDPI 用 hdc 实测
（hidumper screen 的 density 字段），换算后仍标注「推断值」；读不到 density 一律记
unknown，断点以判定层拿到的实际 vp/渲染证据为准。

用法：python probe_forms.py [sn1,sn2,...] [out.json]
（缺省三模拟器 + 当前目录 forms-capability.json；旧版硬编码 Mac 输出路径已移除）"""
import json
import os
import re
import subprocess
import sys
import time

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from hypium import UiDriver
from device_gate import read_device_density

from hypium_lib import (query_fold_state, load_fold_cmd_config, hdc_shell,
                        send_posture, load_full_form_config)

DEVICES = (sys.argv[1].split(",") if len(sys.argv) > 1
           else ["127.0.0.1:5555", "127.0.0.1:5557", "127.0.0.1:5559"])
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.getcwd(), "forms-capability.json")


def probe_fold(sn):
    """4607 软件开合能力实测：折叠 → 确认 → 展开复原 → 确认（+v2.2.37 三折 G
    全形态 full 探测，仅 full_form 配置设备）。

    状态信号 query_fold_state v2.2.36 DMS-first（PhysicalFoldStatus 词表主源，
    RS 双屏回退——SUSPEND/三折不误判）；不信命令回显（穿刺教训：灭屏态 +
    -ls 不列 4607 的双重误判）；探测不留残留态（复原失败记
    fold_controllable=False 提示人工确认——G2 泄漏防护同 runner.close()）。
    非折叠设备 state=None 直接返回。三折 full 探测：-g 直达（DMS 全面板确认）
    → -y 复原 M；G 易失（灭屏/开合命令弹回 crop），复原失败如实记
    full_form=False。"""
    state, _screens = query_fold_state(sn)
    if state is None:
        return {"fold_state": None, "fold_controllable": False,
                "fold_note": "非折叠设备（RenderService 无 foldScreenIds_）"}
    service, args = load_fold_cmd_config(sn)
    # 先唤醒：灭屏态开合信号弱区分度；SUSPEND 屏蔽命令受理（穿刺/2026-09-28 实证）
    hdc_shell(sn, ["power-shell", "setmode", "602"])
    hdc_shell(sn, ["power-shell", "wakeup"])
    out = hdc_shell(sn, ["hidumper", "-s", service, "-a", args.get("folded", "-p")])
    time.sleep(2.0)
    s2, _ = query_fold_state(sn)
    if s2 == "folded":
        hdc_shell(sn, ["hidumper", "-s", service, "-a", args.get("expanded", "-y")])
        time.sleep(2.0)
        s3, _ = query_fold_state(sn)
        if s3 == "expanded":
            res = {"fold_state": state, "fold_controllable": True,
                   "fold_note": f"4607 开合实测生效（{service} 折叠/展开往返 DMS 词表确认）"}
            # v2.2.37 三折 G 全形态（full）探测：-g 直达 → DMS 确认 → -y 复原
            full_cfg = load_full_form_config(sn)
            if full_cfg:
                hdc_shell(sn, ["hidumper", "-s", service, "-a", full_cfg["arg"]])
                time.sleep(2.0)
                s4, _ = query_fold_state(sn)
                if s4 == "full":
                    hdc_shell(sn, ["hidumper", "-s", service,
                                   "-a", args.get("expanded", "-y")])
                    time.sleep(2.0)
                    s5, _ = query_fold_state(sn)
                    res["full_form"] = (s5 == "expanded")
                    res["full_note"] = ("G 全形态 -g 实测生效（DMS 全面板确认）"
                                        + ("；-y 复原 M 确认" if s5 == "expanded"
                                           else f"；复原未确认（当前 {s5}）——人工确认设备"))
                else:
                    res["full_form"] = False
                    res["full_note"] = f"-g 后未确认为 full（当前 {s4}）"
            return res
        return {"fold_state": s3, "fold_controllable": False,
                "fold_note": f"开合生效但展开复原未确认（当前 {s3}）——人工确认设备状态"}
    return {"fold_state": state, "fold_controllable": False,
            "fold_note": f"开合命令未生效（回显{'空' if not out.strip() else '有'}，"
                         f"命令后状态 {s2}——本机不支持 4607 或已物理折叠）"}


def read_density(sn):
    """与设备分类共用逻辑密度读取；未知保持None，禁止猜测。"""
    return read_device_density(sn) or None


def breakpoint_vp(w_px, h_px, sn):
    """vp 断点推断——density 实测优先（device-matrix 红线：分辨率≠vp 简单换算）。"""
    dpi = read_density(sn)
    if not dpi:
        return "unknown(density 不可读)"
    vp = w_px / (dpi / 160.0)  # 窗口宽度 vp（横向断点按宽）
    if vp < 320: return "xs"
    if vp < 600: return "sm"
    if vp < 840: return "md"
    if vp < 1440: return "lg"
    return "xl"


def probe(sn):
    d = UiDriver.connect(device_sn=sn)
    w, h = d.get_display_size()
    # 旋转能力实测（v2.2.35 起 4607 -motion 姿态通道，与 try_rotate ③ 同源；旧
    # uitest RPC 探针在折叠内屏被静默吞掉、恒报 False——v2.2.32 实证）：朴素→
    # 邻步探测 ≤4 发，宽高比判定（枚举回读错位不可用于判定——v2.2.9 口径不变）
    rotatable = False
    try:
        was_portrait = w < h
        d.set_display_rotation_enabled(True)
        service, _ = load_fold_cmd_config(sn)
        target_idx = 1 if was_portrait else 0      # 反向朝向规范位（0=竖/1=横）
        last_posture = None
        for _ in range(4):
            posture = target_idx if last_posture is None else (last_posture + 1) % 4
            send_posture(sn, posture, service_id=service)
            time.sleep(2.5)
            w2, h2 = d.get_display_size()
            last_posture = posture
            if (w2 < h2) != was_portrait:  # 朝向翻转成功
                rotatable = True
                break
        if rotatable:  # 转回原朝向：对角姿态（+2）单发 + 复查
            back = (last_posture + 2) % 4
            for _ in range(4):
                send_posture(sn, back, service_id=service)
                time.sleep(2.5)
                w3, h3 = d.get_display_size()
                if (w3 < h3) == was_portrait:
                    break
                back = (back + 1) % 4
    except Exception:
        pass
    d.close()
    dpi = read_density(sn)
    fold = probe_fold(sn)
    return {"sn": sn, "w": w, "h": h, "density_dpi": dpi,
            "orientation": "landscape" if w > h else "portrait",
            "breakpoint": breakpoint_vp(w, h, sn), "rotatable": rotatable, **fold}


def main():
    caps = {}
    for sn in DEVICES:
        c = probe(sn)
        caps[sn] = c
        print(f"{sn}: {c['w']}x{c['h']} {c['orientation']} bp≈{c['breakpoint']} "
              f"rotatable={c['rotatable']} fold={c['fold_state']}/{c['fold_controllable']}")
    json.dump(caps, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"能力表已写 {OUT}")


if __name__ == "__main__":
    main()
