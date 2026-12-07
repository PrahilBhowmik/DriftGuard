import json
from pathlib import Path
import unittest


class TraceTest(unittest.TestCase):
    def test_checkpoint_and_truth_for_each_phase(self):
        trace = Path(__file__).resolve().parents[1] / "web/public/trace.json"
        frames = json.loads(trace.read_text())["frames"]
        self.assertEqual([f["phase"] for f in frames], ["ready","lag","drift","repair","verified","deleted"])
        self.assertEqual([(f["naive"], f["aligned"]) for f in frames],
                         [(0,0),(1,0),(1,1),(0,0),(0,0),(0,0)])
        self.assertGreater(frames[1]["head"], frames[1]["checkpoint"])
        for i in (0,2,3,4,5):
            self.assertEqual(frames[i]["head"], frames[i]["checkpoint"])
        for side in ("source","sink"):
            self.assertNotIn(42, [row["id"] for row in frames[-1][side]])
