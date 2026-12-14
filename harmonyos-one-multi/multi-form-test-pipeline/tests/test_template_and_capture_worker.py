import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from assets.hypium import exec_worker, parallel_exec
from assets.hypium.execution_plan import build_plan


class TemplateAndWorkerTests(unittest.TestCase):
    def test_design_template_accepts_current_start_contract(self):
        root = Path(__file__).resolve().parents[1]
        template = json.loads((root / 'assets/test-cases-template.json').read_text(encoding='utf-8'))
        cases = template['adaptTestCases'] + template['uxHealthTestCases']
        build_plan(cases)
        self.assertEqual(template['summary']['totalCases'], len(cases))
        for case in template['uxHealthTestCases']:
            self.assertEqual(case['detectionItems'], [f'UX-H-{n:02}' for n in range(1, 7)])

    def test_parallel_summary_uses_execution_receipt_without_ux_result(self):
        with tempfile.TemporaryDirectory() as directory:
            case_dir = Path(directory) / 'cases' / 'example'
            case_dir.mkdir(parents=True)
            (case_dir / 'case.json').write_text(json.dumps({'caseId': 'example', 'device_sn': 'device'}))
            (case_dir / 'execution-receipt.json').write_text(json.dumps({'status': 'executed'}))
            process = Mock()
            process.wait.return_value = 0
            output = io.StringIO()
            with patch('sys.argv', ['parallel_exec.py', '--run-dir', directory]), patch.object(parallel_exec.subprocess, 'Popen', return_value=process) as spawn, contextlib.redirect_stdout(output):
                self.assertEqual(parallel_exec.main(), 0)
            self.assertIn('1/1', output.getvalue())
            command = spawn.call_args.args[0]
            self.assertNotIn('--no-judge', command)
            self.assertNotIn('--skill-root', command)

    def test_worker_preserves_execution_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            case_dir = Path(directory) / 'cases' / 'example'
            case_dir.mkdir(parents=True)
            (case_dir / 'hypium_script.py').write_text('raise RuntimeError()')
            with patch.object(exec_worker.subprocess, 'call', return_value=1):
                self.assertEqual(exec_worker.run_case(directory, 'example'), 1)
