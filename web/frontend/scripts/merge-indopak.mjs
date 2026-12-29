#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = join(frontend, "dist/quran_full.txt");
const quranPath = join(frontend, "public/quran.json");
const BISMILLAH = "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ";

function fail(message) {
  throw new Error(message);
}

function parseSource(text) {
  const chapters = new Map();
  let surah = null;
  for (const [index, rawLine] of text.split(/\r?\n/u).entries()) {
    const heading = rawLine.match(/^--- Surah (\d+): .*\((?:[^,]+,\s*)?(\d+) ayaat\) ---$/u);
    if (heading) {
      surah = Number(heading[1]);
      if (chapters.has(surah)) fail(`Duplicate Surah ${surah} heading at line ${index + 1}`);
      chapters.set(surah, { expectedCount: Number(heading[2]), verses: [] });
      continue;
    }
    if (surah === null || !rawLine.trim() || rawLine.startsWith("=") || rawLine.startsWith("PARA ")) continue;

    const line = rawLine.trim();
    const marker = line.match(/\((\d+)\)(.*)$/u);
    const verse = {
      number: marker ? Number(marker[1]) : null,
      text: marker ? `${line.slice(0, marker.index)}${marker[2]}`.trim() : line,
      line: index + 1,
    };
    chapters.get(surah).verses.push(verse);
  }
  if (chapters.size !== 114) fail(`Expected 114 Surah headings; found ${chapters.size}`);
  return chapters;
}

function mapSource(chapters, records) {
  const mapped = new Map();
  const put = (surah, ayah, text) => {
    const key = `${surah}:${ayah}`;
    if (!records.has(key)) fail(`Source maps to missing Quran record ${key}`);
    if (mapped.has(key)) fail(`Duplicate Indo-Pak text for ${key}`);
    mapped.set(key, text);
  };

  for (let surah = 1; surah <= 114; surah++) {
    const chapter = chapters.get(surah);
    if (!chapter) fail(`Missing Surah ${surah}`);
    if (chapter.verses.length !== chapter.expectedCount)
      fail(`Surah ${surah}: expected ${chapter.expectedCount} text rows, found ${chapter.verses.length}`);

    if (surah === 1) {
      const verses = chapter.verses;
      const unnumbered = verses.filter((verse) => verse.number === null);
      if (unnumbered.length !== 1 || verses.at(-1)?.number !== 7)
        fail(`Surah 1: expected one unnumbered line before verse 7; found ${unnumbered.length}`);
      for (let index = 0; index < 5; index++) {
        if (verses[index].number !== index + 1) fail(`Surah 1: unexpected source verse at line ${verses[index].line}`);
        put(1, index + 2, verses[index].text);
      }
      if (verses[5].number !== null || verses[6].number !== 7)
        fail("Surah 1: expected its last verse to span the unnumbered line and verse 7 line");
      put(1, 7, `${verses[5].text} ${verses[6].text}`.trim());
      continue;
    }

    for (let index = 0; index < chapter.verses.length; index++) {
      const verse = chapter.verses[index];
      if (verse.number !== index + 1)
        fail(`Surah ${surah}: expected source verse ${index + 1} at line ${verse.line}, found ${verse.number}`);
      put(surah, verse.number, verse.text);
    }
  }

  if (mapped.size !== 6235) fail(`Expected 6,235 source-mapped ayahs; found ${mapped.size}`);
  return mapped;
}

const source = await readFile(sourcePath, "utf8");
const chapters = parseSource(source);
const original = await readFile(quranPath, "utf8");
const verses = JSON.parse(original.replace(/^\uFEFF/u, ""));
if (!Array.isArray(verses) || verses.length !== 6236) fail(`Expected 6,236 Quran records; found ${verses.length}`);

const records = new Map();
for (const verse of verses) {
  const key = `${verse.surah}:${verse.ayah}`;
  if (records.has(key)) fail(`Duplicate Quran record ${key}`);
  records.set(key, verse);
}
const indopak = mapSource(chapters, records);

const bismillahVerse = chapters.get(27).verses[29]?.text;
if (!bismillahVerse?.includes(BISMILLAH)) fail("Could not verify the Indo-Pak basmala spelling in Surah 27:30");
indopak.set("1:1", BISMILLAH);
for (let surah = 2; surah <= 114; surah++) {
  if (surah !== 9) {
    const key = `${surah}:1`;
    indopak.set(key, `${BISMILLAH} ${indopak.get(key)}`);
  }
}
if (indopak.size !== verses.length) fail(`Mapped ${indopak.size} texts for ${verses.length} Quran records`);

const updated = verses.map((verse) => {
  const text = indopak.get(`${verse.surah}:${verse.ayah}`);
  if (!text) fail(`Missing Indo-Pak text for ${verse.surah}:${verse.ayah}`);
  const result = {};
  for (const [key, value] of Object.entries(verse)) {
    if (key === "text_indopak") continue;
    if (key === "surah_name") result.text_indopak = text;
    result[key] = value;
  }
  if (!Object.hasOwn(result, "text_indopak")) fail(`Missing surah_name field for ${verse.surah}:${verse.ayah}`);
  return result;
});

await writeFile(quranPath, JSON.stringify(updated, null, 2));
console.log(`Updated ${updated.length.toLocaleString("en-US")} ayahs; 0 mapping mismatches.`);
console.log("Applied source alignment: Al-Fatiha 1:2-7, plus a verified standalone basmala and basmala prefixes.");
