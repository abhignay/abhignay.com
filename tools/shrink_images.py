#!/usr/bin/env python3
"""Makes big photos in docs/assets/img/ small enough for the web.

    py -m pip install pillow      (once)
    py tools/shrink_images.py
    py build.py

- Large JPEGs are scaled to at most 2000 px on the long side and saved again.
- PNGs over 100 KB become WebP, and their names are updated in src/ and style.css.
- Location and camera details are removed from every JPEG that has GPS data.
Files that are already small are left alone, so it is safe to run again.
"""
import io
import pathlib

from PIL import Image, ImageCms, ImageOps

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / "docs" / "assets" / "img"
LONG_SIDE = 2000
Image.MAX_IMAGE_PIXELS = None


def load(path):
    """The picture turned the right way up and in standard web colors."""
    im = Image.open(path)
    icc = im.info.get("icc_profile")
    im = ImageOps.exif_transpose(im)
    if icc and im.mode == "RGB":
        im = ImageCms.profileToProfile(
            im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"))
    im.info.pop("icc_profile", None)
    im.thumbnail((LONG_SIDE, LONG_SIDE), Image.LANCZOS)
    return im


def main():
    before = after = 0
    renamed = []
    for path in sorted(IMG.rglob("*")):
        kind = path.suffix.lower()
        if path.parent.name in ("feature", "share") or kind not in (".jpg", ".jpeg", ".png"):
            continue
        size = path.stat().st_size
        buf = io.BytesIO()
        if kind == ".png":
            if size < 100_000:
                continue
            load(path).save(buf, "WEBP", quality=86, method=6)
            if buf.tell() > size * 0.8:
                continue
            path.with_suffix(".webp").write_bytes(buf.getvalue())
            path.unlink()
            renamed.append(path.name)
        else:
            with Image.open(path) as im:
                gps = bool(im.getexif().get_ifd(0x8825))
                big = max(im.size) > LONG_SIDE or size > 400_000
            if not (gps or big):
                continue
            load(path).convert("RGB").save(buf, "JPEG", quality=84, optimize=True, progressive=True)
            if buf.tell() > size * 0.8 and not gps:
                continue
            path.write_bytes(buf.getvalue())
        before += size
        after += buf.tell()
        print(f"{path.name}: {size // 1024} KB -> {buf.tell() // 1024} KB")
    if renamed:
        for f in [*(ROOT / "src").rglob("*.html"), ROOT / "docs" / "assets" / "style.css"]:
            raw = f.read_bytes().decode("utf-8")
            text = raw
            for name in renamed:
                for lead in ("{{img ", "/", '$="'):
                    text = text.replace(lead + name, lead + name[:-4] + ".webp")
            if text != raw:
                f.write_bytes(text.encode("utf-8"))
    print(f"Total: {before / 1048576:.1f} MB -> {after / 1048576:.1f} MB")


if __name__ == "__main__":
    main()
