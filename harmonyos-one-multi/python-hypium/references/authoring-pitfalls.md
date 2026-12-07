# Python Hypium authoring pitfalls

These are reusable lessons gathered from the source `hypium-forge` skill and its project reports. Treat them as diagnostic guidance, not universal API guarantees.

## Selector and interaction pitfalls

- Text locators are often exact-match by default. Dynamic suffixes or long titles may need a supported `CONTAINS`/`STARTS_WITH` mode, but constrain the result to the correct container.
- Repeated labels occur in tabs, cards, dialogs, and toolbars. Narrow by parent, type, active window, or another stable property; don't silently use the first result.
- `swipe` distance may be a percentage rather than pixels in the Hypium API. Check the installed version's contract; use explicit start/end points when precise movement is needed.
- A scroll-aware `touch` or existence check can find off-screen controls. Prefer it where supported; manual swipe loops are timing-sensitive and can skip content.
- System permission dialogs, toast windows, and input-method windows may not appear in the app's component tree. Make permissions and system dialogs explicit preconditions, or verify durable app-visible effects instead of relying on transient UI.
- A Back action may dismiss the keyboard, navigate within embedded web content, or pop the app page. Assert which state changed before using it as a navigation step.

## State and assertion pitfalls

- `input_text` may clear existing text by default; inspect the framework contract and case intent before typing into a pre-populated field.
- App state can persist across cases. Declare login/data prerequisites and use only the reset strategy configured for the suite. Avoid depending on another test's data setup.
- An asynchronous route or delayed render can move away from the screen after a seemingly successful action. Wait for a semantic readiness anchor and assert the actual destination before continuing.
- A weak page-presence assertion does not prove a feature worked. Assert the user-visible business effect, while keeping product defects as real failures.
- Missing semantic IDs are a testability gap. Record the requested selector and suggest adding a stable ID instead of treating a coordinate as robust.

