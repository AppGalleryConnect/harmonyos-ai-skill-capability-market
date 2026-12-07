import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from assets.hypium.process_lock import process_lock

class ProcessLockTests(unittest.TestCase):
    def test_excludes_another_process_and_releases_after_kill(self):
        with tempfile.TemporaryDirectory() as tmp:
            lock=Path(tmp)/'test.lock'
            code="from pathlib import Path; from assets.hypium.process_lock import process_lock; import sys,time;\nwith process_lock(Path(sys.argv[1])):\n print('locked',flush=True);time.sleep(30)"
            p=subprocess.Popen([sys.executable,'-c',code,str(lock)],stdout=subprocess.PIPE,text=True)
            try:
                self.assertEqual(p.stdout.readline().strip(),'locked')
                with self.assertRaisesRegex(ValueError,'占用'):
                    with process_lock(lock):pass
            finally:
                p.kill();p.wait();p.stdout.close()
            with process_lock(lock):pass
            self.assertTrue(lock.exists())
