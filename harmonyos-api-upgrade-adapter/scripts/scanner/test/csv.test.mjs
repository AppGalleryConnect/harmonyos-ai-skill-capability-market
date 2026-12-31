import test from 'node:test';
import assert from 'node:assert/strict';
import { DEPRECATED_HEADERS, hyperlink, hyperlinkUrl, parseCsv, SCANNER_HEADERS, stringifyCsv, UPGRADE_HEADERS } from '../../shared/format/csv.mjs';
import { readScanInput } from '../../shared/format/scan-input.mjs';
import { normalizeFinding } from '../core/scan-runner.mjs';

test('upgrade CSV writes a Chinese anchor even when DevEco supplies a percent-encoded URL', () => {
  const url = 'https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/changelogs-for-all-apps-b106#禁止在转场动画过程中更新消失节点的属性';
  const title = '禁止在转场动画过程中，更新消失节点的属性。';
  const encoded = new URL(url).href;
  assert.ok(encoded.length > 255);
  const rule = { ruleId: 'CH2025051729493', url, title };
  const input = { Title: `=HYPERLINK("${encoded}","${title}")`, 'Code Location': 'entry/A.ets:1' };
  const finding = normalizeFinding(input, rule, null, 'upgrade');
  assert.equal(finding.documentLink.source, 'VERIFIED_DEVECO_REPORT');
  assert.equal(finding.documentLink.url, encoded);
  const csv = readScanInput(Buffer.from(stringifyCsv(UPGRADE_HEADERS, [finding])));
  assert.equal(csv.bom, true);
  assert.equal(csv.newline, '\r\n');
  assert.equal(csv.rows[0].Title, `=HYPERLINK("${url}","${title}")`);
  assert.equal(hyperlinkUrl(csv.rows[0].Title), encoded);
});

test('hyperlink preserves encoded delimiters, short URLs and malformed UTF-8', () => {
  const page = 'https://example.test/%E8%B7%AF?q=%E5%80%BC#';
  const anchor = '变更'.repeat(15);
  const suffix = '%23%22%20%25%0A';
  const long = page + encodeURIComponent(anchor) + suffix;
  assert.equal(hyperlink(long, '标题'), `=HYPERLINK("${page}${anchor}${suffix}","标题")`);
  for (const url of [page + encodeURIComponent('短'), long + '%E4']) {
    assert.equal(hyperlink(url, '标题'), `=HYPERLINK("${url}","标题")`);
  }
});

test('mode-specific CSV projections preserve duplicate rows, escaping and hyperlinks', () => {
  assert.deepEqual(UPGRADE_HEADERS, ['Api Definition', 'Language', 'Changed in SDK', 'Affected Versions',
    'Title', 'Code Location', 'Change Type', 'Rule ID']);
  assert.deepEqual(DEPRECATED_HEADERS, ['Api Definition', 'Language', 'Changed in SDK',
    'Title', 'Code Location', 'Fixed', 'Change Type', 'Replacement API']);
  for (const headers of [UPGRADE_HEADERS, DEPRECATED_HEADERS]) {
    const row = Object.fromEntries(headers.map(header => [header, '']));
    row['Api Definition'] = 'run("a,b"): void\nnext';
    row.Title = '=HYPERLINK("https://example.test/a","标题,一")';
    const text = stringifyCsv(headers, [{ ...row, Column: 1 }, { ...row, Column: 8 }]);
    assert.ok(text.startsWith('\ufeff'));
    assert.ok(text.endsWith('\r\n'));
    assert.deepEqual(parseCsv(text), { headers, rows: [row, row] });
    assert.deepEqual(parseCsv(stringifyCsv(headers, [])), { headers, rows: [] });
  }
});

test('round trips BOM, CRLF, hyperlink formulas and scanner metadata', () => {
  const row = Object.fromEntries(SCANNER_HEADERS.map((header) => [header, '']));
  row['Api Definition'] = 'run(value: string, count: number): void';
  row.Language = 'ArkTS';
  row.Title = '=HYPERLINK("https://example.test/a","标题,一")';
  row['Code Location'] = 'entry/src/main/ets/A.ets:3';
  row.Fixed = 'Unfixed';
  row['Change Type'] = 'API Behavior Change';
  row['Rule ID'] = 'rule-1';
  const encoded = stringifyCsv(SCANNER_HEADERS, [row]);
  assert.ok(encoded.startsWith('\ufeff'));
  assert.ok(encoded.includes('\r\n'));
  assert.deepEqual(parseCsv(encoded), { headers: SCANNER_HEADERS, rows: [row] });
});
