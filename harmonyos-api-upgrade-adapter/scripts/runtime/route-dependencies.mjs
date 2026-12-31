import path from 'node:path';
import { readJson, writeJson, inside } from './io.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { requireValue, textValue } from './contracts.mjs';

// Keep the first observed dependency set even when seal-spec --check-only fails.
export async function trackRouteDependencies(directory, routes, removals = []) {
  const files = new Map();
  for (const route of routes) {
    const add = (file,sourceId) => {
      if (!file) return;
      const item={routeId:route.id,sourceId:sourceId ?? '',path:path.normalize(file)};
      files.set(JSON.stringify(item),item);
    };
    add(route.targetPage,route.pageSourceId);
    for (const e of [...(route.sourceEvidence ?? []), ...(route.codeAnchors ?? [])]) {
      add(e.path,e.sourceId);
      for (const c of e.componentChain ?? []) add(c?.path,c?.sourceId ?? e.sourceId);
    }
  }
  const current=[...files.values()];
  const snapshot={items:current,sha256:sha256(JSON.stringify(current))};
  const file=await inside(directory,'route-dependencies.json');
  try { await writeJson(file,snapshot,true); }
  catch(error) { if(error.code!=='EEXIST') throw error; }
  const original=await readJson(file);
  requireValue(original.sha256===sha256(JSON.stringify(original.items)),'路线依赖清单摘要不符');
  const known=new Map(original.items.map(x=>[JSON.stringify(x),x]));
  const additions=current.filter(x=>!known.has(JSON.stringify(x)));
  const removed=original.items.filter(x=>!files.has(JSON.stringify(x)));
  const decisions=[];
  for(const item of removed) {
    const route=routes.find(r=>r.id===item.routeId);
    const proof=removals.find(r=>r.routeId===item.routeId && path.normalize(r.path)===item.path &&
      (r.sourceId??'')===item.sourceId);
    const replacement=route?.sourceEvidence?.find(e=>e.path===proof?.replacement && e.fileSha256 &&
      e.fileSha256===proof?.sha256 && textValue(e.text));
    requireValue(textValue(proof?.reason) && (textValue(route?.blockedReason) || replacement),
      '路线依赖删减缺少理由与可复核的替代源码或受阻记录：'+item.routeId+' '+item.path);
    decisions.push({...item,reason:proof.reason, replacement:replacement?.path,sha256:replacement?.fileSha256,
      blockedReason:route.blockedReason});
  }
  // A dependency added during a failed attempt must also survive the next check.
  if(additions.length) {
    original.items.push(...additions);
    original.sha256=sha256(JSON.stringify(original.items));
    await atomicWrite(file,JSON.stringify(original,null,2)+'\n');
  }
  return {inventorySha256:original.sha256,currentSha256:snapshot.sha256,additions,removals:decisions};
}
