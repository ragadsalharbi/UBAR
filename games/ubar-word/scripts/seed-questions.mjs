// Transforms data/questions_seed.json into a Firebase Realtime Database-ready JSON object.
// Each question gets a UUID key plus the difficulty, active, and created_at fields.
// Run from UBAR/: MSYS_NO_PATHCONV=1 firebase database:set -f /questions games/ubar-word/scripts/questions-db.json

import { readFileSync, writeFileSync } from "fs";
import { randomUUID }                  from "crypto";
import { join, dirname }               from "path";
import { fileURLToPath }               from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const SRC  = join(__dirname, "../data/questions_seed.json");
const DEST = join(__dirname, "questions-db.json");

const raw  = JSON.parse(readFileSync(SRC, "utf8"));
const now  = Date.now();
const questions = {};
const counts    = {};

for (const difficulty of ["easy", "mid", "hard"]) {
  counts[difficulty] = 0;
  for (const q of (raw[difficulty] || [])) {
    const id = randomUUID();
    questions[id] = {
      word:       q.word,
      hint:       q.hint,
      answer:     q.answer,
      difficulty,
      active:     true,
      created_at: now,
    };
    counts[difficulty]++;
  }
}

writeFileSync(DEST, JSON.stringify(questions, null, 2));

const total = Object.keys(questions).length;
console.log("Questions prepared:");
for (const [diff, count] of Object.entries(counts)) {
  console.log(`  ${diff.padEnd(6)}: ${count}`);
}
console.log(`  ${"total".padEnd(6)}: ${total}`);
console.log(`\nOutput → scripts/questions-db.json`);
