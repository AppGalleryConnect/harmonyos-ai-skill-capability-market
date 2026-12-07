"""设备唤醒与滑动锁自动解锁。仅操作显式指定的 SN：熄屏自动唤醒；无凭据的滑动锁
注入一次经验证的上滑手势解锁并复核；不输入密码、不碰生物识别、不修改电源与锁屏
设置。凭据锁或状态未知时明确报错，由调用方处理。"""
import argparse
import json
import re
import subprocess
import time


def _shell(sn, *args):
    if not isinstance(sn, str) or not sn.strip():
        raise ValueError("必须提供目标设备 SN")
    result = subprocess.run(["hdc", "-t", sn, "shell", *args], capture_output=True,
                            text=True, encoding="utf-8", errors="replace", timeout=15)
    if result.returncode:
        raise RuntimeError(f"SCREEN_COMMAND_FAILED: {result.stderr.strip() or result.stdout.strip()}")
    return result.stdout


def parse_power_state(text):
    state = re.search(r"Current State:\s*([A-Z_]+)", text)
    timeout = re.search(r"ScreenOffTime:\s*Timeout=(-?\d+)ms(?:\s+OverrideTimeout=(-?\d+)ms)?", text)
    if not state or not timeout:
        raise RuntimeError("SCREEN_STATE_UNKNOWN: 无法确认电源状态或自动熄屏配置")
    return {"power_state": state[1], "screen_off_timeout_ms": int(timeout[2] or timeout[1])}


def _power_state(sn):
    return parse_power_state(_shell(sn, "hidumper", "-s", "PowerManagerService", "-a", "-a"))


def _locked(sn):
    text = _shell(sn, "hidumper", "-s", "ScreenlockService", "-a", "-all")
    values = set(re.findall(r"\bscreenLocked(?:\s*[:=]\s*|[ \t]+)(true|false)\b", text, re.I))
    values = {value.lower() for value in values}
    if len(values) != 1:
        raise RuntimeError("SCREEN_LOCK_UNKNOWN: 无法确认锁屏状态，不自动解锁")
    return next(iter(values)) == "true"


def ensure_screen_awake(sn, *, timeout=3.0):
    """亮屏时不唤醒、不等待；灭屏只唤醒一次，有界轮询。锁屏或未知状态明确报错。"""
    if timeout <= 0:
        raise ValueError("timeout 必须大于 0")
    state = _power_state(sn)
    woke = state["power_state"] != "AWAKE"
    if woke:
        _shell(sn, "power-shell", "wakeup")
        deadline = time.monotonic() + timeout
        while True:
            state = _power_state(sn)
            if state["power_state"] == "AWAKE":
                break
            if time.monotonic() >= deadline:
                raise RuntimeError("SCREEN_WAKE_FAILED: 唤醒后仍未亮屏")
            time.sleep(min(0.2, max(0, deadline-time.monotonic())))
    if _locked(sn):
        raise RuntimeError("SCREEN_LOCKED: 请解锁设备；脚本不会上滑或输入密码")
    return dict(device_sn=sn, **state, locked=False, woke=woke)


def _display_size(sn):
    """读当前活动屏的像素尺寸。DMS 为滚动事件日志，折叠/旋转后混有历史尺寸
    条目（三折叠实测单日志混 5 种），必须取最新一条才是当前形态。"""
    text = _shell(sn, "hidumper", "-s", "DisplayManagerService", "-a", "-a")
    entries = re.findall(r"screenId:\s*\d+.*?width:\s*(\d+)\s+height:\s*(\d+)", text)
    if not entries:
        entries = re.findall(r"Bounds<L,T,W,H>:\s*\d+,\s*\d+,\s*(\d+),\s*(\d+)", text)
    if not entries:
        raise RuntimeError("SCREEN_SIZE_UNKNOWN: 无法读取当前屏幕尺寸，不发解锁手势")
    return tuple(int(value) for value in entries[-1])


def _unlock_gestures(width, height):
    """按屏幕尺寸生成上滑解锁手势候选：先 fling 后 swipe。速度 3000（默认 600
    划不开锁屏）；坐标按比例计算，跨尺寸/横竖/折叠形态通用（6 形态实测有效）。"""
    cx = width // 2
    return (
        ("fling", (cx, int(height * 0.92), cx, int(height * 0.08), 3000, 200)),
        ("swipe", (cx, int(height * 0.95), cx, int(height * 0.05), 3000)),
    )


def wake_and_unlock(sn, *, timeout=3.0, max_attempts=2):
    """唤醒设备；无凭据的滑动锁自动注入上滑手势解锁并逐次复核。

    唤醒语义与 ensure_screen_awake 相同；未锁定时零手势直接返回。锁定时读取
    当前活动屏尺寸，按比例注入快速上滑，每次手势后有界轮询 ScreenlockService
    复核，划开即停。max_attempts 次后仍锁定（设备设有 PIN/密码等凭据）抛
    SCREEN_LOCKED，由调用方提示用户人工解锁。不输入任何密码、不碰生物识别、
    不修改电源与锁屏设置、不截图。
    """
    if timeout <= 0:
        raise ValueError("timeout 必须大于 0")
    state = _power_state(sn)
    woke = state["power_state"] != "AWAKE"
    if woke:
        _shell(sn, "power-shell", "wakeup")
        deadline = time.monotonic() + timeout
        while True:
            state = _power_state(sn)
            if state["power_state"] == "AWAKE":
                break
            if time.monotonic() >= deadline:
                raise RuntimeError("SCREEN_WAKE_FAILED: 唤醒后仍未亮屏")
            time.sleep(min(0.2, max(0, deadline - time.monotonic())))
    if not _locked(sn):
        return dict(device_sn=sn, **state, locked=False, woke=woke,
                    unlocked=False, attempts=0)
    width, height = _display_size(sn)
    for attempt, (kind, gesture) in enumerate(_unlock_gestures(width, height)[:max_attempts], 1):
        _shell(sn, "uitest", "uiInput", kind, *(str(part) for part in gesture))
        deadline = time.monotonic() + timeout
        while True:
            if not _locked(sn):
                state = _power_state(sn)
                return dict(device_sn=sn, **state, locked=False, woke=woke,
                            unlocked=True, attempts=attempt, gesture=kind)
            if time.monotonic() >= deadline:
                break
            time.sleep(0.3)
    raise RuntimeError("SCREEN_LOCKED: 自动上滑未能解锁（设备可能设有锁屏密码），请人工解锁")


def set_screen_always_on(sn):
    """已弃用（2026-10-29 决策）：工作流不再修改设备电源设置，按设备当前配置
    执行；实现保留仅供人工排查。关闭自动熄屏（timeout=-1），读回确认并确保当前
    亮屏且未锁定。"""
    before = _power_state(sn)
    if before["screen_off_timeout_ms"] != -1:
        _shell(sn, "power-shell", "timeout", "-o", "-1")
    after = _power_state(sn)
    if after["screen_off_timeout_ms"] != -1:
        raise RuntimeError("SCREEN_ALWAYS_ON_FAILED: 自动熄屏配置读回不符，不能认定常亮生效")
    receipt = ensure_screen_awake(sn)
    if receipt["screen_off_timeout_ms"] != -1:
        raise RuntimeError("SCREEN_ALWAYS_ON_FAILED: 唤醒后常亮配置失效")
    return dict(receipt, always_on=True, previous_timeout_ms=before["screen_off_timeout_ms"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sn", required=True)
    parser.add_argument("--action", choices=("wake-and-unlock", "ensure-awake", "set-always-on"), required=True)
    args = parser.parse_args()
    try:
        operation = {"wake-and-unlock": wake_and_unlock, "ensure-awake": ensure_screen_awake,
                     "set-always-on": set_screen_always_on}[args.action]
        print(json.dumps(operation(args.sn), ensure_ascii=False))
    except (ValueError, RuntimeError, OSError, subprocess.TimeoutExpired) as exc:
        parser.exit(2, str(exc)+"\n")


if __name__ == "__main__":
    main()
