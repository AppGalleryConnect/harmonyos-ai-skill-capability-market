"""Generic authoring template; prefer a calling workflow's generator when present.

Import with the selected Skill's scripts directory on sys.path. The caller owns
driver lifetime and login/first-launch preparation. No device work happens on import.
"""
from pathlib import Path

from hypium_runtime import HypiumOperations, capture_pair


def verify_preconditions(ops):
    # AI: verify the declared account/data state from source and observed controls.
    # ops.require_visible({"key": "actual_unique_anchor"}) returns the unique node.
    # Do not login, logout, reinstall, or infer login merely from an anchor.
    raise NotImplementedError("Fill verify_preconditions")


def navigate(ops):
    # AI: implement the real route from the verified start anchor.
    # ops.click_in_scope({"key": "actual_toolbar"}, {"text": "actual_label"})
    # ops.require_visible({"key": "actual_destination"})
    # If destination is the start anchor, explain why and use pass.
    raise NotImplementedError("Fill navigate")


def scenarios(ops, capture):
    # AI: perform actual actions, assert their effects, then capture planned evidence.
    # capture("01_target") saves a pair; it does not run UX judgment or assign roles.
    # Read runtime-api.md for selectors, return values and failure behavior.
    raise NotImplementedError("Fill scenarios")


def run_case(driver, output_dir, *, device_sn, app_package, app_ability,
             start_anchor, device_kind="unknown", device_registry_path=None):
    """Caller invokes after filling functions and preparing declared app state.

    start_anchor: exactly one actual key or text. Restart preserves app data;
    first-launch reinstall and login transitions belong to the caller.
    """
    ops = HypiumOperations(driver, output_dir, device_sn=device_sn,
        app_package=app_package, app_ability=app_ability,
        device_kind=device_kind, device_registry_path=device_registry_path)
    if set(start_anchor) not in ({"key"}, {"text"}) or not next(iter(start_anchor.values()), None):
        raise ValueError("start_anchor requires exactly one usable key or text")
    if not ops.restart_to_anchor(anchor_key=start_anchor.get("key"),
                                 anchor_text=start_anchor.get("text")):
        raise RuntimeError("Cannot confirm start anchor; stop this case")
    verify_preconditions(ops)
    navigate(ops)

    def capture(name):
        if not name or Path(name).name != name or name in (".", "..") or "/" in name or "\\" in name:
            raise ValueError("capture name must be a filename stem")
        return capture_pair(driver, Path(output_dir) / (name + ".jpeg"),
                            Path(output_dir) / (name + ".json"))

    scenarios(ops, capture)
