"""Task 4: how fast and how well does gutter brightness flag dark-surround (flashback-style) pages on a CPU?

Reads Manga109 spreads straight from the zip (nothing extracted), splits each into two pages,
and for each page:
  - proxy truth: median grey of everything outside the annotated frames (dark if < 100);
  - detector A (ring): share of dark pixels in the outer 4% ring of the page;
  - detector B (gutter): border-connected dark vs light areas after a 3x3 opening, at 512 px height.
Times decode and each detector with OpenCV pinned to one thread.

usage: python -I gutter_bench.py <zip> <out_dir> [max_books]
"""
import json, re, sys, time, zipfile
from pathlib import Path

import cv2
import numpy as np

cv2.setNumThreads(1)
ZIP, OUT = sys.argv[1], Path(sys.argv[2])
MAX_BOOKS = int(sys.argv[3]) if len(sys.argv) > 3 else 10**9
# FAST: let libjpeg decode at 1/4 scale (DCT scaling) and skip the resize.
FAST = len(sys.argv) > 4 and sys.argv[4] == "fast"
OUT.mkdir(parents=True, exist_ok=True)
z = zipfile.ZipFile(ZIP)
root = z.namelist()[0].split("/")[0]
books = [l.strip() for l in z.read(f"{root}/books.txt").decode("utf-8").splitlines() if l.strip()][:MAX_BOOKS]

DARK, LIGHT, H = 70, 190, 512
K = np.ones((3, 3), np.uint8)


def ring_dark(g):
    h, w = g.shape
    m = max(4, int(0.04 * min(h, w)))
    ring = np.concatenate([g[:m].ravel(), g[-m:].ravel(), g[m:-m, :m].ravel(), g[m:-m, -m:].ravel()])
    return float((ring < DARK).mean())


def border_connected(mask):
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, K)
    n, lab = cv2.connectedComponents(mask, connectivity=4)
    touch = np.zeros(n, bool)
    for edge in (lab[0], lab[-1], lab[:, 0], lab[:, -1]):
        touch[np.unique(edge)] = True
    touch[0] = False
    return touch[lab]


def gutter_dark(g):
    """Share of the page's gutter/background that is dark, overall and per vertical third."""
    small = g if FAST else cv2.resize(g, (max(1, round(g.shape[1] * H / g.shape[0])), H), interpolation=cv2.INTER_AREA)
    H_ = small.shape[0]
    d = border_connected((small < DARK).astype(np.uint8))
    l = border_connected((small > LIGHT).astype(np.uint8))
    out = []
    for a, b in ((0, H_), (0, H_ // 3), (H_ // 3, 2 * H_ // 3), (2 * H_ // 3, H_)):
        dd, ll = int(d[a:b].sum()), int(l[a:b].sum())
        out.append(dd / (dd + ll) if dd + ll else 0.0)
    return out, float(d.mean())


def xycut(g):
    """Detector C: recursive XY-cut. A gutter is a run of rows (or columns) that are >= 97% one tone;
    returns the dark share of all gutter area, the way findGutters in @lt/core finds gutters."""
    dk = (g < DARK).astype(np.float32)
    lt = (g > LIGHT).astype(np.float32)
    min_t = max(2, round(0.008 * g.shape[0]))
    area = [0, 0]

    def cut(y0, y1, x0, x1, axis, depth):
        if y1 - y0 < min_t or x1 - x0 < min_t or depth > 4:
            return
        ax = 1 if axis == 0 else 0
        sd = dk[y0:y1, x0:x1].mean(axis=ax)
        sl = lt[y0:y1, x0:x1].mean(axis=ax)
        tone = np.where(sd >= 0.97, 1, np.where(sl >= 0.97, 2, 0))
        span = (x1 - x0) if axis == 0 else (y1 - y0)
        n = len(tone)
        segs, i, start = [], 0, 0
        while i < n:
            j = i
            while j < n and tone[j] == tone[i]:
                j += 1
            if tone[i] and j - i >= min_t:
                area[tone[i] - 1] += (j - i) * span
                if i > start:
                    segs.append((start, i))
                start = j
            i = j
        if start < n:
            segs.append((start, n))
        if len(segs) == 1 and segs[0] == (0, n) and depth > 0:
            return
        for a, b in segs:
            if axis == 0:
                cut(y0 + a, y0 + b, x0, x1, 1, depth + 1)
            else:
                cut(y0, y1, x0 + a, x0 + b, 0, depth + 1)

    cut(0, g.shape[0], 0, g.shape[1], 0, 0)
    cut_tot = area[0] + area[1]
    return area[0] / cut_tot if cut_tot else 0.0


def proxy(g, frames):
    if not frames:
        return None
    m = np.ones(g.shape, bool)
    for x0, y0, x1, y1 in frames:
        m[y0:y1, x0:x1] = False
    return float(np.median(g[m])) if m.sum() > 0.02 * m.size else None


rows, t_dec, t_a, t_b, t_c = [], [], [], [], []
for book in books:
    xml = z.read(f"{root}/annotations/{book}.xml").decode("utf-8")
    frames = {}
    for pm in re.finditer(r'<page index="(\d+)"[^>]*?(/>|>(.*?)</page>)', xml, re.S):
        frames[int(pm.group(1))] = [tuple(int(v) for v in f) for f in re.findall(r'<frame [^>]*xmin="(\d+)" ymin="(\d+)" xmax="(\d+)" ymax="(\d+)"', pm.group(3) or "")]
    for idx in sorted(frames):
        name = f"{root}/images/{book}/{idx:03d}.jpg"
        try:
            buf = z.read(name)
        except KeyError:
            continue
        t0 = time.perf_counter()
        spread = cv2.imdecode(np.frombuffer(buf, np.uint8), cv2.IMREAD_REDUCED_GRAYSCALE_4 if FAST else cv2.IMREAD_GRAYSCALE)
        sc = 4 if FAST else 1
        t_dec.append(time.perf_counter() - t0)
        h, w = spread.shape
        halves = [(w // 2, w), (0, w // 2)] if w > h else [(0, w)]  # right page is read first
        for side, (x0, x1) in enumerate(halves):
            g = spread[:, x0:x1]
            fr = [(max(0, a // sc - x0), b // sc, min(x1, c // sc) - x0, d // sc) for a, b, c, d in frames[idx] if x0 <= (a + c) / 2 / sc < x1]
            t1 = time.perf_counter(); ra = ring_dark(g); t2 = time.perf_counter()
            gb, area = gutter_dark(g); t3 = time.perf_counter()
            xc = xycut(g); t4 = time.perf_counter(); t_c.append(t4 - t3)
            t_a.append(t2 - t1); t_b.append(t3 - t2)
            rows.append({"book": book, "img": idx, "side": side, "proxy": proxy(g, fr), "nFrames": len(fr), "ring": ra, "gut": gb[0], "xy": xc, "thirds": gb[1:], "darkArea": area})
    print(book, len(rows), flush=True)

with open(OUT / "pages.jsonl", "w", encoding="utf-8") as f:
    for r in rows:
        f.write(json.dumps(r) + "\n")


def ms(xs):
    a = np.array(xs) * 1000
    return {"mean": round(float(a.mean()), 3), "p50": round(float(np.percentile(a, 50)), 3), "p95": round(float(np.percentile(a, 95)), 3), "n": len(a)}


json.dump({"cv2": cv2.__version__, "threads": 1, "fast": FAST, "decodeSpreadMs": ms(t_dec), "ringMs": ms(t_a), "gutterMs": ms(t_b), "xycutMs": ms(t_c)}, open(OUT / "timing.json", "w"), indent=1)
print(json.dumps(json.load(open(OUT / "timing.json")), indent=1))
