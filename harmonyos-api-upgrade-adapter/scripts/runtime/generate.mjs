import { identifier } from './contracts.mjs';

export function generateCaseTemplate(testCase) {
  identifier(testCase.id);
  if (testCase.branches) return JSON.stringify({ schemaVersion: 2, branches: testCase.branches.map(branch => ({
    id: branch.id, verify_preconditions: [], navigate: branch.navigation.map(step => ({ op: 'route_step', args: [step.id] })),
    verify_target: [], scenarios: [],
  })) }, null, 2) + '\n';
  return JSON.stringify({
    schemaVersion: 1,
    verify_preconditions: [],
    navigate: [],
    verify_target: [],
    scenarios: [],
  }, null, 2) + '\n';
}
