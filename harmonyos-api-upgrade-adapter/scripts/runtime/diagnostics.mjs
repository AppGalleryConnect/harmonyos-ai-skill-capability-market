import path from 'node:path';
import { rowKey } from './contracts.mjs';

const advice = {
  LOCATOR_AMBIGUOUS: ['TEST_SCRIPT', '核对实际布局、同名节点及作用域，再定点复验'],
  NAVIGATION_FIELD_MISSING: ['TEST_SCRIPT', '按具体导航步骤补齐字段后定点复验'],
  DEVICE_LOCKED: ['ENVIRONMENT', '解锁并核对同一设备的状态后复验'],
  DEVICE_OFFLINE: ['ENVIRONMENT', '恢复同一设备的连接后复验'],
  PROCESS_TIMEOUT: ['TOOL', '核对进程超时及最后一个设备操作'],
  PROCESS_FAILED: ['TOOL', '检查进程退出码和执行回执'],
  RECEIPT_UNAVAILABLE: ['TOOL', '核对回执或采证文件的完整性'],
  ASSERTION_MISMATCH: ['UNCLASSIFIED', '对照该断言的冻结预期、实际值和前后现场，再决定是否修复产品'],
};

function issue(execution, context, fact) {
  const { phase, caseId, kind, branchId, assertionId, stepId } = context;
  const { reasonCode: code, ...details } = fact;
  const reasonCode = typeof code === 'string' ? code : 'UNKNOWN';
  const [category, suggestion] = (Object.hasOwn(advice, reasonCode) ? advice[reasonCode] : undefined) ??
    ['UNCLASSIFIED', '核对该阶段的实际现场及回执后决定处理方式'];
  return { issueId: JSON.stringify([execution.runId, phase ?? null, caseId ?? null, kind,
    branchId ?? null, assertionId ?? null, stepId ?? null]), runId: execution.runId,
  ...context, reasonCode, category, suggestion, ...details };
}

export function caseDiagnostics(execution, { phase, caseId, directory, receipt, record, observations = [] }) {
  const common = { phase, caseId }, result = [];
  const evidence = directory && receipt && path.join(directory, receipt);
  const source = receipt === 'process-failure.json' ? 'process' : receipt ? 'worker' : 'audit';
  for (const branch of Array.isArray(record?.branches) ? record.branches : []) {
    if (branch.status !== 'BLOCKED') continue;
    const stepId = branch.navigationFailure?.stepId;
    result.push(issue(execution, { ...common, kind: 'branch', branchId: branch.id, ...(stepId ? { stepId } : {}) },
      { reasonCode: branch.failureDetail?.reasonCode ?? 'BRANCH_BLOCKED', stage: branch.failureStage,
        errorType: branch.failureDetail?.errorType, reason: branch.reason, evidence, source }));
  }
  if (record?.status === 'BLOCKED') result.push(issue(execution, { ...common, kind: 'case' }, {
    reasonCode: record.failureDetail?.reasonCode ?? 'CASE_BLOCKED', stage: record.failureDetail?.stage,
    errorType: record.failureDetail?.errorType, reason: record.reason, evidence, source,
  }));
  for (const entry of observations) if (entry.status === 'FAIL')
    result.push(issue(execution, { ...common, kind: 'assertion', branchId: entry.branchId, assertionId: entry.assertionId },
      { reasonCode: 'ASSERTION_MISMATCH', reason: '实测值与冻结预期不同', actual: entry.actual, expected: entry.expected, evidence, source }));
  return result;
}

export function blockedDiagnostic(execution, { phase, stage, reasonCode, reason }) {
  return issue(execution, { phase, kind: phase ? 'phase' : 'run' }, {
    stage, reasonCode: reasonCode ?? 'RUN_BLOCKED', reason, evidence: 'execution.json', source: 'execution',
  });
}

export function bindDiagnosticRows(diagnostics, plan) {
  const cases = new Map(plan.cases.cases.map(c => [c.id, c]));
  const selected = plan.sources.flatMap(source => source.rows.filter(row => row.selected)
    .map(({ rowId }) => ({ sourceId: source.sourceId, rowId })));
  return diagnostics.map(item => {
    const assertions = cases.get(item.caseId)?.assertions;
    const refs = assertions ? assertions.filter(a => (!item.branchId || a.branchId === item.branchId) &&
        (!item.assertionId || a.id === item.assertionId)).flatMap(a => a.rowRefs)
      : selected;
    return { ...item, rowRefs: [...new Map(refs.map(ref => [rowKey(ref), ref])).values()] };
  });
}
