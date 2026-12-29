import "../fonts/quran-font.css";
import "./style.css";
import type { CheckerEvent, EngineEvent, WordRef } from "@tilawa/core";
import { createTilawa, prepareMicrophone, type Microphone, type Tilawa } from "@tilawa/core/web";
import { alignIndopakWords, ayahKey, ayahWindow, displayIndex, indexQuran, type DisplayAyah, type QuranText } from "./lib/quran-words";
import { mistakeCopy } from "./lib/mistake-copy";

const $ = (id: string) => document.getElementById(id)!;
const toggle = $("toggle") as HTMLButtonElement;
const scriptSelect = $("script") as HTMLSelectElement;
type QuranScript = "indopak" | "uthmani";
const SCRIPT_STORAGE_KEY = "tilawa-quran-script";
const savedScript = localStorage.getItem(SCRIPT_STORAGE_KEY);
let script: QuranScript = savedScript === "uthmani" ? "uthmani" : "indopak";
scriptSelect.value = script;

let engine: Promise<[Tilawa, QuranText]> | null = null;
let mic: Microphone | null = null;
let currentQuran: QuranText | null = null;
let currentWord: WordRef | null = null;
let quranOrder: DisplayAyah[] = [];
let quranIndices = new Map<string, number>();
let renderedAyahKey: string | null = null;
let renderedScript: QuranScript | null = null;
const confirmedMistakes: CheckerEvent[] = [];

function load() {
  engine ??= Promise.all([
    createTilawa({
      assetBase: new URL("/v6/", location.href).href, // dist/v6, from scripts/prepare-assets.mjs
      onProgress: (p) => status(`Loading ${p.stage}: ${Math.round(p.fraction * 100)}%`),
    }),
    fetch("/quran.json").then((r) => r.json()).then(indexQuran),
  ]);
  engine.catch(() => (engine = null));
  return engine;
}

const status = (text: string) => ($("status").textContent = text);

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

function renderVerse(container: HTMLElement, ayah: DisplayAyah | null, currentAt?: WordRef) {
  container.replaceChildren();
  if (!ayah) {
    container.hidden = true;
    return;
  }
  container.hidden = false;

  const ref = document.createElement("p");
  ref.className = "verse-reference";
  ref.textContent = `${ayah.surahNameEn} ${ayahKey(ayah.surah, ayah.ayah)}`;
  const text = document.createElement("p");
  text.className = "verse-text";
  text.lang = "ar";
  text.dir = "rtl";
  text.classList.toggle("font-indopak", script === "indopak");
  if (currentAt) {
    text.id = "ayah";
    text.dataset.ref = ayahKey(ayah.surah, ayah.ayah);
    text.dataset.word = String(currentAt.word);
  }

  const now = currentAt ? displayIndex(currentAt.surah, currentAt.ayah, currentAt.word) : -1;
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
  text.replaceChildren(...(script === "indopak" ? spans : spans.flatMap((span) => [span, " "])));
  container.replaceChildren(ref, text);
}

function renderPassage(at: WordRef) {
  const index = quranIndices.get(ayahKey(at.surah, at.ayah));
  if (index === undefined) throw new Error(`Missing Quran ayah ${ayahKey(at.surah, at.ayah)}`);
  const window = ayahWindow(quranOrder, index);
  renderVerse($("previous"), window.previous);
  renderVerse($("current"), window.current, at);
  renderVerse($("next"), window.next);
  renderedAyahKey = ayahKey(at.surah, at.ayah);
  renderedScript = script;
}

function showWord(at: WordRef) {
  const key = ayahKey(at.surah, at.ayah);
  if (key !== renderedAyahKey || script !== renderedScript) {
    renderPassage(at);
    return;
  }
  const now = displayIndex(at.surah, at.ayah, at.word);
  $("ayah").dataset.word = String(at.word);
  for (const word of $("current").querySelectorAll(".ayah-word"))
    word.classList.toggle("now", Number((word as HTMLElement).dataset.wordIndex) === now);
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
  if (confirmedMistakes.some((existing) => existing.id === event.id)) return;
  confirmedMistakes.push(event);
  renderMistakes(quran);
  if (currentWord) renderPassage(currentWord);
}

scriptSelect.addEventListener("change", () => {
  script = scriptSelect.value === "uthmani" ? "uthmani" : "indopak";
  localStorage.setItem(SCRIPT_STORAGE_KEY, script);
  if (currentQuran) {
    renderMistakes(currentQuran);
    if (currentWord) renderPassage(currentWord);
  }
});

async function start() {
  const prepared = prepareMicrophone(); // before any await: iOS only starts audio created during the tap
  try {
    const [tilawa, quran] = await load();
    currentQuran = quran;
    quranOrder = [...quran.values()];
    quranIndices = new Map(quranOrder.map((ayah, index) => [ayahKey(ayah.surah, ayah.ayah), index]));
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
    mic = await tilawa.listen(session, { prepared });
    status("Listening");
    toggle.textContent = "Stop";
  } catch (e) {
    prepared.release();
    status(`Couldn't start: ${e instanceof Error ? e.message : e}`);
  }
}

async function stop() {
  await mic?.stop(); // ends the session too
  mic = null;
  status("Stopped");
  toggle.textContent = "Start";
}

toggle.onclick = async () => {
  toggle.disabled = true;
  await (mic ? stop() : start());
  toggle.disabled = false;
};
