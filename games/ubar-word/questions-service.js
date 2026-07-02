// Questions service — host-only module.
// Fetches all questions once, caches them, then provides random picking.

import { db }  from "../../js/firebase-config.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/12.10.0/firebase-database.js";
import { normalizeArabic } from "./normalize.js";

let _cache = null; // { [id]: { word, hint, answer, difficulty, active } }

async function loadAll() {
  if (_cache) return _cache;
  const snap = await get(ref(db, "questions"));
  _cache = snap.exists() ? snap.val() : {};
  return _cache;
}

// Eagerly warm the cache when this module is imported.
loadAll();

/**
 * Returns a random active question not in usedIds.
 * If the pool is exhausted the full active pool is used (ignoring usedIds).
 * @param {Record<string,true>} usedIds
 * @param {"easy"|"mid"|"hard"|"mixed"|null} difficulty
 * @returns {Promise<{id,word,hint,acceptedAnswers}|null>}
 */
export async function getRandomQuestion(usedIds = {}, difficulty = null) {
  const all = await loadAll();

  const byDiff = ([, q]) =>
    !difficulty || difficulty === "mixed" || q.difficulty === difficulty;

  let pool = Object.entries(all)
    .filter(([, q]) => q.active)
    .filter(byDiff)
    .filter(([id])  => !usedIds[id]);

  // Exhausted → reuse full pool (same difficulty filter)
  if (!pool.length) {
    pool = Object.entries(all).filter(([, q]) => q.active).filter(byDiff);
  }

  if (!pool.length) return null;

  const [id, q] = pool[Math.floor(Math.random() * pool.length)];
  return {
    id,
    word:            q.word,
    hint:            q.hint,
    acceptedAnswers: q.answer.split("+").map(normalizeArabic),
  };
}

/**
 * Returns the normalised accepted answers for a question.
 * Host calls this when validating a submission.
 */
export async function getQuestionAnswers(questionId) {
  const all = await loadAll();
  const q   = all[questionId];
  if (!q) return [];
  return q.answer.split("+").map(normalizeArabic);
}
