import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertUpgradeRange,
  compareHarmonyVersions as compareVersions,
  devecoVersionName,
  apiLevelOf,
} from '../platform/version.mjs';

test('orders beta channels before release and validates an exclusive-inclusive range', () => {
  assert.equal(devecoVersionName('26.0.0(26) Release'), 'HarmonyOS_26.0.0(26)_Release');
  assert.ok(compareVersions('26.0.0(26) Canary1', '26.0.0(26) Beta') < 0);
  assert.ok(compareVersions('26.0.0(26) Beta', '26.0.0(26) Beta1') < 0);
  assert.ok(compareVersions('26.0.0(26) Beta1', '26.0.0(26) Beta2') < 0);
  assert.ok(compareVersions('26.0.0(26) Beta2', '26.0.0(26) Release') < 0);
  assert.equal(assertUpgradeRange('5.0.0(12)', '6.1.1(24)').end.apiLevel, 24);
  assert.throws(() => assertUpgradeRange('6.1.1(24)', '6.1.1(24)'), /must be lower/);
});

test('normalizes third-party library API version encodings for coverage comparison', () => {
  assert.equal(apiLevelOf(12), 12);
  assert.equal(apiLevelOf('12'), 12);
  // Composite HarmonyOS encoding: the last 3 digits are the API level, never compare raw.
  assert.equal(apiLevelOf('50100018'), 18);
  assert.equal(apiLevelOf('50000012'), 12);
  assert.equal(apiLevelOf('50001013'), 13);
  assert.equal(apiLevelOf('40100011'), 11);
  assert.equal(apiLevelOf('260000026'), 26);
  assert.equal(apiLevelOf('26.0.0(26) Release'), 26);
  assert.equal(apiLevelOf('5.0.0(12)'), 12);
  assert.equal(apiLevelOf('6.1.1'), 24);
  assert.equal(apiLevelOf(''), null);
  assert.equal(apiLevelOf(null), null);
  assert.equal(apiLevelOf('latest'), null);
  assert.equal(apiLevelOf('12.5.0'), null);
});
