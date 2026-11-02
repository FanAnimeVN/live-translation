"""Score gutter_bench.py output against the frame-annotation proxy.

usage: python -I gutter_score.py <out_dir>
"""
import json, sys
from collections import defaultdict
from pathlib import Path

import numpy as np

D = Path(sys.argv[1])
KEY = sys.argv[2] if len(sys.argv) > 2 else "xy"
TH = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
rows = [json.loads(l) for l in open(D / "pages.jsonl", encoding="utf-8")]
t = json.load(open(D / "timing.json"))
lab = [r for r in rows if r["proxy"] is not None]
truth = np.array([r["proxy"] < 100 for r in lab])
print(f"pages {len(rows)}, with frames {len(lab)}, dark-surround (proxy) {truth.sum()} ({100 * truth.mean():.1f}%)")
books = defaultdict(int)
for r in lab:
    books[r["book"]] += r["proxy"] < 100
print(f"books with >=1 dark-surround page: {sum(v > 0 for v in books.values())}/{len(books)}; with >=5: {sum(v >= 5 for v in books.values())}")


def prf(pred, y):
    tp = int((pred & y).sum()); fp = int((pred & ~y).sum()); fn = int((~pred & y).sum())
    p = tp / (tp + fp) if tp + fp else 0; r = tp / (tp + fn) if tp + fn else 0
    return p, r, 2 * p * r / (p + r) if p + r else 0


for key in ("ring", "gut", "xy"):
    s = np.array([r[key] for r in lab])
    p, r_, f = prf(s > 0.5, truth)
    best = max((prf(s > th, truth)[2], th) for th in np.arange(0.05, 0.96, 0.05))
    order = np.argsort(-s); ys = truth[order]
    tpr = np.cumsum(ys) / ys.sum(); fpr = np.cumsum(~ys) / (~ys).sum()
    auc = float(np.trapezoid(tpr, fpr))
    print(f"{key}: @0.5 P {p:.3f} R {r_:.3f} F1 {f:.3f} | best F1 {best[0]:.3f} @ {best[1]:.2f} | AUC {auc:.3f}")


def transitions(seq):
    out, prev = [], None
    for i, v in enumerate(seq):
        if v is None:
            continue
        if prev is not None and v != prev:
            out.append(i)
        prev = v
    return out


by = defaultdict(list)
for r in rows:
    by[r["book"]].append(r)
TP = FP = FN = 0
for b, rs in by.items():
    rs.sort(key=lambda r: (r["img"], r["side"]))
    gt = transitions([None if r["proxy"] is None else r["proxy"] < 100 for r in rs])
    pr = transitions([r[KEY] > TH for r in rs])
    used = set()
    for g in gt:
        m = next((p for p in pr if abs(p - g) <= 1 and p not in used), None)
        if m is None:
            FN += 1
        else:
            TP += 1; used.add(m)
    FP += len(pr) - len(used)
P = TP / (TP + FP) if TP + FP else 0; R = TP / (TP + FN) if TP + FN else 0
print(f"scene transitions ({KEY}>{TH}, +-1 page): proxy {TP + FN}, found {TP}, false {FP}; P {P:.3f} R {R:.3f}")
fades = sum(1 for r in rows if r["thirds"][0] > 0.7 and r["thirds"][2] < 0.3 or r["thirds"][0] < 0.3 and r["thirds"][2] > 0.7)
print(f"pages whose top and bottom thirds disagree (in-page fade/switch): {fades}")
print("timing", json.dumps(t))
