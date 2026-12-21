"""Découpe une capture pleine page en tranches lisibles. Usage : python decouper.py <image> <hauteur_tranche> [echelle]"""
import sys
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1]); h = int(sys.argv[2]); ech = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
im = Image.open(src).convert("RGB")
n = 0
for y in range(0, im.height, h):
    t = im.crop((0, y, im.width, min(y + h, im.height)))
    if ech != 1.0:
        t = t.resize((int(t.width * ech), int(t.height * ech)), Image.LANCZOS)
    out = src.with_name(f"{src.stem}__{n:02d}.jpg"); t.save(out, quality=88); n += 1
print(src.name, im.size, "->", n, "tranches")
