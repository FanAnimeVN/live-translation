import { z } from "zod";
import { ROLES, type NameKind, type PageNotes, type RegionTranslation, type Role } from "./types";

const str = z.preprocess((v) => (v == null ? "" : typeof v === "string" ? v : String(v)), z.string());

const RegionLine = z.object({
  id: str,
  ja: str.optional(),
  vi: str.optional(),
  role: str.optional(),
  speaker: str.optional(),
  to: str.optional(),
  addressee: str.optional(),
  style: z.array(str).optional(),
  self_vi: str.optional(),
  address_vi: str.optional(),
  conf: z.preprocess((v) => (typeof v === "number" ? v : undefined), z.number().optional()),
});

const NAME_KINDS: NameKind[] = ["character", "place", "org", "term", "other"];

const NotesLine = z.object({
  type: z.literal("notes"),
  names: z
    .array(
      z.object({ ja: str, vi: str, kind: str.optional(), evidence: str.optional(), note: str.optional(), looks: str.optional(), gender: str.optional(), face: z.unknown().optional(), was: str.optional() }),
    )
    .optional(),
  address: z
    .array(
      z.object({
        from: str,
        to: str,
        call: str.optional(),
        self_vi: str.optional(),
        address_vi: str.optional(),
        evidence: str.optional(),
      }),
    )
    .optional(),
  missed: z.array(z.object({ ja: str, vi: str.optional(), near: str.optional(), role: str.optional(), box: z.array(z.number()).optional() })).optional(),
  series: z.object({ genre: z.array(str).optional(), genres: z.array(str).optional(), tone: str.optional(), setting: str.optional() }).optional(),
  // A malformed recall/ps never costs the page its names and address notes.
  recall: z.unknown().optional(),
  ps: z.unknown().optional(),
});

const Recall = z.object({ regions: z.array(str), who: z.array(str).optional(), keys: z.array(str).optional() });
const Ps = z.array(z.object({ region: str, card: str, label: str.optional() }));

/** Trimmed, unique, non-empty strings (at most `max`). */
const list = (xs: string[] | undefined, max: number) => [...new Set((xs ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, max);

export function isNotesObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "notes";
}

/** Validate one streamed region object; unknown ids and malformed objects are rejected. */
export function parseRegionObject(value: unknown, validIds: ReadonlySet<string>, seq: number): RegionTranslation | null {
  const parsed = RegionLine.safeParse(value);
  if (!parsed.success) return null;
  const v = parsed.data;
  const id = v.id.trim();
  if (!validIds.has(id)) return null;
  const role = (ROLES as readonly string[]).includes(v.role ?? "") ? (v.role as Role) : "dialogue";
  const ja = (v.ja ?? "").trim();
  let vi = (v.vi ?? "").trim();
  const fixes: string[] = [];
  const stacked = fixHonorificStacking(vi);
  if (stacked.text !== vi) {
    vi = stacked.text;
    fixes.push("honorific-no-stack");
  }
  const paused = pauseAfterPhrase(vi);
  if (paused !== vi) {
    vi = paused;
    fixes.push("pause-after-phrase");
  }
  return {
    id,
    ja,
    vi,
    role: ja || vi ? role : "none",
    speaker: clean(v.speaker),
    to: clean(v.to ?? v.addressee),
    style: (v.style ?? []).map((s) => s.trim()).filter(Boolean),
    seq,
    fixes,
    ...(v.self_vi?.trim() || v.address_vi?.trim()
      ? { pair: { self: v.self_vi?.trim() || undefined, address: v.address_vi?.trim() || undefined, ...(v.conf !== undefined && { conf: Math.max(0, Math.min(1, v.conf)) }) } }
      : {}),
  };
}

/** A per-mille [x0, y0, x1, y1] box that is inside the page and not degenerate, else undefined. */
function faceBox(v: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && n >= 0 && n <= 1000)) return undefined;
  const [x0, y0, x1, y1] = v as number[];
  return x1 - x0 >= 10 && y1 - y0 >= 10 ? [x0, y0, x1, y1] : undefined;
}

export function parseNotesObject(value: unknown): PageNotes | null {
  const parsed = NotesLine.safeParse(value);
  if (!parsed.success) return null;
  const n = parsed.data;
  const recall = Recall.safeParse(n.recall);
  const regions = recall.success ? list(recall.data.regions, 3) : [];
  const ps = Ps.safeParse(n.ps);
  return {
    ...(regions.length && recall.success
      ? { recall: { regions, who: list(recall.data.who, 6).filter((w) => !/^unknown$/i.test(w)), keys: list(recall.data.keys, 8) } }
      : {}),
    ...(ps.success && ps.data.length
      ? { ps: ps.data.filter((p) => p.region.trim() && p.card.trim()).map((p) => ({ region: p.region.trim(), card: p.card.trim(), label: p.label?.trim() || undefined })) }
      : {}),
    names: (n.names ?? [])
      .filter((x) => x.ja.trim() && x.vi.trim())
      .map((x) => ({
        ja: x.ja.trim(),
        vi: x.vi.trim(),
        kind: (NAME_KINDS as string[]).includes(x.kind ?? "") ? (x.kind as NameKind) : "other",
        evidence: (x.evidence ?? "").trim(),
        note: x.note?.trim() || undefined,
        // A label for someone not yet named, e.g. "(girl, short hair)", is not a description of this character.
        ...(x.kind === "character" && x.looks?.trim() && !/[()]/.test(x.looks) && { looks: x.looks.trim().slice(0, 80) }),
        ...(x.kind === "character" && (x.gender === "female" || x.gender === "male") && { gender: x.gender }),
        ...(x.kind === "character" && faceBox(x.face) && { face: faceBox(x.face) }),
        ...(x.kind === "character" && /^\(.+\)$/.test(x.was?.trim() ?? "") && { was: x.was!.trim() }),
      })),
    address: (n.address ?? [])
      .filter((x) => x.from.trim() && x.to.trim())
      .map((x) => ({
        from: x.from.trim(),
        to: x.to.trim(),
        call: x.call?.trim() || undefined,
        self_vi: x.self_vi?.trim() || undefined,
        address_vi: x.address_vi?.trim() || undefined,
        evidence: (x.evidence ?? "").trim(),
      })),
    missed: (n.missed ?? [])
      .filter((x) => x.ja.trim())
      .map((x) => ({
        ja: x.ja.trim(),
        vi: (x.vi ?? "").trim(),
        near: x.near?.trim() || undefined,
        role: (ROLES as readonly string[]).includes(x.role ?? "") ? (x.role as Role) : undefined,
        box: permilleBox(x.box),
      })),
    series: n.series
      ? {
          genres: (n.series.genres ?? n.series.genre ?? []).map((g) => g.trim()).filter(Boolean).slice(0, 5),
          tone: n.series.tone?.trim() || undefined,
          setting: n.series.setting?.trim() || undefined,
        }
      : undefined,
  };
}

/**
 * Rules the model sometimes breaks that the geometry can settle: words in a speech
 * bubble are spoken (a scream is still a line to letter), never a drawn sound effect.
 */
export function applyRegionRules(t: RegionTranslation, region: { kind: "bubble" | "free" } | undefined): RegionTranslation {
  if (t.role === "sfx" && region?.kind === "bubble") return { ...t, role: "dialogue", fixes: [...t.fixes, "bubble-not-sfx"] };
  return t;
}

/** A per-mille [x0, y0, x1, y1] box, or undefined when malformed or empty. */
function permilleBox(b: number[] | undefined): [number, number, number, number] | undefined {
  if (!b || b.length !== 4 || !b.every(Number.isFinite)) return undefined;
  const [x0, y0, x1, y1] = b.map((v) => Math.max(0, Math.min(1000, v)));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : undefined;
}

const clean = (s: string | undefined) => {
  const t = (s ?? "").trim();
  return t && !/^(unknown|không rõ|n\/a|none|\?)$/i.test(t) ? t : "unknown";
};

// A retained sibling vocative already carries its title. Remove a Vietnamese
// kinship word stacked directly in front of it ("chị nee-chan" -> "nee-chan").
// A comma breaks the stack ("anh, onii-chan" stays: there "anh" is a pronoun).
const SIBLING_VOCATIVE = String.raw`(?:o?nee|o?nii)-(?:chan|san|sama|chama)`;
const STACK = new RegExp(
  String.raw`(^|[\s"“'‘(\[«…—-])(chị\s+gái|chị|anh\s+trai|anh)\s+(${SIBLING_VOCATIVE})(?=$|[\s,.!?…~"”'’)\]»:;-])`,
  "giu",
);

export function fixHonorificStacking(text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(STACK, (_m, lead: string, title: string, vocative: string) => {
    count++;
    const capital = title[0] !== title[0].toLowerCase();
    const v = capital ? vocative[0].toUpperCase() + vocative.slice(1) : vocative;
    return lead + v;
  });
  return { text: out, count };
}

// A pause that opens a Japanese line (・・・いいわ！) reads in Vietnamese after the first phrase
// ("Được thôi...!"), not before it ("...Được thôi!"). The model keeps the source's order, so the line is
// fixed after it comes back: the dots stay, only their place changes.
const LEAD_PAUSE = /^[ \t]*(\.{2,}|…+|‥+|・{2,})[ \t]*/u;
const DOTS = ".…‥・";
const STOPS = "!?！？;:";
const COMMAS = ",、";
const LONG_SOUND = "—–ー~〜"; // a drawn-out sound: the pause cannot go after it
const isUpper = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();

/**
 * "...Được thôi!" -> "Được thôi...!". Left as it is: dots alone, dots before "!?", dots on their own line,
 * a lowercase word (the sentence goes on from the balloon before), and a first phrase that already ends
 * in dots or a drawn-out sound.
 */
export function pauseAfterPhrase(text: string): string {
  const lead = LEAD_PAUSE.exec(text);
  if (!lead) return text;
  const rest = text.slice(lead[0].length);
  if (!rest || !isUpper(rest[0])) return text;
  const dots = lead[1][0] === "・" ? ".".repeat(lead[1].length) : lead[1]; // Japanese middle dots copied into the line
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    const next = rest[i + 1] ?? "";
    if (LONG_SOUND.includes(ch)) return text;
    if (DOTS.includes(ch)) {
      if (ch === "." && /\d/.test(rest[i - 1] ?? "") && /\d/.test(next)) continue; // 1.5
      if (ch === "." && !(next && DOTS.includes(next))) return rest.slice(0, i).trimEnd() + dots + rest.slice(i + 1); // "Rõ." -> "Rõ..."
      return text; // the phrase already ends on a pause: two pauses must not merge into one
    }
    if (COMMAS.includes(ch)) return rest.slice(0, i).trimEnd() + dots + rest.slice(i + 1); // "Ừ thì, chắc là" -> "Ừ thì... chắc là"
    // a capital on the next line starts a new sentence
    if (STOPS.includes(ch) || (ch === "\n" && next && isUpper(next))) return rest.slice(0, i).trimEnd() + dots + rest.slice(i);
  }
  const body = rest.trimEnd();
  return body + dots + rest.slice(body.length);
}
