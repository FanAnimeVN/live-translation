import type { RGBAImage } from "./erase";
import { atOrBefore, isNamed, type MemoryAddress, type SeriesMemory } from "./memory";
import type { AddressChoice, AddressPair, FlashbackSignal, PageSurround, ReadingPosition, RegionKind, TimeEntry } from "./types";

/** The time frame of everything that is not inside a flashback. */
export const PRESENT = "present";

/**
 * Points of the page score (proposal, Algorithm 1). The visual signal is capped at 2 and the
 * threshold is 3, so a dark page alone is never a flashback: dark surrounds also mean night,
 * action or a title page (reports/Task 4 - Flashback gutter.md).
 */
export interface FlashbackWeights {
  dark: number;
  narration: number;
  address: number;
  pastInBubble: number;
  presentIncident: number;
  threshold: number;
}

/**
 * Proposal slide 10. A grid search on 22 books left them unchanged; on 30 held-out books they reach
 * P 0.94 / R 0.27 against labels that seem chosen by keyword (reports/Task 5 - Flashback tuning.md).
 */
export const FLASHBACK_WEIGHTS: FlashbackWeights = { dark: 2, narration: 3, address: 1, pastInBubble: -2, presentIncident: -1, threshold: 3 };

const DARK = 70;
const LIGHT = 190;
/** A row or column this share of one tone is a gutter (gutter_bench.py, detector C). */
const GUTTER_TONE = 0.97;
/** Measured on 21,204 Manga109 half pages against a dark-surround proxy: F1 0.68 (Task 4). */
const RING_DARK = 0.3;
const GUTTER_DARK = 0.5;
/** A jump in the dark share of the gutters from the previous page: the "tone change" of slide 10. */
const TONE_CHANGE = 0.4;

interface Gray {
  w: number;
  h: number;
  v: Uint8Array;
}

/** Quarter-size grey, averaged per 4×4 block (the benchmark decoded JPEGs at 1/4 the same way). */
function quarterGray(img: RGBAImage, x0: number, x1: number): Gray {
  const w = Math.max(1, (x1 - x0) >> 2);
  const h = Math.max(1, img.height >> 2);
  const v = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let yy = y * 4; yy < Math.min(img.height, (y + 1) * 4); yy++) {
        for (let xx = x0 + x * 4; xx < Math.min(x1, x0 + (x + 1) * 4); xx++) {
          const p = (yy * img.width + xx) * 4;
          sum += 0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2];
          n++;
        }
      }
      v[y * w + x] = n ? Math.round(sum / n) : 255;
    }
  }
  return { w, h, v };
}

/** Detector A: share of dark pixels in the outer 4% ring of the page. */
function ringDark(g: Gray): number {
  const m = Math.max(4, Math.floor(0.04 * Math.min(g.w, g.h)));
  let dark = 0;
  let all = 0;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (y >= m && y < g.h - m && x >= m && x < g.w - m) continue;
      all++;
      if (g.v[y * g.w + x] < DARK) dark++;
    }
  }
  return all ? dark / all : 0;
}

/** Detector C: recursive XY cut; the dark share of all the gutter area it finds. */
function gutterDark(g: Gray): number {
  const minT = Math.max(2, Math.round(0.008 * g.h));
  const area = [0, 0];
  const cut = (y0: number, y1: number, x0: number, x1: number, rows: boolean, depth: number) => {
    if (y1 - y0 < minT || x1 - x0 < minT || depth > 4) return;
    const n = rows ? y1 - y0 : x1 - x0;
    const span = rows ? x1 - x0 : y1 - y0;
    const tone = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let d = 0;
      let l = 0;
      for (let j = 0; j < span; j++) {
        const c = rows ? g.v[(y0 + i) * g.w + x0 + j] : g.v[(y0 + j) * g.w + x0 + i];
        if (c < DARK) d++;
        else if (c > LIGHT) l++;
      }
      tone[i] = d >= GUTTER_TONE * span ? 1 : l >= GUTTER_TONE * span ? 2 : 0;
    }
    const segs: Array<[number, number]> = [];
    let start = 0;
    for (let i = 0; i < n; ) {
      let j = i;
      while (j < n && tone[j] === tone[i]) j++;
      if (tone[i] && j - i >= minT) {
        area[tone[i] - 1] += (j - i) * span;
        if (i > start) segs.push([start, i]);
        start = j;
      }
      i = j;
    }
    if (start < n) segs.push([start, n]);
    if (segs.length === 1 && segs[0][0] === 0 && segs[0][1] === n && depth > 0) return;
    for (const [a, b] of segs) {
      if (rows) cut(y0 + a, y0 + b, x0, x1, false, depth + 1);
      else cut(y0, y1, x0 + a, x0 + b, true, depth + 1);
    }
  };
  cut(0, g.h, 0, g.w, true, 0);
  const total = area[0] + area[1];
  return total ? area[0] / total : 0;
}

/** How dark the page's surround is. A double-page spread is judged per half: one dark half is enough. */
export function pageSurround(img: RGBAImage): PageSurround {
  const halves: Array<[number, number]> = img.width > img.height * 1.05 ? [[0, img.width >> 1], [img.width >> 1, img.width]] : [[0, img.width]];
  let best: PageSurround = { ring: 0, gutter: 0, dark: false };
  for (const [a, b] of halves) {
    const g = quarterGray(img, a, b);
    const ring = ringDark(g);
    const gutter = gutterDark(g);
    const dark = ring > RING_DARK && gutter > GUTTER_DARK;
    if ((dark && !best.dark) || (dark === best.dark && gutter > best.gutter)) best = { ring, gutter, dark };
  }
  return best;
}

const NUM = "[0-9一二三四五六七八九十百数何]+";
/** Words that place a passage before the story's now. Matched on NFKC text. */
const LOOK_BACK = new RegExp(
  `${NUM}年前|${NUM}[ヶかカヵ]月前|昔|むかし|あの頃|あのころ|当時|幼い頃|小さい頃|子供の頃|子どもの頃|ガキの頃|少年時代|少女時代|学生時代|高校時代|中学時代|回想|遠い日|かつて|あの日|あの時|あのとき|思い出|去年|昨年`,
);
/** Words that bring the narration back to the story's now. */
const LOOK_NOW = new RegExp(`現在|現代|そして今|今では|話を戻|時は戻|${NUM}年後`);
/** An incident happening now: the darkness of a power cut or a night, not of a memory. */
const PRESENT_INCIDENT = /今夜|今朝|今日|停電|たった今|今すぐ|真っ暗|夜中/;

const HONORIFICS = ["ちゃん", "くん", "さん", "さま", "先輩", "先生", "君", "様", "殿"];

function splitCall(call: string): { stem: string; hon: string } {
  const c = call.normalize("NFKC").trim();
  const hon = HONORIFICS.find((h) => c.endsWith(h) && c.length > h.length) ?? "";
  return { stem: hon ? c.slice(0, -hon.length) : c, hon };
}

/**
 * A known character called differently from every way the present ledger knows ("健太先生" in the
 * ledger, "健太くん" on this page). It compares the Japanese because the Vietnamese does not exist
 * yet when the page is scored, before translation. Returns the form found.
 */
export function addressShift(texts: string[], calls: string[]): string | undefined {
  const known = calls.map(splitCall).filter((c) => c.stem.length >= 2);
  for (const raw of texts) {
    const text = raw.normalize("NFKC");
    for (const { stem } of known) {
      for (let i = text.indexOf(stem); i >= 0; i = text.indexOf(stem, i + 1)) {
        const after = text.slice(i + stem.length);
        const hon = HONORIFICS.find((h) => after.startsWith(h)) ?? (/^(?:$|[、。!?…,.\s])/.test(after) ? "" : undefined);
        if (hon === undefined) continue;
        if (!known.some((k) => k.stem === stem && k.hon === hon)) return stem + hon;
      }
    }
  }
  return undefined;
}

export interface FlashbackCues {
  surround: PageSurround;
  /** Gutter darkness of the previous page, for the tone change. */
  prevGutter?: number;
  /** The page's text read before translating, with where it sits. */
  lines: Array<{ kind: RegionKind; ja: string }>;
  /** Vocatives the present ledger knows (`call`). */
  calls?: string[];
}

export interface FlashbackScore {
  score: number;
  flashback: boolean;
  signals: FlashbackSignal[];
  surround: PageSurround;
  /** Whether any text was available to the score. */
  textRead: boolean;
  /** Narration brings the story back to now. */
  lookNow: boolean;
  /** Nothing on the page looks back: no dark surround and no past words anywhere. */
  noLookBack: boolean;
}

const firstMatch = (texts: string[], re: RegExp) => {
  for (const t of texts) {
    const m = t.match(re);
    if (m) return m[0];
  }
  return undefined;
};

/** Algorithm 1: the score of one page, from what is known before it is translated. */
export function scoreFlashback(cues: FlashbackCues, w: FlashbackWeights = FLASHBACK_WEIGHTS): FlashbackScore {
  const text = (k: RegionKind) => cues.lines.filter((l) => l.kind === k && l.ja.trim()).map((l) => l.ja.normalize("NFKC"));
  const free = text("free");
  const bubble = text("bubble");
  const signals: FlashbackSignal[] = [];
  const add = (id: FlashbackSignal["id"], points: number, evidence: string) => {
    if (points) signals.push({ id, points, evidence });
  };
  const { surround } = cues;
  const change = cues.prevGutter !== undefined && surround.gutter - cues.prevGutter >= TONE_CHANGE;
  const visual = surround.dark || change;
  if (visual) add("dark", w.dark, surround.dark ? `viền ${surround.ring.toFixed(2)}, rãnh ${surround.gutter.toFixed(2)}` : `rãnh tối lên ${surround.gutter.toFixed(2)}`);
  const back = firstMatch(free, LOOK_BACK);
  if (back) add("narration", w.narration, back);
  const shift = cues.calls?.length ? addressShift(bubble, cues.calls) : undefined;
  if (shift) add("address", w.address, shift);
  const past = firstMatch(bubble, LOOK_BACK);
  if (past && !back && !visual) add("past-in-bubble", w.pastInBubble, past);
  const incident = firstMatch([...free, ...bubble], PRESENT_INCIDENT);
  if (incident && !back) add("present-incident", w.presentIncident, incident);
  const score = signals.reduce((s, x) => s + x.points, 0);
  return {
    score,
    flashback: score >= w.threshold,
    signals,
    surround,
    textRead: free.length + bubble.length > 0,
    lookNow: !!firstMatch(free, LOOK_NOW),
    noLookBack: !visual && !back && !past,
  };
}

/** The latest time entry strictly before `pos`: page order, not the order pages were translated in. */
export function timeBefore(mem: SeriesMemory, pos: ReadingPosition): TimeEntry | undefined {
  let best: TimeEntry | undefined;
  for (const e of mem.timeline ?? []) {
    if (atOrBefore(pos, e.pos)) continue;
    if (!best || atOrBefore(best.pos, e.pos)) best = e;
  }
  return best;
}

/**
 * Algorithm 2A. Score ≥ threshold opens a flashback with its own frame: the ledger of the present
 * is saved untouched because rules are stored per frame, and only the open frame is read. Points
 * towards the exit add up over the pages of the flashback: back to white +2, narration back to now
 * +3, a page with no look back +1; at the threshold the present is restored. A new chapter always
 * starts in the present.
 */
export function advanceTime(prev: TimeEntry | undefined, s: FlashbackScore, page: { pageId: string; pos: ReadingPosition }, w: FlashbackWeights = FLASHBACK_WEIGHTS): TimeEntry {
  const base = { pageId: page.pageId, pos: page.pos, score: s.score, signals: s.signals, surround: s.surround, textRead: s.textRead };
  const open = prev?.scene === "flashback" && prev.pos.chapter === page.pos.chapter ? prev : undefined;
  if (!open) {
    if (!s.flashback) return { ...base, scene: "present", frame: PRESENT, exit: 0 };
    return { ...base, scene: "flashback", frame: `flashback:${page.pos.chapter}.${page.pos.page}`, exit: 0 };
  }
  if (s.flashback) return { ...base, scene: "flashback", frame: open.frame, exit: 0 };
  const signals = [...s.signals];
  let exit = open.exit;
  const out = (points: number, evidence: string) => {
    exit += points;
    signals.push({ id: "exit", points, evidence });
  };
  if (open.surround.dark && !s.surround.dark) out(2, "viền sáng trở lại");
  if (s.lookNow) out(3, "lời dẫn về hiện tại");
  if (s.noLookBack) out(1, "trang không nhìn lại quá khứ");
  if (exit >= w.threshold) return { ...base, signals, scene: "present", frame: PRESENT, exit: 0 };
  return { ...base, signals, scene: "flashback", frame: open.frame, exit };
}

/** Vietnamese block for the prompt: the time frame decided before the model reads the page. */
export function timeContext(e: TimeEntry, prev?: TimeEntry): string {
  if (e.scene === "flashback")
    return `TIME FRAME of this page: FLASHBACK, a scene in the past (${e.signals.map((s) => s.evidence).join("; ") || "continues"}). The address rules and recent dialogue above belong to this flashback only; rules of the present were withheld on purpose, because people may have addressed each other differently back then. Decide any other pair from what this page shows.`;
  if (prev?.scene === "flashback") return "TIME FRAME of this page: PRESENT, back from a flashback. The address rules above are those of the present; do not carry over pairs used in the flashback.";
  return "TIME FRAME of this page: PRESENT.";
}

/** Algorithm 2B: confidence below this means a neutral pair and [Needs Review]. Not tuned yet: no address labels exist. */
export const ADDRESS_THETA = 0.6;
export const NEUTRAL_PAIR = { self: "tôi", address: "bạn" };

/** How far a rule can be trusted: one sighting passes θ, each contradiction costs more than a sighting gives. */
export function pairConfidence(a: MemoryAddress): number {
  if (a.status === "locked" || a.status === "confirmed") return 1;
  return Math.max(0, Math.min(0.95, 0.6 + 0.1 * ((a.count ?? 1) - 1) - 0.2 * (a.conflicts ?? 0)));
}

/** The directed rule for this pair in this time frame and known at this position. Never the reverse pair. */
export function addressRule(mem: SeriesMemory, pos: ReadingPosition, frame: string, from: string, to: string): MemoryAddress | undefined {
  return mem.address.find((a) => a.from === from && a.to === to && a.status !== "rejected" && (a.frame ?? PRESENT) === frame && atOrBefore(a.knownFrom, pos));
}

const same = (a?: string, b?: string) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Algorithm 2B for one line that uses a pair: 1 the reader's lock, 2 a ledger rule at or above θ,
 * 3 the model's own reading at or above θ, written to the ledger with its evidence, 4 otherwise a
 * neutral pair and a review flag, and nothing is written. An unknown speaker or listener is case 4:
 * the system never guesses who is talking to whom. Lines without a pair need no choice.
 */
export function chooseAddress(mem: SeriesMemory, pos: ReadingPosition, frame: string, line: { speaker: string; to: string; pair?: AddressPair }, theta = ADDRESS_THETA): AddressChoice | undefined {
  const { pair } = line;
  if (!pair?.self && !pair?.address) return undefined;
  const known = isNamed(line.speaker) && isNamed(line.to);
  const rule = known ? addressRule(mem, pos, frame, line.speaker, line.to) : undefined;
  if (rule && (rule.selfVi || rule.addressVi)) {
    const confidence = pairConfidence(rule);
    const self = rule.selfVi ?? pair.self;
    const address = rule.addressVi ?? pair.address;
    if (rule.status === "locked" || rule.status === "confirmed") return { source: "locked", self, address, confidence, needsReview: false, write: false };
    if (confidence >= theta) return { source: "ledger", self, address, confidence, needsReview: false, write: true };
  }
  const conf = pair.conf ?? 0;
  if (known && conf >= theta) return { source: "inferred", self: pair.self, address: pair.address, confidence: conf, needsReview: false, write: true };
  return { source: "neutral", ...NEUTRAL_PAIR, confidence: conf, needsReview: true, write: false };
}

/** The line was written with another pair than the one chosen for it. */
export const pairDiffers = (pair: AddressPair | undefined, c: AddressChoice) => (!!pair?.self && !!c.self && !same(pair.self, c.self)) || (!!pair?.address && !!c.address && !same(pair.address, c.address));
