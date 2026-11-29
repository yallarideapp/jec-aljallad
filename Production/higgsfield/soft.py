"""Soft sheets for phones: a small picture of every other frame of a film, so the film can move before its full tiles are in.

A phone's film is drawn from tiles of four 960x540 frames (about 250 KB each, 21 MB for the construction film). On a slow
line the tiles under the viewer are not there yet, and the film used to stand on the nearest frame it had. The soft sheets
are a few files (about 2 MB a film) that the page fetches first: 25 frames of 384x216 on each 1920x1080 sheet (5x5),
taken from every second frame. The page shows a soft frame only where the full frame is still missing.

Made from the phone tiles themselves, so they always match them. Run after the tiles of a film change:
    python3 soft.py ../../Source/tiles/m 350 ../../Source/tiles/ms
    python3 soft.py ../../Source/tiles/im 224 ../../Source/tiles/ims
(the number is the film's frame count: FILM.Am.total and FILM.Im.total in Source/index.html), then stamps.py.
The page's Scrub reads the same numbers from SOFT in Source/index.html: step 2, 5 columns, 25 a sheet."""
import os, sys
from PIL import Image

SRC, TOTAL, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3]
STEP, COLS, ROWS, FW, FH, Q = 2, 5, 5, 384, 216, 45


def frames():
    i = 0
    for name in sorted(f for f in os.listdir(SRC) if f.startswith('t') and f.endswith('.webp')):
        im = Image.open(os.path.join(SRC, name)).convert('RGB')
        hw, hh = im.width // 2, im.height // 2
        for j in range(4):
            i += 1
            if i > TOTAL: return
            if (i - 1) % STEP == 0: yield im.crop(((j % 2) * hw, (j // 2) * hh, (j % 2) * hw + hw, (j // 2) * hh + hh))


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.startswith('s') and f.endswith('.webp'): os.remove(os.path.join(OUT, f))
    per, sheet, k, n, size = COLS * ROWS, None, 0, 0, 0
    def save():
        nonlocal size
        p = os.path.join(OUT, f's{k:03d}.webp'); sheet.save(p, 'WEBP', quality=Q, method=6); size += os.path.getsize(p)
    for fr in frames():
        if n % per == 0:
            if sheet: save()
            sheet, k = Image.new('RGB', (FW * COLS, FH * ROWS)), k + 1
        j = n % per
        sheet.paste(fr.resize((FW, FH), Image.LANCZOS), ((j % COLS) * FW, (j // COLS) * FH)); n += 1
    if sheet: save()
    print(f'{n} frames on {k} sheets, {size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
