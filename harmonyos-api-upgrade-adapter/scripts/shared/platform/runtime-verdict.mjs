// Shared by runtime reports and task/CSV projection; execution completion is not acceptance.
export function runtimeRowStatuses(value, sourceId, rowIds) {
  const rows = value.rows ?? [], pages = value.pageComparisons ?? [];
  const problems = value.rowStatusVersion === 1 ? value.globalProblems : value.problems;
  return Object.fromEntries(rowIds.map(id => {
    const matching = rows.filter(row => row.sourceId === sourceId && row.rowId === id), row = matching[0];
    const relevant = pages.filter(page => page.rowRefs?.some(ref => ref.sourceId === sourceId && ref.rowId === id));
    const failed = row?.after?.functional === 'FAIL' || row?.after?.visual === 'FAIL' || row?.visualDifference === 'REGRESSION' ||
      row?.pageDifference === 'UNEXPECTED_CHANGE' || relevant.some(page => page.difference === 'UNEXPECTED_CHANGE');
    const passed = matching.length === 1 && row.coverage === 'COMPLETE' && !problems?.length &&
      relevant.every(page => ['SAME', 'EXPECTED_CHANGE', 'NOT_REQUIRED'].includes(page.difference)) &&
      ['functional', 'visual'].every(key => ['PASS', 'NOT_REQUIRED'].includes(row.after?.[key])) &&
      ['functional', 'visual'].some(key => row.after?.[key] === 'PASS') && row.pageDifference !== 'UNVERIFIED' &&
      (value.mode !== 'COMPARE' || row.compared);
    return [id, failed ? 'FAIL' : passed ? 'PASS' : 'UNVERIFIED'];
  }));
}

export function acceptanceCounts(statuses) {
  const values = Object.values(statuses);
  const passed = values.filter(s => s === 'PASS').length, failed = values.filter(s => s === 'FAIL').length;
  return { status: failed ? 'FAIL' : values.length && passed === values.length ? 'PASS' : 'UNVERIFIED',
    selected: values.length, passed, failed, unverified: values.length - passed - failed };
}

// A source can share CSV bytes with another source. Their row identities remain independent.
export function runtimeScopeCounts(selections, rawIds, executed) {
  const keys = field => new Set(selections.flatMap(s=>(s[field] ?? s.rowIds)
    .filter(id=>rawIds.includes(id)).map(id=>JSON.stringify([s.sourceId,id]))));
  const authorized=keys('authorizedRowIds');
  const planned=keys('rowIds');
  return {authorized:authorized.size,planned:planned.size,
    executed:[...authorized].filter(key=>executed.has(key)).length,
    outside:rawIds.length*new Set(selections.map(s=>s.sourceId)).size-authorized.size};
}
