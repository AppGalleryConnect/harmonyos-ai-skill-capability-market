import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyThirdPartyCoverage, formatThirdPartyResults, checkThirdPartyResultColumns, thirdPartyAdvice, THIRD_PARTY_HEADERS }
  from '../format/third-party-results.mjs';

const lib = overrides => ({ name: '@ohos/lottie', version: '2.0.0', specifier: '^2.0.0', form: 'SOURCE',
  dependencyType: 'DIRECT', parents: [], declaredNames: ['@ohos/lottie'], gaps: [], depTypes: ['Dependencies'], modules: ['entry'], readStatus: 'OK', targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 },
  analysisState: 'ANALYSIS_ELIGIBLE', ...overrides });

test('classifies coverage against the registered target with encoding normalization', () => {
  assert.deepEqual(classifyThirdPartyCoverage([lib()], '26.0.0(26) Release').rows[0].coverage, 'BELOW_TARGET');
  assert.deepEqual(classifyThirdPartyCoverage([lib()], '5.0.0(12)').rows[0].coverage, 'MEETS_TARGET');
  // Composite encoding 50100018 (API 18) is below API 26 — plain numeric comparison would say otherwise.
  assert.deepEqual(classifyThirdPartyCoverage([lib({ targetApiLevel: 18 })], '26').rows[0].coverage, 'BELOW_TARGET');
  assert.deepEqual(classifyThirdPartyCoverage([lib({ readStatus: 'NOT_INSTALLED', targetApiLevel: undefined })], '26')
    .rows[0].coverage, 'UNDECLARED');
  // Missing target leaves everything UNDECLARED instead of silently passing.
  assert.deepEqual(classifyThirdPartyCoverage([lib(), lib({ readStatus: 'MODULE_JSON_MISSING' })], null)
    .rows.every(row => row.coverage === 'UNDECLARED'), true);
  assert.equal(classifyThirdPartyCoverage([], '26').rows.length, 0);
});

test('advice stays a deterministic boundary statement without reserved-capability wording', () => {
  // Same advice for source and binary forms: the reservation must not surface in user-facing text.
  assert.equal(thirdPartyAdvice(lib({ coverage: 'BELOW_TARGET' })),
    thirdPartyAdvice(lib({ coverage: 'BELOW_TARGET', form: 'BINARY', analysisState: 'LISTED_ONLY' })));
  assert.match(thirdPartyAdvice(lib({ coverage: 'BELOW_TARGET' })), /建议升级库版本或联系上游确认兼容性/);
  assert.doesNotMatch(thirdPartyAdvice(lib({ coverage: 'BELOW_TARGET' })), /分析|预留|源码可用/);
  assert.equal(thirdPartyAdvice(lib({ coverage: 'MEETS_TARGET' })), '');
  assert.match(thirdPartyAdvice(lib({ coverage: 'UNDECLARED', readStatus: 'NOT_INSTALLED' })), /ohpm install/);
  assert.match(thirdPartyAdvice(lib({ coverage: 'UNDECLARED', readStatus: 'MODULE_JSON_MISSING' })), /非鸿蒙库/);
  // A source directory outside the project's own source territory explains why it stays UNDECLARED.
  assert.match(thirdPartyAdvice(lib({ coverage: 'UNDECLARED', readStatus: 'SOURCE_OUTSIDE_PROJECT', form: 'LOCAL_MODULE' })), /不在工程源码范围内/);
});

test('renders the coverage and graph CSV with BOM and CRLF and no analysis column', () => {
  const { rows } = classifyThirdPartyCoverage([lib(),
    // A file: HAR whose extracted manifest was read is classified exactly like a remote package.
    lib({ name: '@ohos/flutter_ohos', version: 'file:oh_modules/.ohpm/portal@1.0.0/oh_modules/portal/har/flutter.har', form: 'LOCAL_HAR',
      targetApiLevel: 17, apiVersions: { minAPIVersion: 50000012, targetAPIVersion: 50005017 }, analysisState: 'LISTED_ONLY' }),
    lib({ name: 'gone', version: '1.0.0', readStatus: 'NOT_INSTALLED',
      targetApiLevel: undefined, apiVersions: undefined, analysisState: 'LISTED_ONLY', form: 'BINARY' })], '26');
  const bytes = formatThirdPartyResults(rows);
  assert.ok(bytes.startsWith('\ufeff'));
  assert.match(bytes, /\r\n$/);
  const csv = checkThirdPartyResultColumns(Buffer.from(bytes, 'utf8'), rows);
  assert.deepEqual(csv.headers.slice(0, 10), THIRD_PARTY_HEADERS);
  assert.equal(csv.rows[0]['依赖类型'], '直接');
  assert.equal(csv.rows.length, 3);
  assert.ok(!THIRD_PARTY_HEADERS.includes('分析状态'));
  assert.equal(csv.rows[0]['库名'], '@ohos/lottie');
  assert.equal(csv.rows[0]['覆盖分类'], '低于目标');
  assert.equal(csv.rows[1]['覆盖分类'], '低于目标');
  assert.equal(csv.rows[1]['形态'], '本地 HAR');
  assert.equal(csv.rows[1]['库targetAPI'], '50005017');
  assert.equal(csv.rows[1]['规范化API级'], '17');
  assert.equal(csv.rows[2]['规范化API级'], '');
  assert.match(csv.rows[2]['后续建议'], /ohpm install/);
  assert.throws(() => checkThirdPartyResultColumns(Buffer.from('a,b\r\n1,2'), rows), /表头/);
  assert.throws(() => checkThirdPartyResultColumns(Buffer.from(bytes, 'utf8'), rows.slice(0, 1)), /行数/);
});
