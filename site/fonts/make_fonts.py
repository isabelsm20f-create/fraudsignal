"""Self-hosted web fonts (Phase 9). Run once by hand; the resulting WOFF2 files are committed.

Sources (both SIL Open Font License 1.1, licence texts kept next to the fonts):
  * Newsreader (headlines) - https://github.com/google/fonts/tree/main/ofl/newsreader, variable [opsz,wght]
  * Inter (text)           - site/og/fonts/Inter.ttf (already in the repository)
Each font is cut to Latin + Latin-1 (English and Spanish, incl. ¿ ¡ ñ á é í ó ú ü) plus typographic punctuation,
and its weight axis is limited to what the site uses, to keep the download small.

    .venv/bin/python site/fonts/make_fonts.py <folder with the downloaded Newsreader TTFs>
Needs fonttools and brotli (requirements-dev.txt); not used by the automated build.
"""
import io
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
UNICODES = "U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+2013-2014,U+2018-201E,U+2022,U+2026,U+2032-2033,U+20AC,U+2190-2193,U+2197,U+2212,U+00D7"


def make(src, dst, limits):
    font = TTFont(src)
    if "fvar" in font:
        axes = {a.axisTag for a in font["fvar"].axes}
        font = instancer.instantiateVariableFont(font, {k: v for k, v in limits.items() if k in axes})
        buf = io.BytesIO()          # re-read the instanced font so every table is fully decompiled before subsetting
        font.save(buf)
        buf.seek(0)
        font = TTFont(buf)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "calt", "lnum", "tnum", "onum", "pnum", "case", "ss01"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)
    font.flavor = "woff2"
    font.save(dst)
    print(f"{dst.name}: {dst.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    dl = Path(sys.argv[1])
    make(dl / "Newsreader[opsz,wght].ttf", HERE / "newsreader.woff2", {"wght": (400, 600)})
    make(dl / "Newsreader-Italic[opsz,wght].ttf", HERE / "newsreader-italic.woff2", {"wght": (400, 500)})
    make(ROOT / "site/og/fonts/Inter.ttf", HERE / "inter.woff2", {"wght": (400, 650), "opsz": (14, 32)})
