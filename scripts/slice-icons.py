"""Slice the Pro 6 icon sheet (12x10 grid, manifest row-major order) into a transparent 64px sprite sheet.
Usage: python scripts/slice-icons.py data/icons/raw.png artifact/"""
import json, sys
from PIL import Image

ORDER = """place my-location restaurant cafe bakery pizza burger sandwich sushi seafood ice-cream juice-bar
bar cocktail-bar nightclub arts art-gallery museum cinema live-music theater historic-site attraction events
shopping grocery convenience-store clothing shoes jewelry furniture electronics mobile-phone florist hardware liquor-store
health hospital clinic dentist pharmacy cardiology mental-health physical-therapy pediatrics eyecare pet-care veterinarian
services legal office consulting technology computer-repair marketing printing real-estate property-management architecture engineering
finance bank atm money-transfer insurance accounting mortgage beauty hair-salon barber nail-salon spa
tattoo laundry employment home-services construction hvac locksmith industry storage shipping freight post-office
auto auto-repair tires car-dealer car-rental fuel ev-charging parking transit bus rail bicycle
airport ferry travel lodging outdoors park beach marina playground sports gym yoga
civic government community emergency restroom school university library worship church synagogue mosque""".split("\n")
COLS, ROWS, OUT = 12, 10, 64

src, outdir = sys.argv[1], sys.argv[2].rstrip('/')
im = Image.open(src).convert('RGB')
W, H = im.size
cw, ch = W / COLS, H / ROWS
# Find the real row/column bands from the gaps between glyphs (the render is not on an exact grid).
lum = im.convert('L').point(lambda v: 255 if v > 90 else 0)
def bands(n, total, profile):
    cuts = [0]
    for k in range(1, n):
        guess = round(k * total / n); lo, hi = guess - int(total / n / 3), guess + int(total / n / 3)
        cuts.append(min(range(lo, hi), key=lambda i: (profile[i], abs(i - guess))))
    cuts.append(total); return cuts
import numpy as np
a = np.asarray(lum) > 0
rcut, ccut = bands(ROWS, H, a.sum(1)), bands(COLS, W, a.sum(0))
sheet = Image.new('RGBA', (COLS * OUT, ROWS * OUT), (0, 0, 0, 0))
ids, report = {}, []
for r, line in enumerate(ORDER):
    for c, icon in enumerate(line.split()):
        box = (ccut[c], rcut[r], ccut[c + 1], rcut[r + 1])
        cell = im.crop(box)
        # bright glyph on dark ground -> alpha from brightness
        rgba = Image.new('RGBA', cell.size)
        px = [(R, G, B, max(0, min(255, int((max(R, G, B) - 40) * 1.6)))) for R, G, B in cell.getdata()]
        rgba.putdata(px)
        bb = rgba.getchannel('A').point(lambda a: 255 if a > 60 else 0).getbbox()
        if not bb:
            report.append((icon, 'EMPTY')); continue
        g = rgba.crop(bb)
        edge = bb[0] <= 1 or bb[1] <= 1 or bb[2] >= cell.size[0] - 1 or bb[3] >= cell.size[1] - 1
        s = (OUT - 8) / max(g.size)
        g = g.resize((max(1, round(g.size[0] * s)), max(1, round(g.size[1] * s))), Image.LANCZOS)
        sheet.paste(g, (c * OUT + (OUT - g.size[0]) // 2, r * OUT + (OUT - g.size[1]) // 2), g)
        ids[icon] = r * COLS + c
        if edge: report.append((icon, 'touches cell edge'))
sheet.save(f'{outdir}/icons.png', optimize=True)
json.dump({'cols': COLS, 'size': OUT, 'ids': ids}, open(f'{outdir}/icons.json', 'w'))
print(len(ids), 'icons;', 'issues:', report or 'none')
