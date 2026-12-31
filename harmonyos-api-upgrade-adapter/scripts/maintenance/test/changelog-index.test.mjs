import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { loadChangelogIndex } from '../../shared/platform/changelog-index.mjs';
import { verifyReviewDocuments } from '../../shared/platform/changelog-assessment.mjs';
import { catalogFromIndex, loadQueryCatalog, queryChanges } from '../../shared/platform/changelog-catalog.mjs';
import { readChangelogMetadata } from '../../shared/platform/changelog-metadata.mjs';
import { listFiles, portableRelative, sha256 } from '../../shared/io/fs-utils.mjs';
import { renderQueryCsv } from '../../changelog/csv.mjs';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const referenceRoot = path.join(skillRoot, 'references', 'changelogs');

test('bundled v2 corpus preserves all declared changes, version queries and CSV evidence', async () => {
  const index = await loadChangelogIndex(referenceRoot);
  assert.equal(index.schemaVersion, 2);
  assert.ok(index.documents.every(entry => Number.isFinite(Date.parse(entry.mdUpdatedAt))));
  const files = await listFiles(referenceRoot, file => file.endsWith('.md'));
  assert.equal(files.length, 195);
  assert.deepEqual(files.map(file => portableRelative(referenceRoot, file)).sort(), index.documents.map(entry => entry.path).sort());
  assert.equal(index.documents.filter(entry => entry.noAdaptationRequired === true).length, 9);
  for (const doc of index.documents) {
    const lines = (await readFile(path.join(referenceRoot, doc.path), 'utf8')).split(/\r?\n/);
    assert.equal(readChangelogMetadata(lines)?.get('title'), doc.title, doc.path);
  }
  const current = await loadQueryCatalog(referenceRoot, index, { includeText: true });
  const auxiliaryPicture = queryChanges(current, { version: '5.0.2(14) Beta1' }).entries.filter(entry => entry.changeId === '237');
  assert.deepEqual(auxiliaryPicture.map(entry => entry.document), ['237.md']);
  assert.deepEqual(auxiliaryPicture[0].changeIds, [
    'imagecomponentoh_auxiliarypicturenative_setinfo接口行为变更',
    'imagecomponentsetauxiliarypictureinfo接口行为变更',
  ]);
  assert.match(auxiliaryPicture[0].text, /### C 示例[\s\S]+OH_AuxiliaryPictureNative_SetInfo\(/);
  assert.match(auxiliaryPicture[0].text, /### ArkTS 示例[\s\S]+auxiliaryPicture\?\.setAuxiliaryPictureInfo\(/);
  for (const [query, count] of [
    [{ from: 12, to: 26 }, 195],
    [{ version: '6.1.0(23) Beta1' }, 7],
    [{ version: '26.0.0 Beta2' }, 2],
    [{ version: '26.0.0 Release' }, 7],
    [{ version: 18, kit: 'UX 视觉/交互' }, 3],
    [{ from: '5.0.1(13) Beta3', to: '5.1.0(18) Release' }, 95],
  ]) assert.equal(queryChanges(current, query).total, count);
  const csv = renderQueryCsv(queryChanges(current, { from: 12, to: 26 }).entries);
  assert.equal(sha256(csv), '7a0a04aae0967deb61ddd61b1483cfa46b00485400c30c1a5a1e7fe4f291325d');
  const compileCheck = queryChanges(current, { version: '6.1.0(23) Beta1' }).entries.find(entry => entry.changeId === 'SD1025661813478');
  assert.equal(compileCheck.document, 'SD1025661813478.md');
  assert.match(compileCheck.text, /cannot be applied to a Function-type variable/);
});

test('scan metadata matches the validated catalog and supplementary review checks only selected chapters', async () => {
  const index = await loadChangelogIndex(referenceRoot);
  const catalog = catalogFromIndex(index);
  const full = await loadQueryCatalog(referenceRoot, index);
  assert.deepEqual(catalog.entries, full.entries.map(({ endLine, ...entry }) => entry));
  const entry = catalog.entries.find(item => item.changeId === 'SD1025661813478');
  const snapshots = await verifyReviewDocuments(catalog, [entry, entry]);
  assert.deepEqual(snapshots.map(item => path.basename(item.file)), ['changelogs-index.json', entry.document]);
  await assert.rejects(verifyReviewDocuments(catalog, [{ ...entry, documentSha256: '0'.repeat(64) }]), /索引不一致/);
});

test('current document paths handle Windows separators and reject unsafe or duplicate identities', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'changelog-中文 空格-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const refs = path.join(root, 'changelogs'), file = path.join(refs, 'changelogs-index.json');
  await mkdir(refs);
  await writeFile(path.join(root, 'changelogs-index.json'), '{');
  assert.deepEqual(await loadChangelogIndex(refs), { documents: [], overview: [] });
  const source = { path: path.posix.join('26.0.0', 'beta1-changes.md') };
  const document = { schemaVersion: 1, documents: [source], overview: [] };
  await writeFile(file, JSON.stringify(document));
  {
    const { source: indexSource, ...loaded } = await loadChangelogIndex(refs);
    assert.deepEqual(loaded, document);
    assert.equal(indexSource.file, file);
  }
  await writeFile(file, JSON.stringify({ ...document, documents: [{ path: source.path.replaceAll('/', '\\') }] }));
  assert.deepEqual((await loadChangelogIndex(refs)).documents, document.documents);
  for (const value of [path.posix.join('..', 'outside.md'), path.win32.join('C:\\', 'outside.md'),
    path.posix.join('/', 'outside.md'), '26.0.0/../outside.md', '26.0.0//file.md', '', 7]) {
    await writeFile(file, JSON.stringify({ ...document, documents: [{ path: value }] }));
    await assert.rejects(loadChangelogIndex(refs), /Invalid changelog document path/);
  }
  for (const duplicate of [source.path, source.path.toUpperCase(), source.path.replaceAll('/', '\\')]) {
    await writeFile(file, JSON.stringify({ ...document, documents: [source, { path: duplicate }] }));
    await assert.rejects(loadChangelogIndex(refs), /Duplicate changelog document path/);
  }
  await writeFile(file, '{');
  await assert.rejects(loadChangelogIndex(refs), SyntaxError);
});
