"""Font and animation must share the same component proportions."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("zhengkai_build", ROOT / "scripts/build-zhengkai-font.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class ComponentShapeTests(unittest.TestCase):
    def test_hu_keeps_the_six_strokes_in_tiger(self):
        source = json.loads((ROOT / "data-src/hanzi-writer-data/虎.json").read_text())
        component = build.load_character_shape("虍")
        self.assertEqual(component["strokes"], source["strokes"][:6])
        self.assertEqual(component["medians"], source["medians"][:6])
        self.assertEqual(build.load_character_shape("虎"), source)

    def test_webfont_and_slot_font_use_the_corrected_outline(self):
        strokes = build.load_character_shape("虍")["strokes"]
        for filename, cp, scale in [("public/fonts/zhengkai-roots.woff2", ord("虍"), 1),
                                    ("data-src/正楷字根.ttf", 0xE072, 2)]:
            with self.subTest(font=filename), TTFont(ROOT / filename) as font:
                pen = TTGlyphPen(None)
                build.build_glyph(strokes, pen, scale)
                expected = pen.glyph()
                actual = font["glyf"][font.getBestCmap()[cp]]
                self.assertEqual(actual.getCoordinates(font["glyf"]), expected.getCoordinates(font["glyf"]))


if __name__ == "__main__":
    unittest.main()
