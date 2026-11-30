import { requireValue } from './contracts.mjs';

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

// A node returned by exact matching carries the literal value used by that selector.
export function assertionInputs(testCase, program) {
  const inputs = [];
  for (const branch of program.branches ?? [program]) {
    const saved = new Map();
    for (const step of ['verify_preconditions', 'navigate', 'verify_target', 'scenarios'].flatMap(stage => branch[stage] ?? [])) {
      const [first, value] = step.args ?? [];
      if (step.save) saved.set(step.save, step);
      if (step.op !== 'check') continue;
      const assertion = testCase.assertions.find(item => item.id === first);
      requireValue(assertion, `${testCase.id}: 未声明功能断言 ${first}`);
      const ref = value?.$ref;
      const source = Array.isArray(ref) ? saved.get(ref[0]) : undefined;
      const locator = source?.args?.[0];
      const expected = { before: assertion.beforeExpected, after: assertion.afterExpected };
      const input = { caseId: testCase.id, branchId: branch.id, assertionId: first, expected,
        observation: source?.op, locator, field: ref?.slice(1) ?? value };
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
