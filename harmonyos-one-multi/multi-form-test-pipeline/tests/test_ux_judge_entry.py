import unittest
from assets.hypium import llm_judge

class EntryTest(unittest.TestCase):
    def test_cannot_execute_judgment(self):
        with self.assertRaises(SystemExit) as result:
            llm_judge.main(["--case-dir", "unused"])
        self.assertEqual(result.exception.code, 2)
