import "../fonts/quran-font.css";
import "./style.css";
import type { CheckerEvent, EngineEvent, WordRef } from "@tilawa/core";
import { createTilawa, prepareMicrophone, type Microphone, type Tilawa } from "@tilawa/core/web";
import { addRecentMistake } from "./lib/recent-mistakes";
import {
  alignIndopakWords,
  ayahKey,
  ayahRenderRange,
  displayIndex,
  indexQuran,
  shouldRefreshAyahWindow,
  type AyahRenderRange,
  type DisplayAyah,
  type QuranText,
} from "./lib/quran-words";
import { mistakeCopy } from "./lib/mistake-copy";

const $ = (id: string) => document.getElementById(id)!;
const toggle = $("toggle") as HTMLButtonElement;
const scriptSelect = $("script") as HTMLSelectElement;
const passage = $("quran-text");
const surahTitle = $("surah-name");
type QuranScript = "indopak" | "uthmani";
const SCRIPT_STORAGE_KEY = "tilawa-quran-script";
const savedScript = localStorage.getItem(SCRIPT_STORAGE_KEY);
let script: QuranScript = savedScript === "uthmani" ? "uthmani" : "indopak";
scriptSelect.value = script;

let engine: Promise<[Tilawa, QuranText]> | null = null;
let quranLoad: Promise<QuranText> | null = null;
let mic: Microphone | null = null;
let currentQuran: QuranText | null = null;
let currentWord: WordRef | null = null;
let surahs = new Map<number, DisplayAyah[]>();
let surahAyahIndices = new Map<number, Map<number, number>>();
let renderedSurah: number | null = null;
let renderedRange: AyahRenderRange | null = null;
let renderedScript: QuranScript | null = null;
let highlightedWord: HTMLElement | null = null;
const confirmedMistakes: CheckerEvent[] = [];

function status(text: string) {
  $("status").textContent = text;
}

function loadQuran(): Promise<QuranText> {
  if (quranLoad) return quranLoad;
  const pending = fetch("/quran.json")
    .then((r) => {
      if (!r.ok) throw new Error(`Quran text request failed (${r.status})`);
      return r.json();
    })
    .then(indexQuran);
  quranLoad = pending;
  pending.catch(() => {
    if (quranLoad === pending) quranLoad = null;
  });
  return pending;
}

function wordsFor(ayah: DisplayAyah): string[] {
  return script === "indopak"
    ? (ayah.wordsIndopak ??= alignIndopakWords(ayah.words, ayah.textIndopak))
    : ayah.words;
}

function mistakeWordIndices(ayah: DisplayAyah): Set<number> {
  return new Set(
    confirmedMistakes
      .filter((e) => e.location.surah === ayah.surah && e.location.ayah === ayah.ayah)
      .map((e) => displayIndex(e.location.surah, e.location.ayah, e.location.word)),
  );
}

function formatAyahNumber(number: number): string {
  const digits = "٠١٢٣٤٥٦٧٨٩";
  return String(number).replace(/\d/g, (digit) => digits[Number(digit)] ?? digit);
}

function renderAyah(ayah: DisplayAyah, currentAt?: WordRef): HTMLSpanElement {
  const key = ayahKey(ayah.surah, ayah.ayah);
  const isCurrent = currentAt !== undefined && key === ayahKey(currentAt.surah, currentAt.ayah);
  const verse = document.createElement("span");
  verse.className = "ayah";
  verse.dataset.ref = key;
  if (isCurrent && currentAt) {
    verse.id = "ayah";
    verse.classList.add("current-ayah");
    verse.dataset.word = String(currentAt.word);
  }

  const now = isCurrent && currentAt ? displayIndex(currentAt.surah, currentAt.ayah, currentAt.word) : -1;
  const mistakes = mistakeWordIndices(ayah);
  const spans = wordsFor(ayah).map((word, index) => {
    const span = document.createElement("span");
    span.className = "ayah-word";
    span.dataset.wordIndex = String(index);
    span.textContent = word;
    if (index === now) span.classList.add("now");
    if (mistakes.has(index)) span.classList.add("mistake");
    return span;
  });
  const words = script === "indopak" ? spans : spans.flatMap((span, index) => (index ? [" ", span] : [span]));
  verse.append(...words);

  const marker = document.createElement("span");
  marker.className = "ayah-number";
  marker.setAttribute("aria-label", `Ayah ${ayah.ayah}`);
  marker.textContent = formatAyahNumber(ayah.ayah);
  verse.append(marker);
  return verse;
}

function renderSurah(surah: number, currentAt?: WordRef) {
  const verses = surahs.get(surah);
  const first = verses?.[0];
  if (!verses || !first) throw new Error(`Missing Quran surah ${surah}`);
  const currentIndex = currentAt ? surahAyahIndices.get(surah)?.get(currentAt.ayah) : 0;
  if (currentAt && currentIndex === undefined)
    throw new Error(`Missing Quran ayah ${ayahKey(surah, currentAt.ayah)}`);
  const range = ayahRenderRange(verses.length, currentIndex ?? 0);

  surahTitle.textContent = first.surahName;
  surahTitle.dataset.surah = String(surah);
  const children: (Node | string)[] = [];
  verses.slice(range.start, range.end).forEach((ayah, index) => {
    if (index) children.push(" ");
    children.push(renderAyah(ayah, currentAt));
  });
  passage.replaceChildren(...children);
  passage.scrollTop = 0;
  passage.classList.toggle("font-indopak", script === "indopak");
  renderedSurah = surah;
  renderedRange = range;
  renderedScript = script;
  highlightedWord = passage.querySelector<HTMLElement>(".ayah-word.now");
  if (highlightedWord) keepWordInView(highlightedWord);
}

function initializeQuran(quran: QuranText) {
  if (currentQuran === quran) return;
  currentQuran = quran;
  surahs = new Map();
  surahAyahIndices = new Map();
  for (const ayah of quran.values()) {
    let verses = surahs.get(ayah.surah);
    if (!verses) surahs.set(ayah.surah, (verses = []));
    let indices = surahAyahIndices.get(ayah.surah);
    if (!indices) surahAyahIndices.set(ayah.surah, (indices = new Map()));
    indices.set(ayah.ayah, verses.length);
    verses.push(ayah);
  }
  renderSurah(1);
}

function load() {
  engine ??= Promise.all([
    createTilawa({
      assetBase: new URL("/v6/", location.href).href,
      onProgress: (p) => status(`Loading ${p.stage}: ${Math.round(p.fraction * 100)}%`),
    }),
    loadQuran(),
  ]).then(([tilawa, quran]): [Tilawa, QuranText] => {
    initializeQuran(quran);
    return [tilawa, quran];
  });
  engine.catch(() => (engine = null));
  return engine;
}

function showWord(at: WordRef) {
  const verses = surahs.get(at.surah);
  const ayahIndex = surahAyahIndices.get(at.surah)?.get(at.ayah);
  if (!verses || ayahIndex === undefined) throw new Error(`Missing Quran ayah ${ayahKey(at.surah, at.ayah)}`);
  if (
    at.surah !== renderedSurah ||
    script !== renderedScript ||
    !renderedRange ||
    shouldRefreshAyahWindow(ayahIndex, renderedRange, verses.length)
  )
    renderSurah(at.surah, at);
  const key = ayahKey(at.surah, at.ayah);
  let currentAyah = passage.querySelector<HTMLElement>(".ayah.current-ayah");
  if (currentAyah?.dataset.ref !== key) {
    currentAyah?.classList.remove("current-ayah");
    currentAyah?.removeAttribute("id");
    currentAyah?.removeAttribute("data-word");
    currentAyah = passage.querySelector<HTMLElement>(`.ayah[data-ref="${key}"]`);
  }
  if (!currentAyah) throw new Error(`Missing rendered Quran ayah ${key}`);
  currentAyah.id = "ayah";
  currentAyah.classList.add("current-ayah");
  currentAyah.dataset.word = String(at.word);
  highlightedWord?.classList.remove("now");
  highlightedWord = currentAyah.querySelector<HTMLElement>(
    `[data-word-index="${displayIndex(at.surah, at.ayah, at.word)}"]`,
  );
  highlightedWord?.classList.add("now");
  if (highlightedWord) keepWordInView(highlightedWord);
}

function keepWordInView(word: HTMLElement) {
  const passageBounds = passage.getBoundingClientRect();
  const wordBounds = word.getBoundingClientRect();
  if (wordBounds.top < passageBounds.top) passage.scrollTop -= passageBounds.top - wordBounds.top;
  else if (wordBounds.bottom > passageBounds.bottom) passage.scrollTop += wordBounds.bottom - passageBounds.bottom;
}

function renderMistakes(quran: QuranText) {
  const list = $("mistakes");
  list.replaceChildren();
  for (const event of confirmedMistakes) {
    const { surah, ayah, word } = event.location;
    const displayAyah = quran.get(ayahKey(surah, ayah));
    const displayWord = displayAyah ? wordsFor(displayAyah)[displayIndex(surah, ayah, word)]?.trim() : undefined;
    const copy = mistakeCopy(event);
    const li = document.createElement("li");
    li.className = "mistake-card";
    const title = document.createElement("p");
    title.className = "mistake-title";
    title.textContent = `${copy.label} · ${surah}:${ayah}`;
    const wordText = document.createElement("p");
    wordText.className = "mistake-word";
    wordText.lang = "ar";
    wordText.dir = "rtl";
    wordText.classList.toggle("font-indopak", script === "indopak");
    wordText.textContent = displayWord ?? `Word ${word}`;
    const message = document.createElement("p");
    message.className = "mistake-message";
    message.textContent = copy.message;
    li.append(title, wordText, message);
    list.append(li);
  }
}

function showMistake(quran: QuranText, event: CheckerEvent) {
  if (!addRecentMistake(confirmedMistakes, event)) return;
  renderMistakes(quran);
  if (currentWord) renderSurah(currentWord.surah, currentWord);
}

scriptSelect.addEventListener("change", () => {
  script = scriptSelect.value === "uthmani" ? "uthmani" : "indopak";
  localStorage.setItem(SCRIPT_STORAGE_KEY, script);
  if (currentQuran) {
    renderMistakes(currentQuran);
    renderSurah(currentWord?.surah ?? renderedSurah ?? 1, currentWord ?? undefined);
  }
});

void loadQuran()
  .then(initializeQuran)
  .catch((e) => status(`Couldn't load Quran text: ${e instanceof Error ? e.message : e}`));

async function start() {
  const prepared = prepareMicrophone();
  try {
    const [tilawa, quran] = await load();
    currentQuran = quran;
    const session = tilawa.startFreeRecitation({ pronunciation: true });
    session.subscribe((e: EngineEvent) => {
      if (e.type === "position" && e.state === "locked" && e.observed[0]) {
        currentWord = e.observed[0].word;
        showWord(currentWord);
      }
      if (e.type === "checker" && e.state === "confirmed") showMistake(quran, e);
    });
    confirmedMistakes.length = 0;
    renderMistakes(quran);
    if (currentWord) renderSurah(currentWord.surah, currentWord);
    mic = await tilawa.listen(session, { prepared });
    status("Listening");
    toggle.textContent = "Stop";
  } catch (e) {
    prepared.release();
    status(`Couldn't start: ${e instanceof Error ? e.message : e}`);
  }
}

async function stop() {
  await mic?.stop();
  mic = null;
  status("Stopped");
  toggle.textContent = "Start";
}

toggle.onclick = async () => {
  toggle.disabled = true;
  await (mic ? stop() : start());
  toggle.disabled = false;
};
