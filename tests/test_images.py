"""Image processing (site/images.py) on a synthetic picture, in a temporary folder: never touches docs/.

    .venv/bin/python tests/test_images.py
"""
import json
import shutil
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "site"))
import images  # noqa: E402

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{' — ' + str(detail) if detail else ''}")


# crop arithmetic
im = Image.new("RGB", (3000, 2000))
c = images.crop_to(im, (4, 5), (0.9, 0.5))
check("portrait crop has the 4:5 ratio and full height", c.size == (1600, 2000), c.size)
c = images.crop_to(im, (1200, 630), (0.5, 0.0))
check("1200x630 crop keeps the full width", c.size[0] == 3000 and abs(c.size[0] / c.size[1] - 1200 / 630) < 0.01, c.size)

tmp = Path(tempfile.mkdtemp(prefix="fs-img-test-"))
try:
    (tmp / "docs/img").mkdir(parents=True)
    (tmp / "src").mkdir()
    (tmp / "build").mkdir()
    hero = Image.new("RGB", (2400, 1600), (245, 242, 234))
    for x in range(2400):
        hero.putpixel((x, 800 + int(200 * ((x / 2400) - 0.5))), (166, 83, 76))
    exif = Image.Exif()
    exif[0x010F] = "TestCamera"   # Make: must not be copied
    hero.save(tmp / "src/fs-hero-thread.jpg", exif=exif)
    globe = Image.new("RGBA", (1000, 1000), (0, 0, 0, 0))
    globe.save(tmp / "src/fs-geo-globe-us.png")
    images.ROOT, images.SRC, images.OUT = tmp, tmp / "src", tmp / "docs/img"
    images.MANIFEST, images.OG = tmp / "build/images.json", tmp / "docs/og-image.jpg"
    images.main()
    m = json.loads((tmp / "build/images.json").read_text())
    h = m["fs-hero-thread"]
    check("hero: available, JPEG fallback, configured widths below the original plus the original itself (never upscaled)", h["available"] and h["fallback"] == "jpg"
          and sorted({f["w"] for f in h["files"]["default"]}) == [640, 1280, 1920, 2400], sorted({f["w"] for f in h["files"]["default"]}))
    check("hero: portrait (4:5) variant for small screens", all(abs(Image.open(tmp / "docs" / f["path"]).size[1] / Image.open(tmp / "docs" / f["path"]).size[0] - 1.25) < 0.01 for f in h["files"]["portrait"]))
    check("hero: WebP for every size", sum(f["fmt"] == "webp" for f in h["files"]["default"]) == 4)
    og = Image.open(tmp / "docs/og-image.jpg")
    check("social preview: 1200x630 JPEG from the hero composition", og.size == (1200, 630) and og.format == "JPEG" and h["og"] == "og-image.jpg")
    out = Image.open(tmp / "docs" / [f for f in h["files"]["default"] if f["fmt"] == "jpg"][0]["path"])
    check("no camera metadata copied to the published files", 0x010F not in out.getexif())
    g = m["fs-geo-globe-us"]
    check("globe: transparency kept (PNG fallback)", g["available"] and g["fallback"] == "png")
    check("missing originals are listed as unavailable (placeholder shown)", not m["fs-radar-trap"]["available"] and m["fs-radar-trap"]["alt_en"])
    check("every image has English and Spanish alt text", all(v["alt_en"].strip() and v["alt_es"].strip() for v in m.values()))
finally:
    shutil.rmtree(tmp)
check("temporary folder removed", not tmp.exists())
n_fail = results.count(False)
print(f"\n{len(results)} checks, {n_fail} failed")
sys.exit(1 if n_fail else 0)
