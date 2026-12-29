import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  alignIndopakWords,
  ayahRenderRange,
  ayahWindow,
  displayIndex,
  indexQuran,
  shouldRefreshAyahWindow,
  splitDisplayWords,
  surahList,
  type QuranVerse,
} from "../src/lib/quran-words";
import { mistakeCopy } from "../src/lib/mistake-copy";

const verses = JSON.parse(readFileSync(new URL("../public/quran.json", import.meta.url), "utf8")) as QuranVerse[];
const quran = indexQuran(verses);

it("attaches pause marks to the word before them", () => {
  expect(splitDisplayWords("ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ", 2, 2)).toEqual(["ذَٰلِكَ", "ٱلْكِتَٰبُ", "لَا", "رَيْبَ ۛ", "فِيهِ ۛ"]);
});

it("drops the basmala quran.json prefixes to first ayahs, except in Al-Fatiha", () => {
  expect(quran.get("2:1")!.words).toEqual(["الٓمٓ"]);
  expect(quran.get("1:1")!.words).toHaveLength(4);
  const raw = (s: number, a: number) => verses.find((v) => v.surah === s && v.ayah === a)!.text_uthmani.split(" ");
  expect(quran.get("9:1")!.words[0]).toBe(raw(9, 1)[0]);
  expect(quran.get("36:1")!.words).toEqual([raw(36, 1)[4]]);
});

it("drops the rub el hizb sign", () => {
  const raw = verses.find((v) => v.surah === 2 && v.ayah === 26)!.text_uthmani.split(" ");
  expect(raw[0]).toBe("\u06DE");
  expect(quran.get("2:26")!.words[0]).toBe(raw[1]);
});

it("indexes Indo-Pak display words without changing Uthmani words", () => {
  const indopak = quran.get("1:2")!;
  expect(alignIndopakWords(indopak.words, indopak.textIndopak).map((word) => word.trim())).toEqual([
    "اَلْحَمْدُ",
    "لِلّٰهِ",
    "رَبِّ",
    "الْعٰلَمِیْنَۙ",
  ]);
  expect(quran.get("2:1")!.textIndopak).toContain("الٓمّٓۚ");
  expect(indopak.words).toEqual(["ٱلْحَمْدُ", "لِلَّهِ", "رَبِّ", "ٱلْعَٰلَمِينَ"]);
});

it("keeps every Indo-Pak verse aligned to the Uthmani word slots", () => {
  for (const ayah of quran.values()) {
    const words = alignIndopakWords(ayah.words, ayah.textIndopak);
    expect(words).toHaveLength(ayah.words.length);
    expect(words.every((word) => /\S/u.test(word))).toBe(true);
    expect(words.join("")).toBe(ayah.textIndopak);
  }
});

it("maps reference words onto display words", () => {
  expect(displayIndex(112, 1, 1)).toBe(0);
  // 2:181 word 3+4 (بَعْدَ مَا) are one display word.
  expect(displayIndex(2, 181, 3)).toBe(2);
  expect(displayIndex(2, 181, 4)).toBe(2);
  expect(displayIndex(2, 181, 5)).toBe(3);
  expect(quran.get("2:181")!.words[displayIndex(2, 181, 14)]).toBe("عَلِيمٌۭ");
});

it("lists 114 surahs with their ayah counts", () => {
  const list = surahList(quran);
  expect(list).toHaveLength(114);
  expect(list[0]).toMatchObject({ surah: 1, ayahs: 7 });
  expect(list[1].ayahs).toBe(286);
});

it("returns the neighboring ayahs across surah boundaries", () => {
  const ordered = [...quran.values()];
  const index = (surah: number, ayah: number) => ordered.findIndex((v) => v.surah === surah && v.ayah === ayah);
  expect(ayahWindow(ordered, index(2, 1))).toMatchObject({
    previous: { surah: 1, ayah: 7 },
    current: { surah: 2, ayah: 1 },
    next: { surah: 2, ayah: 2 },
  });
  expect(ayahWindow(ordered, index(1, 1)).previous).toBeNull();
  expect(ayahWindow(ordered, index(114, 6)).next).toBeNull();
});

it("keeps a small ayah window and refreshes it before the reader reaches its end", () => {
  const initial = ayahRenderRange(286, 0);
  expect(initial).toEqual({ start: 0, end: 7 });
  expect(shouldRefreshAyahWindow(4, initial, 286)).toBe(false);
  expect(shouldRefreshAyahWindow(5, initial, 286)).toBe(true);

  const next = ayahRenderRange(286, 5);
  expect(next).toEqual({ start: 3, end: 10 });
  expect(shouldRefreshAyahWindow(9, next, 286)).toBe(true);

  const final = ayahRenderRange(286, 285);
  expect(final).toEqual({ start: 279, end: 286 });
  expect(shouldRefreshAyahWindow(285, final, 286)).toBe(false);
});

it("explains a short madd using the requested wording", () => {
  expect(
    mistakeCopy({
      errorClass: "madd_natural",
      madd: { held: 1, expected: { min: 2, max: 2 }, direction: "short", rule: "tabii" },
    }),
  ).toEqual({ label: "Madd", message: "This stretch (madd) sounded shorter than required." });
});
