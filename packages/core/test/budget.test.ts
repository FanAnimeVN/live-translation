import { describe, expect, it } from "vitest";
import {
  ADDRESS_ADDENDUM,
  buildUserParts,
  dataUrlSize,
  imageTokens,
  emptyMemory,
  estimateRequestTokens,
  estimateTokens,
  LONG_CONTEXT_TOKENS,
  MEMORY_BUDGET,
  memoryContextSplit,
  mergePage,
  REQUEST_TOKEN_GUARD,
  setEntityStatus,
  stableContext,
  SYSTEM_PROMPT,
  volatileContext,
  type PageNotes,
  type RegionTranslation,
  type SeriesMemory,
  type TextRegion,
} from "../src";

/** A PNG data URL whose header says w×h (enough for the size estimate). */
function png(w: number, h: number): string {
  const b = new Uint8Array(24);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return `data:image/png;base64,${btoa(String.fromCharCode(...b))}`;
}

const pos = (chapter: number, page: number) => ({ chapter, page });
const notes = (over: Partial<PageNotes> = {}): PageNotes => ({ names: [], address: [], missed: [], ...over });
const line = (id: string, ja: string, vi: string, speaker = "unknown", to = "unknown"): RegionTranslation => ({
  id,
  ja,
  vi,
  role: "dialogue",
  speaker,
  to,
  style: [],
  seq: 0,
  fixes: [],
});

/** A series far longer than any real one: 1,000 chapters, 300 characters, 200 address rules, 500 terms. */
function hugeMemory(): SeriesMemory {
  let mem = emptyMemory("s", "S");
  const names = Array.from({ length: 300 }, (_, i) => ({ ja: `キャラクター${i}`, vi: `Nhân vật số ${i}`, kind: "character" as const, evidence: "r1", looks: "tall, long black hair, school uniform" }));
  const terms = Array.from({ length: 500 }, (_, i) => ({ ja: `用語${i}`, vi: `thuật ngữ ${i}`, kind: "term" as const, evidence: "r1" }));
  mem = mergePage(mem, "p1", pos(1, 1), notes({ names: [...names, ...terms] }), []).memory;
  mem = {
    ...mem,
    profile: { genres: ["romance", "comedy"], tone: "light", setting: "modern high school", register: "peers use tớ/cậu; juniors call seniors anh/chị", synopsis: "A long premise. ".repeat(10), source: "metadata" },
    readerNotes: "Keep the original names. ".repeat(80),
    address: names.slice(0, 200).map((n, i) => ({ from: n.vi, to: names[(i + 1) % 200].vi, selfVi: "tôi", addressVi: "cậu", status: "auto" as const, knownFrom: pos(1, 1), evidence: [], count: 3 })),
    archive: Array.from({ length: 1000 }, (_, i) => ({ from: pos(i + 1, 1), upTo: pos(i + 1, 20), segment: `Sự kiện chương ${i + 1} `.repeat(12), story: "Câu chuyện dài. ".repeat(80), events: [], model: "m", at: "" })),
  };
  const lines = Array.from({ length: 40 }, (_, i) => line(`r${i + 1}`, "あの時の約束、覚えてる？".repeat(3), "Cậu còn nhớ lời hứa hôm đó không?".repeat(3), `Nhân vật số ${i}`, `Nhân vật số ${i + 1}`));
  return mergePage(mem, "p9", pos(1000, 21), notes(), lines).memory;
}

describe("prompt size per page", () => {
  it("stays far below the 100K long-context tier even for an absurd series and page", () => {
    const mem = hugeMemory();
    const at = pos(1000, 22);
    const split = memoryContextSplit(mem, at);
    // 60 regions, each with three columns of OCR text: more than any real manga page.
    const regions: TextRegion[] = Array.from({ length: 60 }, (_, i) => ({ id: `r${i + 1}`, kind: "bubble", box: { x: 10 * i, y: 10 * i, w: 120, h: 300 }, members: [], score: 0.9, order: i }));
    const preRead = Object.fromEntries(regions.map((r) => [r.id, "どうしてそんなことを言うんだよ、お前は本当に…！".repeat(3)]));
    // Real sizes: the page at the app's 1568 px cap, crops at their 768 px cap (worst case), faces at 128 px.
    const page = png(1120, 1568);
    const crop = png(768, 768);
    const face = png(128, 128);
    const common = { title: "S", position: at, stableMemory: split.pinned, workingMemory: split.working, volatileMemory: volatileContext(mem, at), regions, image: { w: 1000, h: 1400 } };
    // Default reading (ocr+thumb): one thumbnail and up to six face references.
    const thumb = buildUserParts({ ...common, markedPageDataUrl: png(457, 640), crops: [], castRefs: Array.from({ length: 6 }, (_, i) => ({ name: `n${i}`, ja: "名", dataUrl: face })), preRead });
    const ocrThumb = estimateRequestTokens(SYSTEM_PROMPT + ADDRESS_ADDENDUM, thumb);
    // Image reading with a zoomed crop of every region: the largest request the app can build.
    const all = buildUserParts({ ...common, markedPageDataUrl: page, crops: regions.map((r) => ({ id: r.id, dataUrl: crop })), castRefs: [] });
    const imageAll = estimateRequestTokens(SYSTEM_PROMPT + ADDRESS_ADDENDUM, all);
    expect(ocrThumb.images).toBe(7);
    expect(ocrThumb.total).toBeLessThan(25_000);
    expect(imageAll.total).toBeLessThan(REQUEST_TOKEN_GUARD);
    expect(REQUEST_TOKEN_GUARD).toBeLessThan(LONG_CONTEXT_TOKENS);
    // The memory part stays within its budget whatever the length of the series.
    expect(estimateTokens(split.pinned) + estimateTokens(split.working)).toBeLessThanOrEqual(MEMORY_BUDGET.stable + 120);
  });
});

describe("cache-friendly memory split", () => {
  it("keeps the single-block context identical for callers that still use it", () => {
    const mem = hugeMemory();
    const one = stableContext(mem, pos(1000, 22));
    expect(one).toContain("older entries not shown");
    const split = memoryContextSplit(mem, pos(1000, 22));
    // Nothing is locked: everything model-proposed is in the working block.
    expect(split.pinned).toContain("Series profile");
    expect(split.pinned).not.toContain("Nhân vật số");
    expect(split.working).toContain("Nhân vật số");
  });

  it("keeps the cached block byte-identical while the model-proposed part changes page to page", () => {
    let mem = emptyMemory("s", "S");
    mem = mergePage(mem, "p1", pos(1, 1), notes({ names: [{ ja: "陽菜", vi: "Hina", kind: "character", evidence: "r1" }, { ja: "蒼太", vi: "Sota", kind: "character", evidence: "r1" }] }), [line("r1", "お兄ちゃん", "Onii-chan", "Hina", "Sota")]).memory;
    mem = setEntityStatus(mem, "陽菜", "locked");
    const before = memoryContextSplit(mem, pos(1, 2));
    // A new page: a new name, more dialogue, counts move.
    mem = mergePage(mem, "p2", pos(1, 2), notes({ names: [{ ja: "先生", vi: "thầy", kind: "term", evidence: "r2" }] }), [line("r1", "待って", "Đợi đã", "Hina", "Sota"), line("r2", "先生", "Thầy", "Sota", "unknown")]).memory;
    const after = memoryContextSplit(mem, pos(1, 3));
    expect(after.pinned).toBe(before.pinned);
    expect(after.pinned).toContain("Hina");
    expect(after.working).not.toBe(before.working);
  });
});

describe("image size from a data URL", () => {
  it("reads PNG and JPEG headers and prices them like Claude", () => {
    expect(dataUrlSize(png(640, 900))).toEqual({ w: 640, h: 900 });
    // Minimal JPEG: SOI, an APP0 segment, then SOF0 with height 300 and width 200.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x2c, 0, 0xc8, 1, 1, 0x11, 0]);
    expect(dataUrlSize(`data:image/jpeg;base64,${btoa(String.fromCharCode(...jpeg))}`)).toEqual({ w: 200, h: 300 });
    expect(imageTokens({ w: 640, h: 900 })).toBe(768);
    expect(imageTokens({ w: 4000, h: 6000 })).toBeLessThanOrEqual(1600); // downscaled first
    expect(imageTokens(undefined)).toBe(1600); // unknown: the ceiling
  });
});
