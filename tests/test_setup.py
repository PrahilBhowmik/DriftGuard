from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from setup_demo import initialize


class LocalConfigurationTest(unittest.TestCase):
    def test_repeat_setup_preserves_password(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / ".env"
            self.assertTrue(initialize(path))
            original = path.read_text()
            self.assertRegex(original, r"^DRIFTGUARD_DB_PASSWORD=[0-9a-f]{64}\n$")
            self.assertFalse(initialize(path))
            self.assertEqual(path.read_text(), original)
