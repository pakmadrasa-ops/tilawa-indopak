import type { CheckerEvent } from "@tilawa/core";

export interface MistakeCopy {
  label: string;
  message: string;
}

type MistakeInput = Pick<CheckerEvent, "errorClass" | "madd">;

const COPY: Record<CheckerEvent["errorClass"], MistakeCopy> = {
  wrong_word: { label: "Wrong word", message: "This word sounded different from the Quranic text." },
  omitted_word: { label: "Omitted word", message: "This word was missed in the recitation." },
  added_word: { label: "Added word", message: "This word is not part of the Quranic text here." },
  skipped_passage: { label: "Skipped passage", message: "This part of the Quranic text appears to have been missed." },
  short_vowel: { label: "Short vowel", message: "This short vowel did not sound as required." },
  long_vowel: { label: "Long vowel", message: "This long vowel did not sound as required." },
  vowel_length: { label: "Vowel length", message: "This vowel's length did not match the required recitation." },
  consonant_h_ha: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_ain_hamza: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_sad_sin: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_dad_dal: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_ta_ta: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_qaf_kaf: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_dhal_zay: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_tha_sin: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_zha_dhal: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_kha_ha: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_shin_sin: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  consonant_other: { label: "Letter sound", message: "This consonant sounded closer to a different letter." },
  missing_shadda: { label: "Shadda", message: "This letter sounded like it was missing its doubled sound." },
  madd_natural: { label: "Madd", message: "This stretch (madd) did not match the required length." },
  tafkheem: { label: "Tafkheem", message: "This letter's heaviness did not sound as required." },
  ghunna: { label: "Ghunna", message: "This nasal sound did not sound as required." },
  qalqalah: { label: "Qalqalah", message: "This letter's echoing sound did not sound as required." },
};

export function mistakeCopy(event: MistakeInput): MistakeCopy {
  if (event.errorClass === "madd_natural" && event.madd?.direction === "short")
    return { label: "Madd", message: "This stretch (madd) sounded shorter than required." };
  if (event.errorClass === "madd_natural" && event.madd?.direction === "long")
    return { label: "Madd", message: "This stretch (madd) sounded longer than required." };
  return COPY[event.errorClass];
}
