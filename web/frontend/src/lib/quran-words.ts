/**
 * Display text for the engine's word positions. The engine counts words in its reference (ref-v6-45); the page shows
 * Uthmani text from public/quran.json. They agree once the display text is cleaned up, except for three ayahs where
 * quran.json writes بَعْدَمَا as one word and the reference splits it in two.
 */

export interface QuranVerse {
  surah: number;
  ayah: number;
  text_uthmani: string;
  text_indopak: string;
  surah_name: string;
  surah_name_en: string;
}

export interface DisplayAyah {
  surah: number;
  ayah: number;
  surahName: string;
  surahNameEn: string;
  words: string[];
  textIndopak: string;
  wordsIndopak: string[] | null;
}

export interface AyahWindow {
  previous: DisplayAyah | null;
  current: DisplayAyah;
  next: DisplayAyah | null;
}

export interface AyahRenderRange {
  start: number;
  end: number;
}

const RENDER_WINDOW_SIZE = 7;
const RENDER_WINDOW_BEFORE = 2;
const RENDER_WINDOW_PREFETCH = 2;

export function ayahWindow(ordered: DisplayAyah[], center: number): AyahWindow {
  const current = ordered[center];
  if (!current) throw new RangeError(`No ayah at Quran position ${center}`);
  return {
    previous: ordered[center - 1] ?? null,
    current,
    next: ordered[center + 1] ?? null,
  };
}

export function ayahRenderRange(total: number, currentIndex: number): AyahRenderRange {
  if (!Number.isInteger(total) || total < 1 || !Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= total)
    throw new RangeError(`Invalid Quran window position ${currentIndex} of ${total}`);
  const size = Math.min(total, RENDER_WINDOW_SIZE);
  const start = Math.min(Math.max(0, currentIndex - RENDER_WINDOW_BEFORE), total - size);
  return { start, end: start + size };
}

export function shouldRefreshAyahWindow(currentIndex: number, range: AyahRenderRange, total: number): boolean {
  return (
    currentIndex < range.start ||
    currentIndex >= range.end ||
    (range.end < total && currentIndex >= range.end - RENDER_WINDOW_PREFETCH)
  );
}

// Pause marks (ۖ … ۜ) and the sajda mark (۩) attach to the word before them.
const ATTACHED = /^[\u06D6-\u06DC\u06E9]{1,2}$/;
const RUB_EL_HIZB = "\u06DE";
const BISMILLAH_WORDS = 4;
const ALIGNMENT_MARKS = new Set(["ﭤ", "ﳔ", "ﱪ", "ﴰ", "ﶈ"]);

function alignmentLetters(text: string): { letter: string; start: number; end: number }[] {
  const out: { letter: string; start: number; end: number }[] = [];
  let offset = 0;
  for (const original of text) {
    const start = offset;
    offset += original.length;
    if (ALIGNMENT_MARKS.has(original) || original === "۞" || original === RUB_EL_HIZB || original === "ـ") continue;
    const normalized = original === "ٰ" ? "ا" : original.normalize("NFKD");
    for (let letter of normalized) {
      if (/\p{M}/u.test(letter) || !/\p{L}/u.test(letter)) continue;
      if (letter === "ٱ") letter = "ا";
      else if (letter === "ی" || letter === "ى") letter = "ي";
      else if (letter === "ک") letter = "ك";
      out.push({ letter, start, end: offset });
    }
  }
  return out;
}

/**
 * Splits the Indo-Pak text at the same word boundaries as Uthmani text, even when the source
 * separates conjunctions or writes adjacent words together.
 */
export function alignIndopakWords(uthmaniWords: string[], indopakText: string): string[] {
  const target = uthmaniWords.flatMap((word, wordIndex) =>
    alignmentLetters(word).map(({ letter }) => ({ letter, wordIndex })),
  );
  const source = alignmentLetters(indopakText);
  if (!target.length || !source.length) return uthmaniWords.map(() => "");

  const width = source.length + 1;
  const backtrack = new Uint8Array((target.length + 1) * width);
  let previous = new Uint16Array(width);
  let current = new Uint16Array(width);
  for (let j = 1; j <= source.length; j++) {
    previous[j] = j;
    backtrack[j] = 3;
  }
  for (let i = 1; i <= target.length; i++) {
    current[0] = i;
    backtrack[i * width] = 2;
    for (let j = 1; j <= source.length; j++) {
      const substitution = previous[j - 1] + (target[i - 1].letter === source[j - 1].letter ? 0 : 1);
      const deletion = previous[j] + 1;
      const insertion = current[j - 1] + 1;
      const cell = i * width + j;
      if (substitution <= deletion && substitution <= insertion) {
        current[j] = substitution;
        backtrack[cell] = 1;
      } else if (deletion <= insertion) {
        current[j] = deletion;
        backtrack[cell] = 2;
      } else {
        current[j] = insertion;
        backtrack[cell] = 3;
      }
    }
    [previous, current] = [current, previous];
  }

  const sourceWords = new Array<number>(source.length);
  let i = target.length;
  let j = source.length;
  while (i || j) {
    const step = backtrack[i * width + j];
    if (step === 1) {
      sourceWords[j - 1] = target[i - 1].wordIndex;
      i--;
      j--;
    } else if (step === 2) {
      i--;
    } else {
      sourceWords[j - 1] = target[Math.max(0, i - 1)].wordIndex;
      j--;
    }
  }

  const starts = new Array<number | null>(uthmaniWords.length).fill(null);
  for (let index = 0; index < source.length; index++) {
    const wordIndex = sourceWords[index];
    starts[wordIndex] ??= source[index].start;
  }

  const out = new Array<string>(uthmaniWords.length).fill("");
  let start = 0;
  for (let wordIndex = 0; wordIndex < out.length; wordIndex++) {
    if (starts[wordIndex] === null) continue;
    const nextStart = starts.slice(wordIndex + 1).find((candidate) => candidate !== null);
    out[wordIndex] = indopakText.slice(start, nextStart ?? indopakText.length);
    start = nextStart ?? indopakText.length;
  }
  return out;
}

/** Uthmani words as the reference counts them for this ayah. */
export function splitDisplayWords(text: string, surah: number, ayah: number): string[] {
  const out: string[] = [];
  for (const token of text.replace(/\uFEFF/g, "").split(/\s+/)) {
    if (!token || token === RUB_EL_HIZB) continue;
    if (ATTACHED.test(token) && out.length) out[out.length - 1] += ` ${token}`;
    else out.push(token);
  }
  // quran.json prefixes the basmala to the first ayah of every surah but 1 and 9; the reference doesn't.
  if (ayah === 1 && surah !== 1 && surah !== 9 && out.length > BISMILLAH_WORDS) return out.slice(BISMILLAH_WORDS);
  return out;
}

/** "surah:ayah" → the display word that holds two reference words (word numbers are 1-based). */
const MERGED: Record<string, number> = { "2:181": 3, "8:6": 4, "13:37": 8 };

/** The 0-based display word for a 1-based reference word. */
export function displayIndex(surah: number, ayah: number, word: number): number {
  const merged = MERGED[`${surah}:${ayah}`];
  return merged !== undefined && word > merged ? word - 2 : word - 1;
}

export type QuranText = Map<string, DisplayAyah>;

export const ayahKey = (surah: number, ayah: number) => `${surah}:${ayah}`;

export function indexQuran(verses: QuranVerse[]): QuranText {
  const map: QuranText = new Map();
  for (const v of verses)
    map.set(ayahKey(v.surah, v.ayah), {
      surah: v.surah,
      ayah: v.ayah,
      surahName: v.surah_name,
      surahNameEn: v.surah_name_en,
      words: splitDisplayWords(v.text_uthmani, v.surah, v.ayah),
      textIndopak: v.text_indopak,
      wordsIndopak: null,
    });
  return map;
}

export interface SurahInfo {
  surah: number;
  nameEn: string;
  name: string;
  ayahs: number;
}

export function surahList(text: QuranText): SurahInfo[] {
  const out: SurahInfo[] = [];
  for (const a of text.values()) {
    const s = out[a.surah - 1] ?? (out[a.surah - 1] = { surah: a.surah, nameEn: a.surahNameEn, name: a.surahName, ayahs: 0 });
    s.ayahs = Math.max(s.ayahs, a.ayah);
  }
  return out;
}
