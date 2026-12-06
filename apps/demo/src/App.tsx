import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  findGutters,
  PAIR_PRESETS,
  presetLabel,
  presetShort,
  type CastAnswer,
  type CastQuestion,
  type ContextMode,
  type EntryStatus,
  type Gutter,
  type PageResult,
  type PairPreset,
  type RecallNote,
  type RegionTranslation,
  type SeriesMemory,
  type TextRegion,
  type TimeEntry,
} from "@lt/core";
import { drawNotes, LETTERING_FONT, placeNotes, renderTranslation, type Ctx2D, type NotePlacement, type PatchImage, type RegionRender } from "@lt/render";
import { api, translateStream, type Budget, type ModelInfo, type PageInfo, type ReadingMode } from "./api";
import { collectPages, filesFromDrop, guessTitle, shrink, type PageFile } from "./files";

type Status = "idle" | "cached" | "detecting" | "translating" | "done" | "error";

interface PageState {
  regions: TextRegion[];
  translations: Record<string, RegionTranslation>;
  result?: PageResult;
  status: Status;
  error?: string;
  cacheMs?: number;
  live?: { detectMs?: number; firstMs?: number };
  /** P/S notes streamed by the recall pass (also in result.recall once done). */
  ps?: RecallNote[];
  /** Scene label, known before the model answers. */
  scene?: TimeEntry;
}

/** P/S for lines that refer back to earlier events: off, a tappable dot (default), or lettered in a gutter. */
type PsMode = "off" | "subtle" | "on";

const BASE_NS = "demo";
/** Each context mode keeps its own memory and results, so before and after never mix. */
const nsOf = (m: ContextMode) => (m === "flat" ? BASE_NS : `${BASE_NS}~${m}`);
const MODE_VI: Record<ContextMode, string> = {
  off: "Trước: dịch thẳng, không ngữ cảnh",
  flat: "Bộ nhớ chung (chưa tách thời gian)",
  team: "Sau: giải pháp của nhóm",
};
const SIGNAL_VI: Record<string, string> = {
  dark: "Rãnh tối",
  narration: "Lời dẫn nhìn lại",
  address: "Xưng hô khác sổ",
  "past-in-bubble": "Từ quá khứ chỉ trong bóng",
  "present-incident": "Sự việc hiện tại",
  exit: "Dấu hiệu kết thúc",
};
const SOURCE_VI: Record<string, string> = { locked: "bạn đã khóa", ledger: "theo sổ", inferred: "suy luận, ghi vào sổ", neutral: "trung tính" };
/** Where a line's address pair came from; the resolver tries them in this order (proposal, algorithm 2B). */
type AddressSource = NonNullable<RegionTranslation["choice"]>["source"] | "none";
const SOURCE_LEGEND: Record<AddressSource, string> = {
  locked: "1. Bạn đã khóa",
  ledger: "2. Theo sổ xưng hô",
  inferred: "3. Suy luận từ vai, tuổi, quan hệ",
  neutral: "4. Trung tính, cần xem lại",
  none: "Không qua bộ chọn xưng hô",
};
/** A speaker or listener as the model named them; unknown stays unknown. */
const person = (s?: string) => (!s || s === "unknown" ? "?" : s.length > 18 ? `${s.slice(0, 17)}…` : s);
const pairText = (self?: string, address?: string) => `${self ?? "?"} – ${address ?? "?"}`;
const frameVi = (f?: string) => (f ? "hồi tưởng" : "hiện tại");
/** Pages translated ahead of the reader when prefetch is on. */
const PREFETCH_PAGES = 2;

/**
 * Rough cost of one page from the model's prices: ~4.5k input tokens (page image + context)
 * and ~1k output tokens (Claude Haiku 5.5 measured $0.00095/page on the 10 GT pages, 19/10).
 */
function estimatePageUsd(m: ModelInfo): number {
  return (m.inUsd * 4500 + m.outUsd * 1000) / 1e6;
}
const ROLE_VI: Record<string, string> = {
  dialogue: "Thoại",
  thought: "Suy nghĩ",
  narration: "Dẫn truyện",
  sign: "Chữ trên cảnh",
  sfx: "SFX",
  decorative: "Chữ phụ",
  none: "Không có chữ",
};

export function App() {
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [model, setModel] = useState("");
  const [pageId, setPageId] = useState("");
  const [states, setStates] = useState<Record<string, PageState>>({});
  const [showOriginal, setShowOriginal] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [memory, setMemory] = useState<SeriesMemory>();
  const [budget, setBudget] = useState<Budget>();
  // Share mode (friends testing through a tunnel): invite first, then only their own chapters.
  const [share, setShare] = useState(false);
  const [needInvite, setNeedInvite] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [opening, setOpening] = useState("");
  const [tab, setTab] = useState<"bubbles" | "compare" | "memory" | "metrics">("bubbles");
  const [mode, setMode] = useState<ContextMode>("team");
  const NS = nsOf(mode);
  // Before and after of the open page, read from each mode's own results.
  const [compare, setCompare] = useState<{ pageId: string; off?: PageResult | null; team?: PageResult | null }>();
  const [comparing, setComparing] = useState("");
  const [fontReady, setFontReady] = useState(0);
  const [busyChapter, setBusyChapter] = useState(false);
  const [inpaintOn, setInpaintOn] = useState(true);
  const [patches, setPatches] = useState<Record<string, Record<string, PatchImage>>>({});
  const [inpaintInfo, setInpaintInfo] = useState<Record<string, string>>({});
  // Bold display lettering (title logos, brush-stroke names) stays art; its marker opens the translation.
  const [keptArt, setKeptArt] = useState<Record<string, string[]>>({});
  // Translate the next pages ahead of the reader. Opt-in: it spends credits on pages not opened yet.
  const [prefetchOn, setPrefetchOn] = useState(false);
  const [psMode, setPsMode] = useState<PsMode>("subtle");
  const [reading, setReading] = useState<ReadingMode>("ocr+thumb");
  // One-tap cast questions for the uncertain facts that decide pronouns (answers are locked).
  const [questions, setQuestions] = useState<Array<CastQuestion & { sample: Array<{ speaker: string; to?: string; ja: string; vi: string }> }>>([]);
  // Reader layout: settings live in a drawer; the details panel can be hidden (remembered per browser,
  // closed by default for share-mode readers); a dropped or picked chapter waits for its title here.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panelPref, setPanelPref] = useState<boolean | undefined>(() => readPref(PANEL_PREF));
  const panelOpen = panelPref ?? !share;
  const showPanel = (open: boolean) => {
    setPanelPref(open);
    writePref(PANEL_PREF, open);
  };
  // Explore mode: the address layer over each bubble (who speaks to whom, the pronoun pair and its
  // source), the time-frame banner and the timings/cost line. A reader sees a clean page; the team
  // turns this on to show how it works. Off by default for everyone; remembered per browser.
  const [lensPref, setLensPref] = useState<boolean | undefined>(() => readPref(LENS_PREF));
  const lens = lensPref ?? false;
  // Translate a page when it is opened (opt-in: every new page is charged, the cost is shown first).
  const [autoPref, setAutoPref] = useState<boolean | undefined>(() => readPref(AUTO_PREF));
  const autoOn = autoPref ?? false;
  const showAuto = (on: boolean) => {
    setAutoPref(on);
    writePref(AUTO_PREF, on);
  };
  const showLens = (on: boolean) => {
    setLensPref(on);
    writePref(LENS_PREF, on);
  };
  const [pendingChapter, setPendingChapter] = useState<{ list: PageFile[]; title: string }>();
  const [dropping, setDropping] = useState(false);
  const requested = useRef(new Set<string>());
  const inflight = useRef(new Set<string>());
  // The reader's own pages stay in this tab too: shown from here, and uploaded again when a server
  // instance that never saw them answers 404 (serverless deployments run several instances).
  const ownPages = useRef(new Map<string, { blob: Blob; url: string; meta: { title: string; chapter: number; index: number } }>());
  const withPage = useCallback(async <T,>(pageId: string, run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (e) {
      const own = ownPages.current.get(pageId);
      if ((e as { status?: number }).status !== 404 || !own) throw e;
      await api.upload(own.blob, own.meta); // same image and place -> same page id
      return run();
    }
  }, []);

  const page = pages.find((p) => p.id === pageId);
  const state: PageState = states[pageId] ?? { regions: [], translations: {}, status: "idle" };
  // Page turning stays inside the open series, in list order.
  const seriesPages = page ? pages.filter((x) => x.seriesId === page.seriesId) : [];
  const at = seriesPages.findIndex((x) => x.id === pageId);
  const prevPage = at > 0 ? seriesPages[at - 1] : undefined;
  const nextPage = at >= 0 ? seriesPages[at + 1] : undefined;
  const patch = useCallback((id: string, f: (s: PageState) => PageState) => {
    setStates((all) => ({ ...all, [id]: f(all[id] ?? { regions: [], translations: {}, status: "idle" }) }));
  }, []);

  const boot = useCallback(async () => {
    const health = await api.health();
    setShare(health.share);
    try {
      setBudget(await api.budget());
    } catch (e) {
      if ((e as { status?: number }).status === 401) return setNeedInvite(true);
      throw e;
    }
    setNeedInvite(false);
    void api.pages().then((p) => {
      setPages(p);
      setPageId((cur) => cur || p[0]?.id || "");
    });
    void api.models().then((m) => {
      setModels(m.models);
      setModel(m.default);
    });
  }, []);

  useEffect(() => {
    void boot();
    const font = new FontFace(LETTERING_FONT, "url(/fonts/PatrickHand-Regular.ttf)");
    void font.load().then((f) => {
      document.fonts.add(f);
      setFontReady((n) => n + 1);
    });
  }, []);

  // Load cached result (text + geometry only) and the series memory when the page/model changes.
  useEffect(() => {
    if (!page || !model) return;
    setSelected(undefined);
    setEdits({});
    void api.memory(page.seriesId, NS, page.title).then(setMemory);
    if (states[page.id]?.status === "translating" || states[page.id]?.status === "detecting") return;
    void api.cached(page.id, model, NS).then(({ result, ms }) => {
      if (result) patch(page.id, () => ({ regions: result.regions, translations: result.translations, result, status: "cached", cacheMs: ms }));
      else patch(page.id, () => ({ regions: [], translations: {}, status: "idle" }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, model, mode]);

  const loadCompare = useCallback(async (id: string) => {
    const [off, team] = await Promise.all((["off", "team"] as const).map((m) => api.cached(id, model, nsOf(m)).then((r) => r.result)));
    setCompare({ pageId: id, off, team });
  }, [model]);

  useEffect(() => {
    if (page && model) void loadCompare(page.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, model]);

  // ← / → turn the page (not while typing or dragging the seam with the keyboard).
  // B flips before/after (no context vs the team's solution); X shows or hides the address layer.
  useEffect(() => {
    const turn = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey || pendingChapter) return;
      if (e.key === "b" || e.key === "B") return setMode((m) => (m === "off" ? "team" : "off"));
      if (e.key === "x" || e.key === "X") return showLens(!lens);
      const to = e.key === "ArrowRight" ? nextPage : e.key === "ArrowLeft" ? prevPage : undefined;
      if (!to) return;
      e.preventDefault();
      setPageId(to.id);
    };
    window.addEventListener("keydown", turn);
    return () => window.removeEventListener("keydown", turn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevPage?.id, nextPage?.id, pendingChapter, lens]);

  // A chapter can be dropped anywhere on the window: images, a folder or a ZIP.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDropping(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (hasFiles(e) && --depth <= 0) setDropping(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      depth = 0;
      setDropping(false);
      void filesFromDrop(e.dataTransfer).then(({ files, folder }) => stageChapter(files, folder));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The settings drawer closes on Escape or a click outside it.
  useEffect(() => {
    if (!settingsOpen) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setSettingsOpen(false);
    const click = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.(".settings, .settings-toggle")) setSettingsOpen(false);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", click);
    };
  }, [settingsOpen]);

  // Hold Space to peek at the raw page.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e.target)) {
        e.preventDefault();
        setShowOriginal(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setShowOriginal(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const translate = useCallback(
    async (p: PageInfo) => {
      const key = `${p.id}|${model}`;
      const flight = `${key}|${mode}`;
      if (inflight.current.has(flight)) return; // already being translated (ahead of the reader)
      inflight.current.add(flight);
      patch(p.id, () => ({ regions: [], translations: {}, status: "detecting", live: {} }));
      const t0 = performance.now();
      try {
        await withPage(p.id, () => translateStream({ pageId: p.id, model, ns: NS, inpaint: inpaintOn, reading, contextMode: mode }, (e) => {
          if (e.type === "detected")
            patch(p.id, (s) => ({ ...s, regions: e.regions, status: "translating", live: { detectMs: e.detectMs } }));
          else if (e.type === "region")
            patch(p.id, (s) => ({
              ...s,
              translations: { ...s.translations, [e.t.id]: e.t },
              live: { ...s.live, firstMs: s.live?.firstMs ?? performance.now() - t0 },
            }));
          else if (e.type === "scene") patch(p.id, (s) => ({ ...s, scene: e.scene }));
          else if (e.type === "regions-added") patch(p.id, (s) => ({ ...s, regions: [...s.regions, ...e.regions] }));
          else if (e.type === "recall") patch(p.id, (s) => ({ ...s, ps: e.notes }));
          else if (e.type === "patches") {
            // Backgrounds reconstructed while the model was still translating.
            e.patches.forEach((x) => requested.current.add(`${key}|${x.id}`));
            if (e.kept?.length) setKeptArt((all) => ({ ...all, [key]: [...new Set([...(all[key] ?? []), ...e.kept!])] }));
            void loadPatchImages(e.patches).then((loaded) => {
              setPatches((all) => ({ ...all, [key]: { ...all[key], ...loaded } }));
              setInpaintInfo((m) => ({ ...m, [key]: `Đã vẽ lại nền cho ${e.patches.length} vùng ngay trong lúc dịch (${e.ms} ms, trên máy, không tốn API)` }));
            });
          }
          else if (e.type === "done") patch(p.id, (s) => ({ ...s, result: e.result, regions: e.result.regions, translations: e.result.translations, status: "done" }));
          else if (e.type === "error") patch(p.id, (s) => ({ ...s, status: "error", error: friendlyError(e.message, e.code) }));
        }));
      } catch (err) {
        patch(p.id, (s) => ({ ...s, status: "error", error: String(err) }));
      } finally {
        inflight.current.delete(flight);
      }
      void api.budget().then(setBudget);
      void api.memory(p.seriesId, NS, p.title).then(setMemory);
      void loadCompare(p.id);
    },
    [model, patch, inpaintOn, reading, withPage, mode, NS, loadCompare],
  );

  /**
   * Translate pages in both modes, in reading order: the "after" needs the pages before the open one
   * to build its ledger. Spends for every page twice, so the cost is shown first.
   */
  const runCompare = async (list: PageInfo[]) => {
    if (!page) return;
    const usd = perPage !== undefined ? ` Ước tính ~$${(perPage * list.length * 2).toFixed(4)}.` : "";
    if (!confirm(`Dịch ${list.length} trang ở cả hai chế độ (trước và sau).${usd} Tiếp tục?`)) return;
    for (const m of ["off", "team"] as const) {
      for (const [i, p] of list.entries()) {
        setComparing(`${m === "off" ? "Trước" : "Sau"}: trang ${i + 1}/${list.length}…`);
        try {
          await withPage(p.id, () => translateStream({ pageId: p.id, model, ns: nsOf(m), inpaint: false, reading, contextMode: m }, (e) => {
            if (e.type === "error") setComparing(`Lỗi: ${friendlyError(e.message, e.code)}`);
          }));
        } catch (e) {
          setComparing(`Lỗi: ${String(e)}`);
          return;
        }
      }
    }
    setComparing("");
    await loadCompare(page.id);
    void api.budget().then(setBudget);
    void api.memory(page.seriesId, NS, page.title).then(setMemory);
    const { result, ms } = await api.cached(page.id, model, NS);
    if (result) patch(page.id, () => ({ regions: result.regions, translations: result.translations, result, status: "cached", cacheMs: ms }));
  };

  // Auto-translate (opt-in): a page opened with no saved translation is translated once. The cache is
  // checked first, so reopening a page never calls the model; a failed page waits for "Thử lại".
  const autoTried = useRef(new Set<string>());
  useEffect(() => {
    if (!autoOn || !page || !model || busyChapter || state.status !== "idle") return;
    const key = `${page.id}|${model}|${mode}`;
    if (autoTried.current.has(key)) return;
    autoTried.current.add(key);
    void api.cached(page.id, model, NS).then(({ result, ms }) => {
      if (result) patch(page.id, () => ({ regions: result.regions, translations: result.translations, result, status: "cached", cacheMs: ms }));
      else void translate(page);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOn, pageId, model, mode, state.status, busyChapter]);

  // Once the open page is ready, translate the next pages of the same chapter one after the
  // other (each uses the memory the previous one added), skipping pages already in the cache.
  // Prefetching is not reading: memory still only feeds a page what came before it.
  const ahead = useRef("");
  useEffect(() => {
    if (!prefetchOn || !page || !model || busyChapter || !(state.status === "done" || state.status === "cached")) return;
    const run = `${page.id}|${model}`;
    if (ahead.current === run) return;
    ahead.current = run;
    const list = pages.filter((x) => x.seriesId === page.seriesId);
    const next = list.slice(list.findIndex((x) => x.id === page.id) + 1).slice(0, PREFETCH_PAGES);
    void (async () => {
      for (const p of next) {
        if (!prefetchOn || ahead.current !== run) return; // the reader moved on: a new run starts from there
        const s = states[p.id]?.status;
        if (s === "done" || s === "detecting" || s === "translating") continue;
        const { result, ms } = await api.cached(p.id, model, NS);
        if (result) patch(p.id, () => ({ regions: result.regions, translations: result.translations, result, status: "cached", cacheMs: ms }));
        else await translate(p);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchOn, pageId, model, state.status, busyChapter]);

  /** Read the picked or dropped files, then ask for the series title in a sheet (nothing is uploaded yet). */
  const stageChapter = async (files: File[], folder?: string) => {
    if (!files.length) return;
    setOpening("Đang đọc tệp…");
    let list: PageFile[];
    try {
      list = await collectPages(files);
    } catch (e) {
      return setOpening(`Không mở được: ${(e as Error).message}`);
    }
    if (!list.length) return setOpening("Không thấy ảnh nào. Hỗ trợ JPG, PNG, WebP và ZIP.");
    setOpening("");
    // A folder or ZIP name is a good title guess; the first of several loose images ("p01") is not.
    const named = folder ?? (files.length === 1 || files[0]!.webkitRelativePath ? guessTitle(files) : "");
    setPendingChapter({ list, title: named });
  };

  const openChapter = async (list: PageFile[], title: string, chapter: number) => {
    setPendingChapter(undefined);
    const added: PageInfo[] = [];
    try {
      for (const [i, f] of list.entries()) {
        setOpening(`Đang mở trang ${i + 1}/${list.length}…`);
        const blob = await shrink(f.blob);
        const meta = { title: title.trim(), chapter, index: i + 1 };
        const p = await api.upload(blob, meta);
        ownPages.current.set(p.id, { blob, url: URL.createObjectURL(blob), meta });
        added.push(p);
      }
      setOpening(`Đã mở ${added.length} trang. Ảnh chỉ nằm trong bộ nhớ máy chủ, không lưu xuống đĩa.`);
    } catch (e) {
      setOpening(`Lỗi khi mở trang: ${(e as Error).message}`);
    }
    setPages((all) => [...all, ...added]);
    if (added[0]) setPageId(added[0].id);
  };

  const modelInfo = models.find((m) => m.id === model);
  const perPage = modelInfo ? estimatePageUsd(modelInfo) : undefined;
  const chapterUsd = perPage !== undefined && seriesPages.length ? perPage * seriesPages.length : undefined;
  const translated = state.status === "done" || state.status === "cached";
  const working = state.status === "detecting" || state.status === "translating";

  const translateChapter = async () => {
    if (!page) return;
    const cost = budget?.share
      ? ` Dùng ${seriesPages.length} trong ${budget.share.pagesLeft} trang còn lại hôm nay.`
      : chapterUsd !== undefined
        ? ` Ước tính ~$${chapterUsd.toFixed(4)}.`
        : "";
    if (!confirm(`Dịch lần lượt ${seriesPages.length} trang của “${page.title}”, kể cả trang đã dịch.${cost} Tiếp tục?`)) return;
    setBusyChapter(true);
    for (const p of pages.filter((x) => x.seriesId === page.seriesId)) {
      setPageId(p.id);
      await translate(p);
    }
    setBusyChapter(false);
  };

  const translations = useMemo(() => {
    const out: Record<string, RegionTranslation> = {};
    for (const [id, t] of Object.entries(state.translations)) out[id] = edits[id] !== undefined ? { ...t, vi: edits[id] } : t;
    return out;
  }, [state.translations, edits]);

  const sel = selected ? { region: state.regions.find((r) => r.id === selected), t: translations[selected] } : undefined;
  const psNotes = useMemo(() => state.result?.recall?.notes ?? state.ps ?? NO_NOTES, [state.result, state.ps]);
  const selPs = selected ? psNotes.find((n) => n.regionId === selected) : undefined;
  const ordered = [...state.regions].sort((a, b) => (translations[a.id]?.seq ?? 999 + a.order) - (translations[b.id]?.seq ?? 999 + b.order));
  const series = memory;
  const scene = mode === "team" ? (state.result?.scene ?? state.scene) : undefined;
  const flagged = Object.values(state.translations).filter((t) => t.needsReview).length;

  const patchKey = `${pageId}|${model}`;
  const requestInpaint = useCallback(
    async (ids: string[]) => {
      const key = `${pageId}|${model}`;
      const fresh = ids.filter((id) => !requested.current.has(`${key}|${id}`));
      if (!inpaintOn || !fresh.length) return;
      fresh.forEach((id) => requested.current.add(`${key}|${id}`));
      setInpaintInfo((m) => ({ ...m, [key]: `Đang vẽ lại nền tranh cho ${fresh.length} vùng (MI-GAN, trên máy)…` }));
      try {
        const res = await withPage(pageId, () => api.inpaint({ pageId, model, ns: NS, ids: fresh }));
        const loaded = await loadPatchImages(res.patches);
        const kept = (res.rejected ?? []).filter((x) => x.reason === "bold-text").map((x) => x.id);
        if (kept.length) setKeptArt((all) => ({ ...all, [key]: [...new Set([...(all[key] ?? []), ...kept])] }));
        setPatches((all) => ({ ...all, [key]: { ...all[key], ...loaded } }));
        setInpaintInfo((m) => ({ ...m, [key]: `Đã vẽ lại nền cho ${res.patches.length} vùng trong ${res.ms} ms (trên máy, không tốn API)` }));
      } catch (e) {
        const missing = /ENOENT|no such file|not found|checksum/i.test(String(e));
        setInpaintInfo((m) => ({
          ...m,
          [key]: missing
            ? "Chưa có model vẽ lại nền trên máy này (chạy npm run models rồi mở lại server). Chữ trên nền tranh tạm giữ bản gốc."
            : `Vẽ lại nền lỗi: ${String(e)}`,
        }));
      }
    },
    [pageId, model, inpaintOn, withPage],
  );

  const decide = async (ja: string, status: EntryStatus, vi?: string) => {
    if (!page) return;
    setMemory(await api.setEntity({ ns: NS, seriesId: page.seriesId, ja, status, vi }));
  };

  // Questions follow the memory: a new page read, an answer given or a name confirmed can change them.
  useEffect(() => {
    if (!page || !memory) return;
    void api.questions(page.seriesId, NS, page.position).then((r) => setQuestions(r.questions));
  }, [page?.id, memory?.updatedAt]);

  const answer = async (q: CastQuestion, a: CastAnswer) => {
    if (!page) return;
    setMemory(await api.answer({ ns: NS, seriesId: page.seriesId, question: q, answer: a, pos: page.position }));
  };

  if (needInvite)
    return (
      <div className="invite">
        <h1>Live translation · bản thử</h1>
        <p>Dịch manga raw tiếng Nhật sang tiếng Việt ngay trên trang. Nhập mã mời nhóm gửi cho bạn.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get("code") ?? "");
            void api.invite(code).then(boot, (err: Error) => setInviteError(err.message));
          }}
        >
          <input name="code" placeholder="Mã mời" autoFocus />
          <button className="primary">Vào đọc</button>
        </form>
        {inviteError && <p className="error">{inviteError}</p>}
        <p className="fine">Ảnh bạn mở chỉ nằm trong bộ nhớ máy chủ trong lúc đọc, không lưu lại. Mỗi mã có số trang dịch mỗi ngày.</p>
      </div>
    );

  return (
    <div className={panelOpen ? "app" : "app no-panel"}>
      <header>
        <div className="brand">
          <strong>Live translation</strong>
          <span>{share ? "bản thử" : "MVP: xưng hô và hồi tưởng"}</span>
        </div>
        {page && (
          <div className="where" title={page.id}>
            <b>{page.title}</b>
            <span>
              Chương {page.position.chapter}, trang {page.position.page}
            </span>
          </div>
        )}
        <div className="contrast" role="group" aria-label="Quản lý ngữ cảnh" title="Cùng trang, cùng model. Đổi qua lại không dịch lại và không tính phí. Phím B.">
          <button className={mode === "off" ? "on" : ""} aria-pressed={mode === "off"} onClick={() => setMode("off")}>
            <small>Trước</small> Dịch thẳng
          </button>
          <button className={mode === "team" ? "on" : ""} aria-pressed={mode === "team"} onClick={() => setMode("team")}>
            <small>Sau</small> Giải pháp nhóm
          </button>
        </div>
        <div className="actions">
          <button
            className={translated ? "" : "primary"}
            disabled={!page || working || busyChapter}
            onClick={() => page && translate(page)}
            title={perPage !== undefined ? `Khoảng $${perPage.toFixed(4)} mỗi trang` : undefined}
          >
            {translated ? "Dịch lại trang" : "Dịch trang"}
          </button>
          <button
            disabled={!page || busyChapter}
            onClick={translateChapter}
            title="Dịch lần lượt từng trang của truyện này, trang sau dùng bộ nhớ của các trang trước"
          >
            {busyChapter
              ? "Đang dịch cả chương…"
              : `Cả chương (${seriesPages.length} trang${!budget?.share && chapterUsd !== undefined ? `, ~$${chapterUsd.toFixed(3)}` : ""})`}
          </button>
          <span className="budget">
            {budget?.share
              ? `${budget.share.name}: còn ${budget.share.pagesLeft}/${budget.share.dailyPages} trang hôm nay`
              : budget?.spentUsd !== undefined
                ? `Đã dùng $${budget.spentUsd.toFixed(4)} / $${(budget.limitUsd ?? 0).toFixed(2)}`
                : ""}
          </span>
          <button
            className={settingsOpen ? "settings-toggle on" : "settings-toggle"}
            aria-expanded={settingsOpen}
            aria-controls="settings"
            onClick={() => setSettingsOpen((v) => !v)}
          >
            <Icon name="sliders" /> Cài đặt
          </button>
          <button className={panelOpen ? "on" : ""} aria-pressed={panelOpen} onClick={() => showPanel(!panelOpen)} title="Bóng thoại, so sánh, bộ nhớ truyện và số đo">
            <Icon name="panel" /> Chi tiết
          </button>
        </div>
        {settingsOpen && (
          <div className="settings" id="settings" role="dialog" aria-label="Cài đặt">
            <p className="settings-note">
              Đổi cài đặt không tự dịch lại trang hay tính phí.
              {budget?.share
                ? ` ${budget.share.name}: còn ${budget.share.pagesLeft}/${budget.share.dailyPages} trang hôm nay.`
                : budget?.spentUsd !== undefined
                  ? ` Đã dùng $${budget.spentUsd.toFixed(4)} / $${(budget.limitUsd ?? 0).toFixed(2)}.`
                  : ""}
            </p>
            <fieldset>
              <legend>Dịch</legend>
              <label>
                Model
                <select value={model} onChange={(e) => setModel(e.target.value)}>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.inUsd ? ` · $${m.inUsd}/$${m.outUsd} per 1M` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label title="OCR đọc chữ từng bóng trước rồi model chỉ dịch: rẻ hơn ~20–45% và nhanh hơn, đọc chữ Nhật đúng hơn (đo 22/10, docs/LOCAL-MODELS.md).">
                Cách đọc trang
                <select value={reading} onChange={(e) => setReading(e.target.value as ReadingMode)}>
                  <option value="ocr+thumb">OCR + ảnh nhỏ (mặc định)</option>
                  <option value="ocr">Chỉ OCR (nhanh nhất)</option>
                  <option value="image">Model tự đọc ảnh (cũ)</option>
                </select>
              </label>
              <label title="Mỗi chế độ có bộ nhớ và kết quả riêng. Đổi qua lại để xem trang dịch trước và sau; đổi chế độ không tự dịch lại.">
                Quản lý ngữ cảnh
                <select aria-label="Quản lý ngữ cảnh" value={mode} onChange={(e) => setMode(e.target.value as ContextMode)}>
                  {(["off", "team", "flat"] as const).map((m) => (
                    <option key={m} value={m}>
                      {MODE_VI[m]}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
            <fieldset>
              <legend>Hiển thị</legend>
              <label className="toggle">
                <input type="checkbox" checked={inpaintOn} onChange={(e) => setInpaintOn(e.target.checked)} />
                <span>
                  Xóa chữ Nhật trên tranh
                  <small>Vẽ lại nền ngay trên máy, không tốn API</small>
                </span>
              </label>
              <label title="Khi một câu nhắc lại chuyện cũ, ghi chú P/S chỉ chương/trang để đọc lại. Không bao giờ đè lên tranh; “Xem bản gốc” ẩn tất cả.">
                P/S nhắc chuyện cũ
                <select value={psMode} onChange={(e) => setPsMode(e.target.value as PsMode)}>
                  <option value="off">Tắt</option>
                  <option value="subtle">Kín đáo (chấm bấm xem)</option>
                  <option value="on">Hiện trong khe tranh</option>
                </select>
              </label>
            </fieldset>
            <hr />
            <fieldset className="costly">
              <legend>Tốn thêm credit</legend>
              <label className="toggle">
                <input type="checkbox" checked={autoOn} onChange={(e) => showAuto(e.target.checked)} />
                <span>
                  Tự dịch khi lật tới trang mới
                  <small>
                    Đọc liền mạch, không phải bấm từng trang; trang đã dịch mở lại miễn phí
                    {perPage !== undefined ? ` (~$${perPage.toFixed(4)} mỗi trang mới)` : ""}
                  </small>
                </span>
              </label>
              <label className="toggle">
                <input type="checkbox" checked={prefetchOn} onChange={(e) => setPrefetchOn(e.target.checked)} />
                <span>
                  Dịch trước {PREFETCH_PAGES} trang kế
                  <small>
                    Lật trang là có ngay, nhưng tính phí cả trang chưa mở
                    {perPage !== undefined ? ` (~$${perPage.toFixed(4)} mỗi trang)` : ""}
                  </small>
                </span>
              </label>
            </fieldset>
          </div>
        )}
      </header>

      <aside className="pages">
        <div className="open">
          <label className="button primary">
            Mở chương
            <input type="file" multiple accept="image/*,.zip" hidden onChange={(e) => void stageChapter([...(e.target.files ?? [])])} />
          </label>
          <label className="button">
            Mở thư mục
            <input type="file" hidden {...({ webkitdirectory: "", directory: "" } as object)} onChange={(e) => void stageChapter([...(e.target.files ?? [])])} />
          </label>
          <small>Hoặc kéo thả ảnh, thư mục, ZIP vào cửa sổ.</small>
          {opening && <small className="opening">{opening}</small>}
        </div>
        {groupBySeries(pages).map(([title, list]) => (
          <div key={title}>
            <h4>{title}</h4>
            {list.map((p) => {
              const s = states[p.id]?.status;
              return (
                <button key={p.id} className={p.id === pageId ? "page on" : "page"} onClick={() => setPageId(p.id)} title={p.id}>
                  {list.some((x) => x.position.chapter !== p.position.chapter) ? `Ch.${p.position.chapter}, trang ${p.position.page}` : `Trang ${p.position.page}`}
                  {s && s !== "idle" && <span className={`dot ${s}`} aria-label={STATUS_VI[s]} />}
                </button>
              );
            })}
          </div>
        ))}
      </aside>

      <main>
        <div className={`progress ${state.status}`} aria-hidden={!working}>
          {working && <i style={{ width: state.status === "translating" && state.regions.length ? `${(100 * Object.keys(state.translations).length) / state.regions.length}%` : undefined }} />}
        </div>
        {prevPage && (
          <button className="turn prev" onClick={() => setPageId(prevPage.id)} aria-label="Trang trước" title="Trang trước (←)">
            <Icon name="left" />
          </button>
        )}
        {nextPage && (
          <button className="turn next" onClick={() => setPageId(nextPage.id)} aria-label="Trang sau" title="Trang sau (→)">
            <Icon name="right" />
          </button>
        )}
        {page ? (
          <Viewer
            key={page.id}
            src={ownPages.current.get(page.id)?.url ?? api.imageUrl(page.id)}
            regions={state.regions}
            translations={translations}
            showOriginal={showOriginal}
            fontReady={fontReady}
            selected={selected}
            onSelect={(id) => {
              setSelected(id);
              if (id) {
                setTab("bubbles");
                if (!panelOpen) showPanel(true);
              }
            }}
            patches={inpaintOn ? patches[patchKey] : undefined}
            keep={keptArt[patchKey]}
            onNeedInpaint={translated ? requestInpaint : undefined}
            notes={psMode === "off" ? NO_NOTES : psNotes}
            psMode={psMode}
            lens={lens}
            contextMode={mode}
            flashback={scene?.scene === "flashback"}
            ratio={page.size.w && page.size.h ? page.size.w / page.size.h : undefined}
          >
            {state.status === "idle" && !showOriginal && (
              <div className="cta">
                <p>Trang này chưa dịch</p>
                <button className="primary" disabled={busyChapter} onClick={() => translate(page)}>
                  Dịch trang này
                </button>
                <small>
                  {budget?.share
                    ? `Còn ${budget.share.pagesLeft} trang miễn phí hôm nay`
                    : perPage !== undefined
                      ? `Khoảng $${perPage.toFixed(4)} cho trang này`
                      : ""}
                </small>
              </div>
            )}
          </Viewer>
        ) : (
          <div className="empty">
            <p>Thả một chương raw vào đây để đọc bằng tiếng Việt.</p>
            <small>Ảnh JPG, PNG, WebP, cả thư mục hoặc ZIP. Mở chương không tự dịch.</small>
          </div>
        )}
        {page && (
          <div className="dock">
            <button className="step" disabled={!prevPage} onClick={() => prevPage && setPageId(prevPage.id)} aria-label="Trang trước">
              <Icon name="left" />
            </button>
            <span className="count" aria-label={`Trang ${at + 1} trên ${seriesPages.length}`}>
              {at + 1} / {seriesPages.length}
            </span>
            <button className="step" disabled={!nextPage} onClick={() => nextPage && setPageId(nextPage.id)} aria-label="Trang sau">
              <Icon name="right" />
            </button>
            <button className={showOriginal ? "on" : ""} aria-pressed={showOriginal} onClick={() => setShowOriginal((v) => !v)} title="Hoặc giữ phím Space">
              {showOriginal ? "Đang xem bản gốc" : "Bản gốc"}
            </button>
            <button className={lens ? "on" : ""} aria-pressed={lens} onClick={() => showLens(!lens)} title="Chế độ khám phá: xem phía sau bản dịch (ai nói với ai, cặp xưng hô và nguồn của nó, hồi tưởng, thời gian và chi phí). Phím X.">
              Khám phá
            </button>
            {state.status === "error" && (
              <button className="primary" onClick={() => translate(page)}>
                Thử lại
              </button>
            )}
          </div>
        )}
        {page && lens && !showOriginal && translated && (
          <ol className="legend" aria-label="Thứ tự chọn cặp xưng hô">
            {mode === "off" ? (
              <li className="none">Dịch thẳng: mỗi trang dịch riêng, không có sổ xưng hô</li>
            ) : (
              (["locked", "ledger", "inferred", "neutral"] as const).map((s) => (
                <li key={s} className={s}>
                  {SOURCE_LEGEND[s]}
                </li>
              ))
            )}
          </ol>
        )}
        {scene && lens && (
          <div className={`scene ${scene.scene}`}>
            <b>{scene.scene === "flashback" ? "Hồi tưởng" : "Hiện tại"}</b> · điểm {scene.score}
            {scene.signals.length ? ` · ${scene.signals.map((s) => `${SIGNAL_VI[s.id]} ${s.points > 0 ? "+" : ""}${s.points}`).join(", ")}` : ""}
            {!scene.textRead ? " · chưa đọc được chữ, chỉ chấm theo hình" : ""}
            {scene.scene === "flashback" && <span className="gate">Dùng sổ xưng hô riêng của hồi tưởng; sổ hiện tại giữ nguyên.</span>}
          </div>
        )}
        {page && !(state.status === "idle" && !showOriginal) && (
          <div className={`status ${state.status}`} role="status">
            {statusText(state, lens)}
            {lens && inpaintOn && inpaintInfo[patchKey] ? ` · ${inpaintInfo[patchKey]}` : ""}
          </div>
        )}
      </main>

      {pendingChapter && (
        <ChapterSheet
          list={pendingChapter.list}
          title={pendingChapter.title}
          onCancel={() => setPendingChapter(undefined)}
          onOpen={(title, chapter) => void openChapter(pendingChapter.list, title, chapter)}
        />
      )}
      {dropping && (
        <div className="drop" aria-hidden>
          <p>Thả để mở chương</p>
          <small>Ảnh, thư mục hoặc ZIP. Chưa dịch cho tới khi bạn bấm.</small>
        </div>
      )}

      <section className="panel" hidden={!panelOpen}>
        <nav>
          <button className={tab === "bubbles" ? "on" : ""} onClick={() => setTab("bubbles")}>
            Bóng thoại ({Object.keys(state.translations).length}/{state.regions.length}){flagged ? ` · ${flagged} cần xem` : ""}
          </button>
          <button className={tab === "compare" ? "on" : ""} onClick={() => setTab("compare")}>
            So sánh trước/sau
          </button>
          <button className={tab === "memory" ? "on" : ""} onClick={() => setTab("memory")} title="Nhân vật, cách xưng hô theo từng chiều và câu hỏi về nhân vật">
            Sổ xưng hô
            {series && series.entities.some((e) => e.status === "auto") ? " •" : ""}
          </button>
          <button className={tab === "metrics" ? "on" : ""} onClick={() => setTab("metrics")}>
            Số đo
          </button>
        </nav>

        {tab === "bubbles" && (
          <div className="list">
            {sel?.region && (
              <div className="inspector">
                <div className="row">
                  <b>{sel.region.id}</b> · {sel.t ? ROLE_VI[sel.t.role] : "chưa dịch"} · {sel.region.kind === "bubble" ? "trong bóng" : "chữ tự do"}
                </div>
                {sel.t && (
                  <>
                    <div className="ja">{sel.t.ja || "—"}</div>
                    <textarea
                      value={edits[sel.region.id] ?? sel.t.vi}
                      onChange={(e) => setEdits((x) => ({ ...x, [sel.region!.id]: e.target.value }))}
                    />
                    {selPs && <div className="ps-note">{selPs.text}</div>}
                    <div className="meta">
                      Người nói: {sel.t.speaker} → {sel.t.to}
                      {sel.t.style.length ? ` · ${sel.t.style.join(", ")}` : ""}
                      {sel.t.fixes.length ? ` · đã sửa tự động: ${sel.t.fixes.join(", ")}` : ""}
                    </div>
                    {sel.t.choice && (
                      <div className="meta">
                        Cặp xưng hô: {pairText(sel.t.choice.self, sel.t.choice.address)} · {SOURCE_VI[sel.t.choice.source]} · độ tin cậy {sel.t.choice.confidence.toFixed(2)}
                      </div>
                    )}
                    {sel.t.needsReview && <div className="review">[Needs Review] Chưa chắc ai nói với ai, đang dùng cặp trung tính. Hãy kiểm tra.</div>}
                  </>
                )}
              </div>
            )}
            {ordered.map((r) => {
              const t = translations[r.id];
              return (
                <button key={r.id} className={r.id === selected ? "item on" : "item"} onClick={() => setSelected(r.id)}>
                  <span className="id">{r.id}</span>
                  {t ? (
                    <span>
                      <span className="ja">{t.ja}</span>
                      <span className="vi">{t.vi || <i>{ROLE_VI[t.role]}</i>}</span>
                      {t.needsReview && <span className="review">[Needs Review]</span>}
                    </span>
                  ) : (
                    <span className="pending">đang chờ…</span>
                  )}
                </button>
              );
            })}
            {state.result && state.result.notes.missed.length > 0 && (
              <div className="missed">
                <b>Chữ ngoài vùng phát hiện (model báo):</b>
                {state.result.notes.missed.map((m, i) => (
                  <div key={i}>
                    {m.ja} → {m.vi}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "compare" && (
          <div className="list compare">
            <p className="hint">
              Cùng model, cùng trang. <b>Trước</b>: chỉ trang này, không nhớ gì. <b>Sau</b>: xác định thời gian trước khi dịch, sổ xưng hô riêng cho từng thời điểm, chọn cặp theo độ tin cậy.
            </p>
            <div className="actions">
              <button disabled={!page || !!comparing} onClick={() => page && void runCompare([page])}>
                So sánh trang này
              </button>
              <button
                disabled={!page || !!comparing}
                title="Dịch từ đầu truyện tới trang đang mở, để cột Sau có sổ xưng hô thật"
                onClick={() => page && void runCompare(pages.filter((x) => x.seriesId === page.seriesId && (x.position.chapter < page.position.chapter || (x.position.chapter === page.position.chapter && x.position.page <= page.position.page))))}
              >
                So sánh từ đầu truyện tới đây
              </button>
              {comparing && <small>{comparing}</small>}
            </div>
            <Compare before={compare?.pageId === pageId ? compare.off : undefined} after={compare?.pageId === pageId ? compare.team : undefined} />
          </div>
        )}

        {tab === "memory" && series && (
          <div className="list memory">
            <p className="hint">
              Chỉ gồm những gì đã đọc tới trang hiện tại. Tên AI đề xuất cần bạn xác nhận; tên đã khóa luôn được ưu tiên.
            </p>
            {series.entities.length === 0 && <p className="hint">Chưa có gì — dịch một trang để bắt đầu.</p>}
            {series.address.length > 0 && (
              <>
                <h5>Xưng hô theo chiều</h5>
                <p className="hint">Mỗi dòng chỉ một chiều A → B; chiều B → A không bao giờ tự suy ra.</p>
              </>
            )}
            {series.address.map((a, i) => (
              <div key={i} className="addr">
                {mode === "team" && <span className={`frame ${a.frame ? "flashback" : "present"}`}>{frameVi(a.frame)}</span>} {a.from} → {a.to}: gọi “{a.call ?? "?"}” · tự xưng “{a.selfVi ?? "?"}” · gọi người kia “{a.addressVi ?? "?"}”{" "}
                <span className="badge">
                  {a.status !== "auto" ? "bạn đã chốt" : a.conflicts ? `mơ hồ (${a.conflicts} trang khác)` : (a.count ?? 1) < 2 ? "AI đoán (1 trang)" : `khá chắc (${a.count} trang)`}
                </span>
              </div>
            ))}
            {questions.length > 0 && <h5>Ai là ai? (chạm một lần, áp dụng cho cả bộ)</h5>}
            {questions.map((q) => {
              const [a, b] = q.who.map((w) => w.vi);
              const guess = q.guess && q.kind === "gender" ? (q.guess === "male" ? "nam" : "nữ") : q.guess;
              return (
                <div key={q.id} className="entity cast-question">
                  <div>
                    {q.kind === "who" ? (
                      <b>Nhân vật AI đang gọi là “{a}” là ai?</b>
                    ) : q.kind === "gender" ? (
                      <b>{a} là nam hay nữ?</b>
                    ) : (
                      <b>
                        {a} và {b} xưng hô với nhau thế nào?
                      </b>
                    )}{" "}
                    <small>
                      ({q.lines} câu{guess ? ` · AI đoán: ${guess in PAIR_PRESETS ? presetLabel(guess as PairPreset, a, b) : guess}` : " · AI chưa đoán được"})
                    </small>
                    {q.sample.map((l, i) => (
                      <div key={i} className="recent">
                        [{l.speaker}
                        {l.to && l.to !== "unknown" ? ` → ${l.to}` : ""}] {l.ja} — {l.vi}
                      </div>
                    ))}
                  </div>
                  <div className="actions">
                    {q.kind === "who" ? (
                      <>
                        {series.entities
                          .filter((e) => e.kind === "character" && e.status !== "rejected")
                          .sort((x, y) => Number(y.vi === q.guess) - Number(x.vi === q.guess) || (y.seen ?? 1) - (x.seen ?? 1))
                          .slice(0, 6)
                          .map((e) => (
                            <button key={e.ja} onClick={() => answer(q, `name:${e.ja}`)}>
                              {e.vi}
                            </button>
                          ))}
                        <button
                          onClick={() => {
                            const v = prompt(`Tên của nhân vật “${a}”:`);
                            if (v?.trim()) void answer(q, `new:${v.trim()}`);
                          }}
                        >
                          Nhập tên…
                        </button>
                      </>
                    ) : q.kind === "gender" ? (
                      <>
                        <button onClick={() => answer(q, "male")}>Nam</button>
                        <button onClick={() => answer(q, "female")}>Nữ</button>
                      </>
                    ) : (
                      (["anh-em", "em-anh", "chi-em", "em-chi", "to-cau", "tao-may", "con-bo", "con-me", "bo-con", "me-con"] as PairPreset[]).map((p) => (
                        <button key={p} title={presetLabel(p, a, b)} onClick={() => answer(q, p)}>
                          {presetShort(p, a, b)}
                        </button>
                      ))
                    )}
                    <button onClick={() => answer(q, "unknown")}>Không rõ</button>
                    <button onClick={() => answer(q, "later")}>Để sau</button>
                  </div>
                </div>
              );
            })}
            {series.entities.map((e) => (
              <div key={e.ja} className={`entity ${e.status}`}>
                <div>
                  <b>{e.vi}</b> <span className="ja">{e.ja}</span> <small>{e.kind}</small>
                </div>
                <div className="actions">
                  <span className="badge">{statusVi(e.status)}</span>
                  {e.status === "auto" && (
                    <>
                      <button onClick={() => decide(e.ja, "confirmed")}>Đúng</button>
                      <button
                        onClick={() => {
                          const v = prompt(`Cách dịch cho ${e.ja}:`, e.vi);
                          if (v) void decide(e.ja, "locked", v);
                        }}
                      >
                        Đổi
                      </button>
                      <button onClick={() => decide(e.ja, "rejected")}>Bỏ</button>
                    </>
                  )}
                  {e.status !== "auto" && (
                    <button
                      onClick={() => {
                        const v = prompt(`Sửa cách dịch cho ${e.ja}:`, e.vi);
                        if (v) void decide(e.ja, "locked", v);
                      }}
                    >
                      Sửa
                    </button>
                  )}
                </div>
              </div>
            ))}
            {series.recent.length > 0 && (
              <>
                <h5>Thoại gần nhất ({series.recent.length})</h5>
                {series.recent.slice(-6).map((r, i) => (
                  <div key={i} className="recent">
                    [{r.speaker}] {r.vi}
                  </div>
                ))}
              </>
            )}
            <button
              className="danger"
              onClick={async () => {
                if (!page || !confirm("Xóa bộ nhớ của truyện này?")) return;
                await api.resetMemory({ ns: NS, seriesId: page.seriesId, title: page.title });
                setMemory(await api.memory(page.seriesId, NS, page.title));
              }}
            >
              Xóa bộ nhớ truyện
            </button>
          </div>
        )}

        {tab === "metrics" && (
          <div className="list metrics">
            {state.result ? (
              <table>
                <tbody>
                  <tr><td>Model</td><td>{state.result.model}</td></tr>
                  <tr><td>Phát hiện vùng chữ</td><td>{state.result.timings.detectMs} ms</td></tr>
                  <tr><td>Byte đầu tiên từ model</td><td>{fmt(state.result.timings.ttfbMs)}</td></tr>
                  <tr><td>Bóng đầu tiên xong</td><td>{fmt(state.result.timings.firstRegionMs)}</td></tr>
                  <tr><td>Cả trang</td><td>{fmt(state.result.timings.totalMs)}</td></tr>
                  {state.cacheMs !== undefined && <tr><td>Mở lại từ cache</td><td>{state.cacheMs.toFixed(1)} ms (máy chủ)</td></tr>}
                  <tr><td>Token vào / ra</td><td>{state.result.usage.promptTokens ?? "—"} / {state.result.usage.completionTokens ?? "—"}</td></tr>
                  <tr><td>Chi phí trang này</td><td>${(state.result.usage.costUsd ?? 0).toFixed(5)}</td></tr>
                  <tr><td>Vùng thiếu / đã sửa</td><td>{state.result.missingIds.join(", ") || "0"} / {state.result.repairedIds.join(", ") || "0"}</td></tr>
                  <tr>
                    <td>Nhắc chuyện cũ (recall)</td>
                    <td>
                      {state.result.recall
                        ? `vùng ${state.result.recall.request.regions.join(", ")} · ${state.result.recall.cards} thẻ khớp · sửa ${state.result.recall.revised.length} · P/S ${state.result.recall.notes.length} · ${fmt(state.result.recall.ms)} · $${state.result.recall.costUsd.toFixed(5)}`
                        : "không cần"}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="hint">Chưa có số đo cho trang này.</p>
            )}
            <p className="hint">Số đo của một lượt chạy, không phải p95. Mỗi lượt gọi đều được ghi vào sổ chi phí riêng.</p>
          </div>
        )}
      </section>
    </div>
  );
}

/** The same page translated without and with the group's context management, line by line. */
function Compare({ before, after }: { before?: PageResult | null; after?: PageResult | null }) {
  if (!before && !after) return <p className="hint">Chưa có bản dịch để so sánh. Bấm một nút ở trên.</p>;
  const a = after ?? before!;
  const rows = [...a.regions].sort((x, y) => (a.translations[x.id]?.seq ?? 999) - (a.translations[y.id]?.seq ?? 999));
  // The two runs read the page separately: pair the lines by where they sit, not by their ids.
  const match = (r: TextRegion) => {
    if (!before) return undefined;
    const c = before.regions.find((o) => Math.abs(o.box.x - r.box.x) + Math.abs(o.box.y - r.box.y) < 24);
    return c ? before.translations[c.id] : undefined;
  };
  const changed = rows.filter((r) => {
    const t = a.translations[r.id];
    const b = match(r);
    return t && b && t.vi !== b.vi;
  }).length;
  const review = Object.values(a.translations).filter((t) => t.needsReview).length;
  return (
    <>
      {after?.scene && (
        <div className={`scene ${after.scene.scene}`}>
          <b>{after.scene.scene === "flashback" ? "Phát hiện hồi tưởng" : "Hiện tại"}</b> · điểm {after.scene.score}
          {after.scene.signals.length ? ` · ${after.scene.signals.map((s) => `${SIGNAL_VI[s.id]} ${s.points > 0 ? "+" : ""}${s.points} (${s.evidence})`).join(", ")}` : ""}
        </div>
      )}
      <p className="hint">
        {before && after ? `${changed}/${rows.length} dòng khác nhau · ` : ""}
        {review} dòng [Needs Review]
        {!before ? " · chưa có bản Trước" : ""}
        {!after ? " · chưa có bản Sau" : ""}
      </p>
      <table>
        <thead>
          <tr>
            <th>Tiếng Nhật</th>
            <th>Trước</th>
            <th>Sau</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const t = a.translations[r.id];
            if (!t || t.role === "none") return null;
            const b = match(r);
            const v = after ? t : undefined;
            return (
              <tr key={r.id} className={b && v && b.vi !== v.vi ? "diff" : ""}>
                <td className="ja">{t.ja}</td>
                <td>{b?.vi ?? "—"}</td>
                <td>
                  {v?.vi ?? "—"}
                  {v?.choice && (
                    <small>
                      {pairText(v.choice.self, v.choice.address)} · {SOURCE_VI[v.choice.source]}
                    </small>
                  )}
                  {v?.needsReview && <span className="review">[Needs Review]</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function Viewer(props: {
  src: string;
  regions: TextRegion[];
  translations: Record<string, RegionTranslation>;
  showOriginal: boolean;
  fontReady: number;
  selected?: string;
  onSelect: (id?: string) => void;
  patches?: Record<string, PatchImage>;
  keep?: string[];
  onNeedInpaint?: (ids: string[]) => void;
  notes: RecallNote[];
  psMode: PsMode;
  /** Address layer: a tag over each spoken line with who → whom, the pair and its source. */
  lens?: boolean;
  contextMode?: ContextMode;
  /** The page was placed in a flashback: its edge turns brass. */
  flashback?: boolean;
  /** Width / height of the page, known before the image loads, so the frame keeps its shape. */
  ratio?: number;
  /** Shown over the page (the "translate this page" card). */
  children?: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement>();
  // The seam: left of it the exact source page, right of it the lettered translation (percent of width).
  const [wipe, setWipe] = useState(0);
  const [held, setHeld] = useState(false);
  const dragging = useRef(false);
  const canWipe = !!img && !props.showOriginal && Object.keys(props.translations).length > 0;
  const wipeTo = (clientX: number) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (r?.width) setWipe(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  // Once per visit, the seam nudges into the page and back so readers see it can be pulled.
  useEffect(() => {
    if (!canWipe || seamHinted || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    seamHinted = true;
    let frame = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 1400);
      if (!dragging.current) setWipe(k < 1 ? 18 * Math.sin(Math.PI * k) ** 2 : 0);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    const start = setTimeout(() => (frame = requestAnimationFrame(step)), 500);
    return () => {
      clearTimeout(start);
      cancelAnimationFrame(frame);
      if (!dragging.current) setWipe(0);
    };
  }, [canWipe]);
  const [renders, setRenders] = useState<RegionRender[]>([]);
  const [placed, setPlaced] = useState<NotePlacement[]>([]);
  const [openPs, setOpenPs] = useState<string>();
  // Gutters come from the original page pixels, once per image.
  const gutters = useRef<{ img?: HTMLImageElement; list: Gutter[] }>({ list: [] });

  useEffect(() => {
    const el = new Image();
    el.onload = () => setImg(el);
    el.src = props.src;
  }, [props.src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const frame = requestAnimationFrame(() => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      if (props.showOriginal) {
        // "View original" restores the exact source: no lettering, no P/S.
        setRenders([]);
        setPlaced([]);
        return;
      }
      if (props.psMode === "on" && props.notes.length && gutters.current.img !== img)
        gutters.current = { img, list: findGutters(ctx.getImageData(0, 0, canvas.width, canvas.height)) };
      const rendered = renderTranslation(ctx as unknown as Ctx2D, { w: canvas.width, h: canvas.height }, props.regions, props.translations, {
        patches: props.patches,
        keep: props.keep ? new Set(props.keep) : undefined,
      });
      setRenders(rendered);
      const inputs = props.notes.flatMap((n) => {
        const r = props.regions.find((x) => x.id === n.regionId);
        return r ? [{ id: n.regionId, text: n.text, anchor: r.bubble ?? r.box }] : [];
      });
      const family = `"${LETTERING_FONT}", "Patrick Hand", sans-serif`;
      const measure = (t: string, px: number) => {
        ctx.font = `italic ${px}px ${family}`;
        return ctx.measureText(t).width;
      };
      // Subtle: dots only. On: lettered in the nearest gutter with room, else a dot.
      const notes = placeNotes(inputs, props.psMode === "on" ? gutters.current.list : [], measure, { w: canvas.width, h: canvas.height }, {
        avoid: props.regions.map((r) => r.bubble ?? r.box),
      });
      drawNotes(ctx as unknown as Ctx2D, notes, family);
      setPlaced(notes);
      const need = rendered.filter((r) => r.needsInpaint).map((r) => r.id);
      if (need.length) props.onNeedInpaint?.(need);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, props.regions, props.translations, props.showOriginal, props.fontReady, props.patches, props.keep, props.onNeedInpaint, props.notes, props.psMode]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * c.width) / rect.width;
    const y = ((e.clientY - rect.top) * c.height) / rect.height;
    const hits = props.regions.filter((r) => {
      const b = r.bubble ?? r.box;
      return x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4;
    });
    hits.sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
    props.onSelect(hits[0]?.id);
  };

  const w = img?.naturalWidth ?? 1;
  const h = img?.naturalHeight ?? 1;
  // SFX and title lettering stay part of the art (tap to read); text on art shows a
  // small pending dot only until its reconstructed background arrives.
  const markers = renders.filter((r) => r.status === "needs-inpaint" || r.status === "sfx" || r.status === "skipped");
  const seamAt = canWipe ? wipe : 0;
  return (
    <div className="viewer">
      <div
        className={`stage${held ? " wiping" : ""}${props.flashback && !props.showOriginal ? " flashback" : ""}`}
        ref={stageRef}
        style={{ "--ratio": img ? img.naturalWidth / img.naturalHeight : (props.ratio ?? 0.7) } as React.CSSProperties}
      >
        {/* The exact source sits under the lettered layer and shows wherever the seam uncovers it. */}
        {canWipe && <img className="source" src={props.src} alt="" draggable={false} />}
        <div className="lettered" style={seamAt > 0 ? { clipPath: `inset(0 0 0 ${seamAt}%)` } : undefined}>
        <canvas ref={canvasRef} onClick={onClick} />
        {!props.showOriginal &&
          markers.map((m) => {
            const r = props.regions.find((x) => x.id === m.id);
            if (!r) return null;
            return (
              <button
                key={m.id}
                className={`marker ${m.status}`}
                style={{ left: `${(r.box.x / w) * 100}%`, top: `${(r.box.y / h) * 100}%` }}
                title={props.translations[m.id]?.vi}
                onClick={() => props.onSelect(m.id)}
              >
                {m.status === "sfx" ? "♪" : m.status === "needs-inpaint" ? "…" : "i"}
              </button>
            );
          })}
        {!props.showOriginal &&
          placed
            .filter((p) => p.mode === "dot")
            .map((p) => (
              <button
                key={`ps-${p.id}`}
                className={`marker ps${openPs === p.id ? " open" : ""}${p.box.x < w / 2 ? " left" : ""}`}
                style={{ left: `${(p.box.x / w) * 100}%`, top: `${(p.box.y / h) * 100}%` }}
                title={p.text}
                aria-label={p.text}
                onClick={() => {
                  setOpenPs((cur) => (cur === p.id ? undefined : p.id));
                  props.onSelect(p.id);
                }}
              >
                P/S
                {openPs === p.id && <span className="ps-pop">{p.text}</span>}
              </button>
            ))}
        {props.selected &&
          (() => {
            const r = props.regions.find((x) => x.id === props.selected);
            if (!r) return null;
            const b = r.bubble ?? r.box;
            return (
              <div
                className="sel"
                style={{ left: `${(b.x / w) * 100}%`, top: `${(b.y / h) * 100}%`, width: `${(b.w / w) * 100}%`, height: `${(b.h / h) * 100}%` }}
              />
            );
          })()}
        {props.lens &&
          !props.showOriginal &&
          img &&
          props.regions.map((r) => {
            const t = props.translations[r.id];
            if (!t || !(t.role === "dialogue" || t.role === "thought")) return null;
            const b = r.bubble ?? r.box;
            const src: AddressSource = props.contextMode === "off" ? "none" : t.needsReview ? "neutral" : (t.choice?.source ?? "none");
            const pair = t.choice ? pairText(t.choice.self, t.choice.address) : t.pair ? pairText(t.pair.self, t.pair.address) : undefined;
            const who = `${person(t.speaker)} → ${person(t.to)}`;
            const near = b.y / h < 0.04; // no room above: tuck the tag inside the bubble's top
            return (
              <button
                key={`addr-${r.id}`}
                className={`addr-tag ${src}${near ? " inside" : ""}${props.selected === r.id ? " on" : ""}`}
                style={{ left: `${(b.x / w) * 100}%`, top: `${(b.y / h) * 100}%` }}
                onClick={() => props.onSelect(r.id)}
                title={`${who}${pair ? `, xưng hô ${pair}` : ""}. ${SOURCE_LEGEND[src]}.`}
              >
                <span className="pair">{pair ?? (props.contextMode === "off" ? "không ngữ cảnh" : "chưa có cặp")}</span>
                <span className="who">{who}</span>
              </button>
            );
          })}
        </div>
        {canWipe && (
          <div
            className={`seam${seamAt > 0 ? " open" : ""}`}
            style={{ left: `${seamAt}%` }}
            role="slider"
            tabIndex={0}
            aria-label="Kéo để so bản dịch với bản gốc tiếng Nhật"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(seamAt)}
            aria-valuetext={seamAt > 0 ? `${Math.round(seamAt)}% bản gốc bên trái` : "Toàn bộ bản dịch"}
            title="Kéo để so với bản gốc · bấm đúp để thu lại"
            onPointerDown={(e) => {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* the drag still works while the pointer stays over the seam */
              }
              dragging.current = true;
              setHeld(true);
            }}
            onPointerMove={(e) => dragging.current && wipeTo(e.clientX)}
            onPointerUp={() => {
              dragging.current = false;
              setHeld(false);
            }}
            onPointerCancel={() => {
              dragging.current = false;
              setHeld(false);
            }}
            onDoubleClick={() => setWipe(0)}
            onKeyDown={(e) => {
              const by = e.shiftKey ? 20 : 5;
              const next = { ArrowRight: seamAt + by, ArrowLeft: seamAt - by, Home: 0, End: 100, Escape: 0 }[e.key];
              if (next === undefined) return;
              e.preventDefault();
              e.stopPropagation(); // the arrows move the seam here, not the page
              setWipe(Math.max(0, Math.min(100, next)));
            }}
          >
            <span className="grip">
              <span lang="ja">原文</span>
              <span>Việt</span>
            </span>
          </div>
        )}
        {props.children}
      </div>
    </div>
  );
}

/** Set once the seam has shown itself, so it nudges only on the first translated page of a visit. */
let seamHinted = false;

/** Decode reconstructed-background patches (data URLs) into drawable images. */
async function loadPatchImages(
  patches: Array<{ id: string; x: number; y: number; dataUrl: string; textBoxes?: PatchImage["textBoxes"]; textExtent?: PatchImage["textExtent"]; ink?: PatchImage["ink"]; outline?: PatchImage["outline"]; keepOut?: PatchImage["keepOut"] }>,
): Promise<Record<string, PatchImage>> {
  const loaded: Record<string, PatchImage> = {};
  await Promise.all(
    patches.map(
      (p) =>
        new Promise<void>((resolve) => {
          const im = new Image();
          im.onload = () => {
            loaded[p.id] = { x: p.x, y: p.y, image: im, textBoxes: p.textBoxes, textExtent: p.textExtent, ink: p.ink, outline: p.outline, keepOut: p.keepOut };
            resolve();
          };
          im.onerror = () => resolve();
          im.src = p.dataUrl;
        }),
    ),
  );
  return loaded;
}

const NO_NOTES: RecallNote[] = [];

const fmt = (ms?: number) => (ms === undefined ? "—" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`);

/** The line under the page. Readers get a short state; explore mode adds timings, cache and cost. */
function statusText(s: PageState, detail = false): string {
  if (!detail) {
    if (s.status === "translating") return `Đang dịch… ${Object.keys(s.translations).length}/${s.regions.length}`;
    if (s.status === "detecting") return "Đang dịch…";
    if (s.status === "cached" || s.status === "done") return "Giữ Space hoặc kéo mép trang để xem bản gốc.";
  }
  switch (s.status) {
    case "idle":
      return "Chưa dịch trang này. Bấm “Dịch trang”.";
    case "cached":
      return `Bản dịch đã lưu (mở lại trong ${s.cacheMs?.toFixed(1)} ms, không gọi model). Giữ Space để xem bản gốc.`;
    case "detecting":
      return "Đang tìm vùng chữ…";
    case "translating":
      return `Đang dịch… ${Object.keys(s.translations).length}/${s.regions.length} vùng${s.live?.firstMs ? ` · bóng đầu ${fmt(s.live.firstMs)}` : ""}`;
    case "done":
      return `Xong ${Object.keys(s.translations).length}/${s.regions.length} vùng · bóng đầu ${fmt(s.result?.timings.firstRegionMs)} · cả trang ${fmt(s.result?.timings.totalMs)} · $${(s.result?.usage.costUsd ?? 0).toFixed(5)}`;
    case "error":
      return `Lỗi: ${s.error}`;
  }
}

function friendlyError(message: string, code?: string): string {
  if (code === "budget") return "Đã chạm ngân sách thử nghiệm. " + message;
  if (code === "quota") return "Bạn đã dùng hết số trang hôm nay. Mai quay lại nhé!";
  if (/Key limit exceeded/i.test(message)) return "Key OpenRouter đang bị giới hạn chi tiêu (limit). Nâng limit tại openrouter.ai/settings/keys.";
  if (/429|rate-limit/i.test(message)) return "Model đang bị giới hạn tốc độ (429). Thử lại sau ít phút hoặc chọn model khác.";
  if (/401/.test(message)) return "API key không hợp lệ.";
  return message;
}

const statusVi = (s: EntryStatus) => ({ auto: "AI đề xuất", confirmed: "Đã xác nhận", locked: "Đã khóa", rejected: "Đã bỏ" })[s];

function groupBySeries(pages: PageInfo[]): Array<[string, PageInfo[]]> {
  const m = new Map<string, PageInfo[]>();
  for (const p of pages) m.set(p.title, [...(m.get(p.title) ?? []), p]);
  return [...m.entries()];
}

const STATUS_VI: Record<Status, string> = {
  idle: "Chưa dịch",
  cached: "Đã dịch",
  detecting: "Đang dịch",
  translating: "Đang dịch",
  done: "Đã dịch",
  error: "Lỗi",
};

/** Keys go to the page (turning, Space peek) unless the reader is typing or moving the seam. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest("input, textarea, select, [contenteditable], [role=slider]");
}

/** Per-browser view preferences; storage may be blocked, so reads and writes never throw. */
const PANEL_PREF = "lt.panel";
/** New key: the old "lt.lens" defaulted to on; explore mode starts off. */
const LENS_PREF = "lt.explore";
const AUTO_PREF = "lt.auto";
function readPref(key: string): boolean | undefined {
  try {
    const v = localStorage.getItem(key);
    return v === null ? undefined : v === "1";
  } catch {
    return undefined;
  }
}
function writePref(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* view preference only */
  }
}

function Icon({ name }: { name: "sliders" | "panel" | "left" | "right" }) {
  const d = {
    sliders: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
    panel: "M4 5h16v14H4zM14 5v14",
    left: "M15 5l-7 7 7 7",
    right: "M9 5l7 7-7 7",
  }[name];
  return (
    <svg className="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** Name the series and chapter before anything is uploaded; the first pages are shown to confirm the order. */
function ChapterSheet(props: { list: PageFile[]; title: string; onCancel: () => void; onOpen: (title: string, chapter: number) => void }) {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    const urls = props.list.slice(0, 5).map((f) => URL.createObjectURL(f.blob));
    setThumbs(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [props.list]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onCancel();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [props.onCancel]);
  const n = props.list.length;
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const title = String(data.get("title") ?? "").trim();
          if (title) props.onOpen(title, Math.max(1, Number(data.get("chapter")) || 1));
        }}
      >
        <h2 id="sheet-title">Mở chương mới</h2>
        <div className="thumbs">
          {thumbs.map((u, i) => (
            <img key={u} src={u} alt={`Trang ${i + 1}`} />
          ))}
          {n > thumbs.length && <span>+{n - thumbs.length}</span>}
        </div>
        <p className="sheet-count">{n} trang, xếp theo tên tệp</p>
        <label>
          Tên truyện
          <input name="title" defaultValue={props.title} placeholder="Ví dụ: Yotsuba to!" required autoFocus />
          <small>Nhân vật và cách xưng hô được nhớ riêng cho từng truyện.</small>
        </label>
        <label>
          Chương số
          <input name="chapter" type="number" min={1} defaultValue={1} inputMode="numeric" />
        </label>
        <div className="sheet-actions">
          <button type="button" onClick={props.onCancel}>
            Hủy
          </button>
          <button className="primary">Mở {n} trang</button>
        </div>
        <p className="fine">Mở chương chưa dịch và chưa tính phí. Ảnh chỉ nằm trong bộ nhớ máy chủ khi bạn đọc, không lưu xuống đĩa.</p>
      </form>
    </div>
  );
}
