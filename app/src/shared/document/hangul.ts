/** One Korean syllable, also if it is stored as two or three letters. */
export const SYLLABLE = "(?:[\\u1100-\\u1112][\\u1161-\\u1175]|[\\uac00-\\ud7a3])[\\u11a8-\\u11c2]?";

const SYLLABLES = new RegExp(SYLLABLE, "gu");

/**
 * Joins Korean letters into syllables. Names of files on macOS and some PDF tools split
 * them, and most fonts would show the letters side by side. The reader of .docx files does
 * the same in `hangul.rs`.
 */
export const composeHangul = (text: string) =>
  text.replace(SYLLABLES, (syllable) => syllable.normalize("NFC"));
