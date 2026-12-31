import { requireValue } from './contracts.mjs';

const observationOps = new Set(['tree', 'observe', 'require_visible', 'wait_visible', 'scroll_to']);
const stateChanges = new Set(['click', 'click_at', 'input', 'repeat_click', 'swipe', 'back', 'reset_done', 'trigger_branch']);

function observedValue(value, observed) {
  if (!value || typeof value !== 'object') return false;
  if (Object.hasOwn(value, '$ref')) return Array.isArray(value.$ref) && observed.has(value.$ref[0]);
  const children = Object.values(value);
  return children.length > 0 && children.every(child => observedValue(child, observed));
}

// Only infer fields whose type the device operation guarantees.
function checkObservedTypes(value, expected, saved, location) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value.$ref)) {
    const [name, field] = value.$ref;
    if (value.$ref.length === 2 && saved.get(name)?.op === 'observe' && field === 'present')
      requireValue(typeof expected === 'boolean', `${location} 读取 observe.present，期望必须是布尔值；当前为 ${JSON.stringify(expected)}`);
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    checkObservedTypes(item, expected?.[key], saved, `${location}[${JSON.stringify(key)}]`);
  }
}

function hasObservationReference(value) {
  return value && typeof value === 'object' &&
    (Object.hasOwn(value, '$ref') || Object.values(value).some(hasObservationReference));
}

function layoutOperand(value, saved, testCase, phase) {
  if (Array.isArray(value?.$ref)) {
    const [name, ...fields] = value.$ref;
    const declaration = saved.get(name);
    if (declaration?.op !== 'locator') return undefined;
    value = testCase.phaseLocators?.[declaration.args[0]]?.[phase];
    for (const key of fields) value = value?.[key];
  }
  return hasObservationReference(value) ? undefined : value;
}

// A node returned by exact matching carries the literal value used by that selector.
export function assertionInputs(testCase, program, { includeLayout = false, verifyProvenance = false } = {}) {
  const inputs = [];
  for (const branch of program.branches ?? [program]) {
    const saved = new Map(), observed = new Set();
    const declaration = branch.id ? testCase.branches?.find(item => item.id === branch.id) : undefined;
    let reset = false, triggered = false;
    const location = `${testCase.id}/${branch.id ?? '-'}`;
    if (verifyProvenance && branch.id) requireValue(declaration, `${location} 操作清单引用未知分支`);
    for (const [stage, step] of ['verify_preconditions', 'navigate', 'verify_target', 'scenarios']
      .flatMap(stage => (branch[stage] ?? []).map(step => [stage, step]))) {
      const [first, value] = step.args ?? [];
      if (verifyProvenance) {
        if (stateChanges.has(step.op)) observed.clear();
        if (step.op === 'trigger_branch') triggered = true;
        if (step.op === 'reset_done') {
          requireValue(stage === 'verify_preconditions', `${location} 复位回执必须登记在前置阶段`);
          reset = true;
        }
        if (step.op === 'data_ready') {
          requireValue(stage === 'verify_preconditions', `${location} 初值必须在前置阶段核对`);
          const state = declaration?.state ?? testCase.preconditions.state;
          requireValue(declaration?.statePolicy?.kind !== 'STATEFUL' || reset, `${location} 状态核对前缺少复位步骤 reset_done`);
          const empty = first && typeof first === 'object' && !Array.isArray(first) && Object.keys(first).length === 0;
          requireValue((!Object.keys(state ?? {}).length && empty) || observedValue(first, observed),
            `${location} 初始状态必须来自复位后的设备观测`);
        }
        if (step.op === 'check') {
          requireValue(!declaration || triggered, `${location}/${first} 功能断言必须在本分支触发后执行`);
          requireValue(observedValue(value, observed), `${location}/${first} 实际值必须引用本次触发或状态变更后的设备观测`);
        }
      }
      if (step.save) {
        saved.set(step.save, step);
        if (observationOps.has(step.op)) observed.add(step.save);
        else observed.delete(step.save);
      }
      if (step.op !== 'check') continue;
      const assertion = testCase.assertions.find(item => item.id === first);
      requireValue(assertion, `${testCase.id}: 未声明功能断言 ${first}`);
      if (verifyProvenance) requireValue(assertion.kind === 'functional' && (assertion.branchId ?? null) === (branch.id ?? null),
        `${location}/${first} 功能断言未绑定当前分支`);
      const ref = value?.$ref;
      const source = Array.isArray(ref) ? saved.get(ref[0]) : undefined;
      const locator = source?.args?.[0];
      const expected = { before: assertion.beforeExpected, after: assertion.afterExpected };
      const input = { caseId: testCase.id, branchId: branch.id, assertionId: first, expected,
        observation: source?.op, locator, field: ref?.slice(1) ?? value };
      const nodeRead = ['require_visible', 'wait_visible'].includes(source?.op) ||
        (source?.op === 'observe' && ref[1] === 'node');
      if (includeLayout && nodeRead) {
        input.layout = {};
        for (const phase of ['before', 'after']) {
          const actualLocator = layoutOperand(locator, saved, testCase, phase);
          const scope = layoutOperand(source.args[1] ?? null, saved, testCase, phase);
          if (actualLocator && scope !== undefined)
            input.layout[phase] = { locator: actualLocator, scope, field: ref.slice(source.op === 'observe' ? 2 : 1) };
        }
      }
      inputs.push(input);
      for (const [phase, phaseExpected] of Object.entries(expected))
        checkObservedTypes(value, phaseExpected, saved, `${testCase.id}/${branch.id ?? '-'}/${first}/${phase}`);
      if (!['require_visible', 'wait_visible'].includes(source?.op) || ref.length !== 3 || ref[1] !== 'attributes') continue;
      const literal = locator?.[ref[2]];
      if (typeof literal === 'string' && typeof expected.before === 'string' && expected.before === expected.after)
        requireValue(literal === expected.after, '定位器固定了断言读取字段，无法得到冻结预期：' + JSON.stringify(input));
    }
  }
  return inputs;
}
