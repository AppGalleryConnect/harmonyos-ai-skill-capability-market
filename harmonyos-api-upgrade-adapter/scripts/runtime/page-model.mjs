import path from 'node:path';
import { portablePath } from '../shared/platform/paths.mjs';

export const pageIdentity = (file, platform = process.platform) => {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const normalized = portablePath(api.normalize(file));
  return platform === 'win32' ? normalized.toLowerCase() : normalized;
};
export function pageGroups(routes) {
  const groups = new Map();
  for (const route of routes.filter(route => route.pageCompareRowRefs?.length)) {
    const key = pageIdentity(route.targetPage ?? '');
    if (!groups.has(key)) groups.set(key, { targetPage: route.targetPage, routes: [], rowRefs: [] });
    const group = groups.get(key);
    group.routes.push(route);
    for (const ref of route.pageCompareRowRefs) if (!group.rowRefs.some(item => item.sourceId === ref.sourceId && item.rowId === ref.rowId)) group.rowRefs.push(ref);
  }
  return [...groups.values()];
}
export const pageReasonCodes = ['LOGIN_REQUIRED', 'PAGE_NOT_APPLICABLE', 'NAVIGATION_AMBIGUOUS', 'CAPTURE_INCOMPLETE', 'TOOL_UNAVAILABLE', 'NO_VISIBLE_PAGE', 'OTHER'];
