import { requireValue, rowKey } from './contracts.mjs';
import { verifyRun } from './runs.mjs';
import { collectBaselineSources, requireBeforeSources } from './semantic-baseline.mjs';

export async function checkRecoverySources(root, row) {
  const { manifest, plan } = await verifyRun(root);
  const before = manifest.packages.before;
  requireValue(manifest.formalOnly && manifest.mode === 'COMPARE' && manifest.independentBaseline &&
    before?.original && before.evidenceVersion === 2 && plan.spec.smoke?.bindings,
  '恢复预检需要原正式对比 run 和已冻结的独立原包');
  const key = rowKey(row);
  const sources = plan.sources.map(source => ({ ...source, rows: source.rows.map(entry => ({
    ...entry, selected: entry.selected && rowKey({ sourceId: source.sourceId, rowId: entry.rowId }) === key,
  })) }));
  requireValue(sources.some(source => source.rows.some(entry => entry.selected)), '恢复行不属于原运行选中范围');
  const routes = plan.routeMap.routes.filter(route => route.rowRefs.some(ref => rowKey(ref) === key));
  try {
    const files = await collectBaselineSources({ ...plan, sources, routeMap: { ...plan.routeMap, routes } });
    await requireBeforeSources(root, before, files);
    return { status: 'ORIGINAL_SOURCES_VERIFIED', ...row, checkedFiles: files.length };
  } catch (error) {
    return { status: 'ORIGINAL_SOURCES_BLOCKED', ...row, reason: error.message };
  }
}
