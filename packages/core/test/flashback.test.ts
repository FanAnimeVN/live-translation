import { describe, expect, it } from "vitest";
import {
  addressRule,
  addressShift,
  advanceTime,
  chooseAddress,
  emptyMemory,
  mergePage,
  pageSurround,
  pairConfidence,
  pairDiffers,
  parseRegionObject,
  scoreFlashback,
  setEntityStatus,
  stableContext,
  timeBefore,
  volatileContext,
  type FlashbackCues,
  type PageNotes,
  type PageSurround,
  type RegionTranslation,
  type SeriesMemory,
  type TimeEntry,
} from "../src";

const white: PageSurround = { ring: 0.02, gutter: 0.05, dark: false };
const black: PageSurround = { ring: 0.8, gutter: 0.9, dark: true };
const pos = (page: number, chapter = 1) => ({ chapter, page });
const cues = (over: Partial<FlashbackCues>): FlashbackCues => ({ surround: white, lines: [], ...over });
const notes = (over: Partial<PageNotes> = {}): PageNotes => ({ names: [], address: [], missed: [], ...over });
const ids = (s: { signals: Array<{ id: string }> }) => s.signals.map((x) => x.id);
const step = (prev: TimeEntry | undefined, c: Partial<FlashbackCues>, page: number, chapter = 1) => advanceTime(prev, scoreFlashback(cues(c)), { pageId: `p${page}`, pos: pos(page, chapter) });

describe("Algorithm 1: page score", () => {
  it("a dark page alone scores 2 and is never a flashback", () => {
    const s = scoreFlashback(cues({ surround: black }));
    expect(s.score).toBe(2);
    expect(s.flashback).toBe(false);
  });

  it("dark surround plus narration that looks back is a flashback", () => {
    const s = scoreFlashback(cues({ surround: black, lines: [{ kind: "free", ja: "10年前" }] }));
    expect(s.score).toBe(5);
    expect(s.flashback).toBe(true);
  });

  it("reads full-width digits and kanji numbers", () => {
    expect(scoreFlashback(cues({ lines: [{ kind: "free", ja: "１０年前の夏" }] })).flashback).toBe(true);
    expect(scoreFlashback(cues({ lines: [{ kind: "free", ja: "三年前" }] })).flashback).toBe(true);
  });

  it("past words only in a bubble on a white page are a story told in the present", () => {
    const s = scoreFlashback(cues({ lines: [{ kind: "bubble", ja: "子供の頃はよく遊んだ" }] }));
    expect(s.score).toBe(-2);
    expect(ids(s)).toEqual(["past-in-bubble"]);
  });

  it("the bubble penalty does not apply on a dark page", () => {
    expect(ids(scoreFlashback(cues({ surround: black, lines: [{ kind: "bubble", ja: "あの頃は" }] })))).toEqual(["dark"]);
  });

  it("a dark page with a present incident stays below the threshold", () => {
    const s = scoreFlashback(cues({ surround: black, lines: [{ kind: "bubble", ja: "停電だ！" }] }));
    expect(s.score).toBe(1);
  });

  it("a jump in gutter darkness counts as the visual signal, once", () => {
    const s = scoreFlashback(cues({ surround: { ring: 0.1, gutter: 0.7, dark: false }, prevGutter: 0.1 }));
    expect(s.score).toBe(2);
  });

  it("uses the vocative shift against the present ledger", () => {
    expect(addressShift(["健太くん、待って"], ["健太先生"])).toBe("健太くん");
    expect(addressShift(["健太先生、待って"], ["健太先生"])).toBeUndefined();
    expect(addressShift(["健太！"], ["健太先生"])).toBe("健太");
    // A name inside a sentence is not a vocative.
    expect(addressShift(["健太が来た"], ["健太先生"])).toBeUndefined();
    const s = scoreFlashback(cues({ surround: black, lines: [{ kind: "bubble", ja: "健太くん" }], calls: ["健太先生"] }));
    expect(s.score).toBe(3);
  });
});

describe("pageSurround", () => {
  const page = (w: number, h: number, paint: (x: number, y: number) => number) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = paint(x, y);
        data.set([v, v, v, 255], (y * w + x) * 4);
      }
    return { width: w, height: h, data } as never;
  };
  const frames = (x: number, y: number, ground: number) => {
    const inPanel = x > 40 && x < 360 && ((y > 40 && y < 270) || (y > 330 && y < 560));
    return inPanel ? 150 : ground;
  };

  it("flags a black surround and not a white one", () => {
    expect(pageSurround(page(400, 600, (x, y) => frames(x, y, 0))).dark).toBe(true);
    expect(pageSurround(page(400, 600, (x, y) => frames(x, y, 255))).dark).toBe(false);
  });

  it("judges a spread per half", () => {
    const spread = page(800, 600, (x, y) => (x < 400 ? frames(x, y, 255) : frames(x - 400, y, 0)));
    expect(pageSurround(spread).dark).toBe(true);
  });
});

describe("Algorithm 2A: frames over time", () => {
  it("pushes on a score of 3, keeps the frame, pops when the exit reaches 3", () => {
    const a = step(undefined, {}, 1);
    expect(a.scene).toBe("present");
    const b = step(a, { surround: black, lines: [{ kind: "free", ja: "十年前" }] }, 2);
    expect(b.scene).toBe("flashback");
    const c = step(b, { surround: black }, 3);
    expect([c.scene, c.frame]).toEqual(["flashback", b.frame]);
    // Back to white gives 2, a page that does not look back gives 1.
    const d = step(c, {}, 4);
    expect([d.scene, d.frame, d.exit]).toEqual(["present", "present", 0]);
  });

  it("narration back to now ends a flashback at once", () => {
    const b = step(undefined, { lines: [{ kind: "free", ja: "五年前" }] }, 1);
    expect(step(b, { lines: [{ kind: "free", ja: "そして現在" }] }, 2).scene).toBe("present");
  });

  it("a flashback opened by text alone ends after three pages without a look back", () => {
    let e = step(undefined, { lines: [{ kind: "free", ja: "五年前" }] }, 1);
    e = step(e, {}, 2);
    e = step(e, {}, 3);
    expect(e.scene).toBe("flashback");
    expect(step(e, {}, 4).scene).toBe("present");
  });

  it("a new chapter starts in the present", () => {
    const b = step(undefined, { lines: [{ kind: "free", ja: "五年前" }] }, 9);
    expect(step(b, {}, 1, 2).scene).toBe("present");
  });

  it("two flashbacks get separate frames", () => {
    const a = step(undefined, { lines: [{ kind: "free", ja: "五年前" }] }, 1);
    const present = step(a, { lines: [{ kind: "free", ja: "現在" }] }, 2);
    const b = step(present, { lines: [{ kind: "free", ja: "昔" }] }, 3);
    expect(b.frame).not.toBe(a.frame);
  });
});

describe("ledger per time frame", () => {
  const flash: TimeEntry = { pageId: "p2", pos: pos(2), scene: "flashback", frame: "flashback:1.2", score: 5, exit: 0, signals: [], surround: black, textRead: true };
  const present: TimeEntry = { ...flash, pageId: "p3", pos: pos(3), scene: "present", frame: "present", score: 0 };
  const rule = (self: string, addr: string) => notes({ address: [{ from: "Kenta", to: "Haru", self_vi: self, address_vi: addr, evidence: "r1" }] });
  const line = (id: string, vi: string): RegionTranslation => ({ id, ja: "あ", vi, role: "dialogue", speaker: "Kenta", to: "Haru", style: [], seq: 1, fixes: [] });
  const build = (): SeriesMemory => {
    let m = emptyMemory("s", "S");
    m = mergePage(m, "p1", pos(1), rule("thầy", "em"), [line("r1", "Thầy đây")]).memory;
    m = mergePage(m, "p2", pos(2), rule("tớ", "cậu"), [line("r1", "Tớ đây")], flash).memory;
    return mergePage(m, "p3", pos(3), notes(), [line("r1", "Thầy về")], present).memory;
  };

  it("a flashback does not contradict the present rule", () => {
    const m = build();
    const now = addressRule(m, pos(3), "present", "Kenta", "Haru");
    expect(now?.selfVi).toBe("thầy");
    expect(now?.conflicts).toBeUndefined();
    expect(addressRule(m, pos(3), flash.frame, "Kenta", "Haru")?.selfVi).toBe("tớ");
  });

  it("without frames the same pages contradict each other (the flat memory)", () => {
    let m = emptyMemory("s", "S");
    m = mergePage(m, "p1", pos(1), rule("thầy", "em"), []).memory;
    m = mergePage(m, "p2", pos(2), rule("tớ", "cậu"), []).memory;
    expect(m.address).toHaveLength(1);
    expect(m.address[0].conflicts).toBe(1);
  });

  it("each frame sees only its own rules and lines", () => {
    const m = build();
    const past = stableContext(m, pos(9), undefined, flash.frame);
    expect(past).toContain('self "tớ"');
    expect(past).not.toContain('self "thầy"');
    const now = stableContext(m, pos(9), undefined, "present");
    expect(now).toContain('self "thầy"');
    expect(now).not.toContain('self "tớ"');
    expect(volatileContext(m, pos(9), undefined, { frame: "present" })).not.toContain("Tớ đây");
    expect(volatileContext(m, pos(9), undefined, { frame: flash.frame })).not.toContain("Thầy đây");
  });

  it("without a frame every rule is shown, as before", () => {
    expect(stableContext(build(), pos(9))).toContain('self "tớ"');
  });

  it("the page before a position sets the state, whatever order pages were read in", () => {
    const m = build();
    expect(timeBefore(m, pos(3))?.frame).toBe(flash.frame);
    expect(timeBefore(m, pos(2))).toBeUndefined();
  });

  it("re-translating a page replaces its entry", () => {
    const m = mergePage(build(), "p2", pos(2), notes(), [], flash).memory;
    expect(m.timeline?.filter((e) => e.pageId === "p2")).toHaveLength(1);
  });

  it("the reverse pair is a separate rule", () => {
    expect(addressRule(build(), pos(3), "present", "Haru", "Kenta")).toBeUndefined();
  });
});

describe("Algorithm 2B: choose the pair", () => {
  const mem = (status: "auto" | "locked", extra = {}): SeriesMemory => ({
    ...emptyMemory("s", "S"),
    address: [{ from: "A", to: "B", selfVi: "anh", addressVi: "em", status, knownFrom: pos(1), evidence: [], count: 1, ...extra }],
  });
  const line = (pair: { self?: string; address?: string; conf?: number } | undefined, speaker = "A", to = "B") => ({ speaker, to, pair });
  const asked = { self: "tớ", address: "cậu", conf: 0.9 };

  it("a line with no pair needs no choice", () => {
    expect(chooseAddress(mem("auto"), pos(2), "present", line(undefined))).toBeUndefined();
  });

  it("the reader's lock beats the model", () => {
    const c = chooseAddress(mem("locked"), pos(2), "present", line(asked))!;
    expect([c.source, c.self, c.address, c.write]).toEqual(["locked", "anh", "em", false]);
    expect(pairDiffers(asked, c)).toBe(true);
  });

  it("a ledger rule at or above theta wins over the model", () => {
    const c = chooseAddress(mem("auto"), pos(2), "present", line(asked))!;
    expect([c.source, c.self]).toEqual(["ledger", "anh"]);
  });

  it("a contradicted rule falls below theta and the model's confident reading is used", () => {
    const m = mem("auto", { conflicts: 2 });
    expect(pairConfidence(m.address[0])).toBeLessThan(0.6);
    expect(chooseAddress(m, pos(2), "present", line(asked))!.source).toBe("inferred");
  });

  it("a confident new pair is written; an unsure one is neutral, flagged and not written", () => {
    const empty = emptyMemory("s", "S");
    expect(chooseAddress(empty, pos(2), "present", line(asked))).toMatchObject({ source: "inferred", write: true, needsReview: false });
    expect(chooseAddress(empty, pos(2), "present", line({ ...asked, conf: 0.3 }))).toMatchObject({ source: "neutral", self: "tôi", address: "bạn", write: false, needsReview: true });
  });

  it("never guesses when the speaker or listener is unknown", () => {
    const empty = emptyMemory("s", "S");
    expect(chooseAddress(empty, pos(2), "present", line(asked, "unknown"))).toMatchObject({ source: "neutral", needsReview: true });
    expect(chooseAddress(empty, pos(2), "present", line(asked, "(girl, short hair)"))).toMatchObject({ source: "neutral", needsReview: true });
  });

  it("a rule of another time frame is not used", () => {
    const m = mem("auto", { frame: "flashback:1.2" });
    expect(chooseAddress(m, pos(3), "present", line(asked))!.source).toBe("inferred");
  });

  it("a rule learned after this page is not used", () => {
    expect(chooseAddress(mem("auto", { knownFrom: pos(9) }), pos(2), "present", line(asked))!.source).toBe("inferred");
  });

  it("keeps the reader's status API working on a memory with frames", () => {
    expect(setEntityStatus(mem("auto"), "x", "locked").address).toHaveLength(1);
  });
});

describe("the pair in a model line", () => {
  const ids_ = new Set(["r1"]);
  it("is read and clamped", () => {
    const t = parseRegionObject({ id: "r1", ja: "あ", vi: "b", self_vi: "tớ", address_vi: "cậu", conf: 1.4 }, ids_, 0)!;
    expect(t.pair).toEqual({ self: "tớ", address: "cậu", conf: 1 });
  });
  it("is absent when the model gives none, and a bad conf is ignored", () => {
    expect(parseRegionObject({ id: "r1", ja: "あ", vi: "b" }, ids_, 0)!.pair).toBeUndefined();
    expect(parseRegionObject({ id: "r1", ja: "あ", vi: "b", self_vi: "tớ", conf: "cao" }, ids_, 0)!.pair?.conf).toBeUndefined();
  });
});
