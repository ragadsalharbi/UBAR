// Arabic answer normalization — used by the host to compare submitted vs stored answers.

// Tashkeel / harakat ranges
const TASHKEEL = /[ً-ٟؐ-ؚۖ-ۜ۟-۪ۤۧۨ-ۭ]/g;
// Alef variants → bare alef
const ALEF     = /[أإآٱ]/g;
// Tatweel (kashida) → remove
const TATWEEL  = /ـ/g;

export function normalizeArabic(text) {
  if (!text) return "";
  return text
    .trim()
    .replace(TASHKEEL, "")
    .replace(ALEF,     "ا")
    .replace(TATWEEL,  "")
    .replace(/\s+/g,   "")
    .toLowerCase();
}
