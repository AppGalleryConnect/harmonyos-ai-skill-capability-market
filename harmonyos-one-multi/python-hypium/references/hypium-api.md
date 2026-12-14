# Python Hypium API quick reference

This is a compact reference adapted from the `hypium-forge` source repository's API notes, which cite Huawei's Python Hypium guidance (2026-06-05). APIs may vary by framework release. Inspect the target project's installed package and existing tests before using any example.

## Locators

Common locator attributes include `text`, `key`, `type`, and `hint`; supported properties may include `clickable`, `scrollable`, `enabled`, `focused`, `selected`, and `checked`.

```python
from hypium import BY
from hypium.model import MatchPattern

BY.key("settings_wifi")
BY.text("WLAN")
BY.text("Today", MatchPattern.CONTAINS)
BY.type("Button")
BY.text("Search").type("Button").key("search_button")
BY.type("Image").within(BY.key("toolbar"))
```

Use the locator combinators and match modes actually supported by the installed version. Text matching is commonly exact by default; constrain fuzzy matches so they cannot select an unrelated control.

## Interactions

Typical Python Hypium APIs include `find_component`, `find_all_components`, `touch`, `input_text`, `clear_text`, `press_key`, `swipe`, `slide`, and `wait_for_component`. Confirm signatures in the target package before emitting calls.

```python
component = driver.wait_for_component(BY.key("search_button"), 5)
driver.touch(BY.key("search_button"))
driver.input_text(BY.key("search_input"), "WLAN")
driver.press_key(KeyCode.ENTER)
```

When a control is outside the viewport, use the framework's supported scroll-aware lookup if available. Prefer that over repeated manual swipes and re-query loops.

## Assertions

Typical APIs include `check_component_exist`, `check_component`, and host-side helpers such as `check_equal`/`check_greater`. Verify the exact signature and failure semantics in the installed version.

```python
driver.check_component_exist(BY.key("saved_item"), expect_exist=True, wait_time=5)
driver.check_component(BY.key("wifi_switch"), checked=True)
```

Select an assertion that proves the scenario's stated outcome. For a toggle, verify the state changed; for a save operation, verify the saved data or success state; for navigation, verify the destination's meaningful content.

## Pointer and geometry fallbacks

Some Hypium versions support image matching and normalized-coordinate touch. Treat both as fallbacks: images can drift with rendering/theme changes, and coordinates depend on device size, density, orientation, and layout. Document those assumptions in the case.

## Official source

Huawei's Python Hypium documentation is linked from the [DevEco Testing resources](https://developer.huawei.com/consumer/cn/deveco-testing/resources/). Use documentation matching the installed Hypium release for exact method signatures and behavior.
