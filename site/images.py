"""Responsive versions of the site's four original images (runs on macOS and on GitHub Actions: Pillow only).

    python site/images.py            # writes docs/img/* and build/images.json

For each image in site/images/images.json whose original is in site/images/src/:
  * "default": the original proportions, at each configured width not larger than the original;
  * each named variant (e.g. "portrait" 4:5 for small screens): cropped around the focus point;
  * WebP plus a fallback (JPEG for photographs, PNG for images with transparency);
  * the social-preview image (1200 x 630, docs/og-image.jpg) from the image marked "og", cropped around its focus.
Images whose original is not there yet are listed as unavailable, and the pages show a placeholder.
Metadata (EXIF, including any location) is not copied to the outputs.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CFG = ROOT / "site/images/images.json"
SRC = ROOT / "site/images/src"
OUT = ROOT / "docs/img"
MANIFEST = ROOT / "build/images.json"
OG = ROOT / "docs/og-image.jpg"


def crop_to(im, ratio, focus):
    """Largest crop of im with aspect ratio (w, h), centred as near the focus point as the edges allow."""
    W, H = im.size
    rw, rh = ratio
    if W / H > rw / rh:
        h, w = H, round(H * rw / rh)
    else:
        w, h = W, round(W * rh / rw)
    cx, cy = focus[0] * W, focus[1] * H
    x = min(max(0, round(cx - w / 2)), W - w)
    y = min(max(0, round(cy - h / 2)), H - h)
    return im.crop((x, y, x + w, y + h))


def save(im, path_base, fmt_fallback, width):
    im2 = im if im.width <= width else im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    files = []
    webp = path_base.with_name(f"{path_base.name}-{width}.webp")
    im2.save(webp, "WEBP", quality=80, method=6)
    files.append({"fmt": "webp", "w": im2.width, "path": str(webp.relative_to(ROOT / "docs"))})
    fb = path_base.with_name(f"{path_base.name}-{width}.{'png' if fmt_fallback == 'png' else 'jpg'}")
    if fmt_fallback == "png":
        im2.save(fb, "PNG", optimize=True)
    else:
        im2.convert("RGB").save(fb, "JPEG", quality=82, optimize=True, progressive=True)
    files.append({"fmt": fmt_fallback, "w": im2.width, "path": str(fb.relative_to(ROOT / "docs"))})
    return files


def main():
    cfg = json.loads(CFG.read_text())
    widths = cfg["widths"]
    OUT.mkdir(parents=True, exist_ok=True)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for name, c in cfg["images"].items():
        entry = {"available": False, "alt_en": c["alt_en"], "alt_es": c["alt_es"]}
        src = SRC / c["file"]
        if not src.exists():
            manifest[name] = entry
            print(f"images: {name}: original not provided yet (placeholder shown)")
            continue
        im = ImageOps.exif_transpose(Image.open(src))
        has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        im = im.convert("RGBA" if has_alpha else "RGB")
        fb = "png" if has_alpha else "jpg"
        for old in OUT.glob(f"{name}-*"):
            old.unlink()
        files = {}
        for variant, ratio in [("default", None), *c.get("variants", {}).items()]:
            base_im = im if ratio is None else crop_to(im, ratio, c["focus"])
            # configured widths below the original, plus the original width itself (never upscaled)
            ws = [w for w in widths if w < base_im.width] + [base_im.width]
            files[variant] = [f for w in ws for f in save(base_im, OUT / f"{name}-{variant}", fb, w)]
        entry.update(available=True, width=im.width, height=im.height, fallback=fb, files=files, focus=c["focus"], thread=c.get("thread"))
        if c.get("og"):
            og = crop_to(im.convert("RGB"), (1200, 630), c["focus"]).resize((1200, 630), Image.LANCZOS)
            og.save(OG, "JPEG", quality=85, optimize=True)
            entry["og"] = "og-image.jpg"
        manifest[name] = entry
        n = sum(len(v) for v in files.values())
        print(f"images: {name}: {im.width}x{im.height} -> {n} files")
    MANIFEST.write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    print(f"images: {sum(1 for m in manifest.values() if m['available'])}/{len(manifest)} available -> build/images.json")


if __name__ == "__main__":
    sys.exit(main())
