import json
import sys
import tempfile
import unittest
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_font import build_font, validate_dataset


class FontSpikeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dataset = json.loads((ROOT / "synthetic-dataset.json").read_text(encoding="utf-8"))

    def build_temp_font(self, dataset=None):
        temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(temp_dir.cleanup)
        output = Path(temp_dir.name) / "spike.ttf"
        result = build_font(dataset or self.dataset, output)
        return output, result

    def test_builds_reopenable_true_type_with_unicode_cmap(self):
        output, result = self.build_temp_font()
        font = TTFont(output)
        cmap = font.getBestCmap()
        self.assertEqual(cmap[0x0E01], "thai_ko_kai")
        self.assertEqual(cmap[0x0E34], "thai_sara_i")
        self.assertEqual(cmap[0x0E48], "thai_mai_ek")
        self.assertEqual(cmap[0x0041], "latin_a")
        self.assertEqual(cmap[0x0042], "latin_b")
        self.assertIn("glyf", font)
        self.assertIn("hmtx", font)
        self.assertEqual(result["glyphCount"], 9)
        self.assertEqual(result["mappedCodepoints"], 6)
        self.assertGreater(result["outlineContourCount"], 0)
        self.assertEqual(len(result["sha256"]), 64)

    def test_mark_metrics_and_open_type_tables(self):
        output, _ = self.build_temp_font()
        font = TTFont(output)
        self.assertEqual(font["hmtx"].metrics["thai_sara_i"][0], 0)
        self.assertEqual(font["hmtx"].metrics["thai_mai_ek"][0], 0)
        self.assertGreater(font["hmtx"].metrics["thai_ko_kai"][0], 0)
        gsub_tags = {record.FeatureTag for record in font["GSUB"].table.FeatureList.FeatureRecord}
        gpos_tags = {record.FeatureTag for record in font["GPOS"].table.FeatureList.FeatureRecord}
        self.assertTrue({"ss01", "calt"}.issubset(gsub_tags))
        self.assertTrue({"mark", "mkmk"}.issubset(gpos_tags))

    def test_build_is_reproducible(self):
        first, first_result = self.build_temp_font()
        second, second_result = self.build_temp_font()
        self.assertEqual(first_result["sha256"], second_result["sha256"])
        self.assertEqual(first.read_bytes(), second.read_bytes())

    def test_rejects_out_of_range_stroke_points(self):
        invalid = json.loads(json.dumps(self.dataset))
        invalid["glyphs"][0]["strokePayload"]["strokes"][0]["points"][0]["x"] = 1.5
        with self.assertRaisesRegex(ValueError, "normalized to 0..1"):
            validate_dataset(invalid)

    def test_rejects_unknown_substitution_target(self):
        invalid = json.loads(json.dumps(self.dataset))
        invalid["features"]["singleSubstitutions"][0]["to"] = "missing_glyph"
        with self.assertRaisesRegex(ValueError, "unknown glyph name"):
            validate_dataset(invalid)


if __name__ == "__main__":
    unittest.main()
