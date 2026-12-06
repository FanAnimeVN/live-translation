"""Pages from the Manga109 zip for the flashback work. Everything goes to a private folder; nothing is committed.

  python -I fb_pages.py negatives <zip> <flashback_benchmark.json> <out_dir> [per_positive=2]
      Other spreads of the same books, away from every labelled flashback page, in the format of
      flashback_benchmark.json with is_flashback false. They are NOT checked by a person: a few may
      really be flashbacks.

  python -I fb_pages.py sequence <zip> <out_dir> <book:first:last> [<book:first:last> ...]
      Consecutive spreads for a before/after demo, as a ground_truth_benchmark.json dataset folder.
"""
import html, json, random, re, sys, zipfile
from pathlib import Path

z = zipfile.ZipFile(sys.argv[2])
root = z.namelist()[0].split("/")[0]


def annotations(book):
    xml = z.read(f"{root}/annotations/{book}.xml").decode("utf-8")
    pages = {}
    for pm in re.finditer(r'<page index="(\d+)" width="(\d+)" height="(\d+)"[^>]*?(/>|>(.*?)</page>)', xml, re.S):
        texts = re.findall(r'<text id="([^"]+)" xmin="(\d+)" ymin="(\d+)" xmax="(\d+)" ymax="(\d+)">(.*?)</text>', pm.group(5) or "", re.S)
        pages[int(pm.group(1))] = {"w": int(pm.group(2)), "h": int(pm.group(3)), "texts": [(i, *map(int, b), html.unescape(t)) for i, *b, t in [(x[0], x[1], x[2], x[3], x[4], x[5]) for x in texts]]}
    return pages


def copy_image(book, idx, out):
    dst = out / "images" / book / f"{idx:03d}.jpg"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(z.read(f"{root}/images/{book}/{idx:03d}.jpg"))
    return f"images/{book}/{idx:03d}.jpg"


if sys.argv[1] == "negatives":
    labelled = json.load(open(sys.argv[3], encoding="utf-8"))
    out = Path(sys.argv[4])
    per = int(sys.argv[5]) if len(sys.argv) > 5 else 2
    by = {}
    for p in labelled:
        by.setdefault(p["book_title"], []).append(p["page_index"])
    rng = random.Random(7)
    rows = []
    for book, taken in sorted(by.items()):
        pages = annotations(book)
        pool = [i for i, p in sorted(pages.items()) if len(p["texts"]) >= 6 and all(abs(i - t) > 2 for t in taken)]
        for idx in rng.sample(pool, min(per * len(taken), len(pool))):
            p = pages[idx]
            rows.append({
                "page_id": f"MN109-NEG-{book}-{idx:03d}", "book_title": book, "page_index": idx, "image_file": copy_image(book, idx, out),
                "image_size": {"w": p["w"], "h": p["h"]}, "reading_direction": "RTL", "is_flashback": False,
                "bubbles": [{"bubble_id": i, "bbox": [x0, y0, x1, y1], "ja_text": t} for i, x0, y0, x1, y1, t in p["texts"]],
            })
    (out / "negatives.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(len(rows), "negative spreads from", len(by), "books")
else:
    out = Path(sys.argv[3])
    rows = []
    for spec in sys.argv[4:]:
        book, first, last = spec.split(":")
        pages = annotations(book)
        for idx in range(int(first), int(last) + 1):
            p = pages[idx]
            rows.append({
                "page_id": f"FB-{book}-{idx:03d}", "book_title": book, "page_index": idx, "image_file": copy_image(book, idx, out), "image_size": {"w": p["w"], "h": p["h"]},
                "bubbles": [{"bubble_id": i, "reading_order": k, "bbox": {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}, "ja_ocr_truth": t, "vi_gold_trans": ""} for k, (i, x0, y0, x1, y1, t) in enumerate(p["texts"])],
            })
    (out / "ground_truth_benchmark.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(len(rows), "spreads")
