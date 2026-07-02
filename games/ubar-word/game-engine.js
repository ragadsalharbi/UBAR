// ── Game Engine — HOST ONLY ───────────────────────────────────────────────────
// Runs exclusively in the host's browser tab.  Manages the authoritative timer,
// validates submitted answers, drives all state transitions and writes results
// back to Firebase so every connected client sees the same game state.
//
// Bridge (LTR): −5…−1 الكثبان | 0 centre | +1…+5 اللهيب
//   TeamA (اللهيب) correct → axe −1 (toward الكثبان / left)
//   TeamB (الكثبان) correct → axe +1 (toward اللهيب / right)
//   axePosition = −5 → TeamA wins   axePosition = +5 → TeamB wins

import { getRandomQuestion, getQuestionAnswers } from "./questions-service.js";
import {
  writeGameStart, writeCorrectAnswer, writeQuestionTimerStart, writeTurnExpired, writeGameOver,
  readGameState, readSlots, listenAnswers,
} from "./game-db.js";
import { normalizeArabic } from "./normalize.js";
import {
  normalizeAxePosition, clampAxePosition, AXE_POS_MIN, AXE_POS_MAX,
} from "./bridge-pos.js";

// ── Module-level engine state ─────────────────────────────────────────────────
let _room          = null;
let _timerHandle   = null;
let _unsubAnswers  = null;
let _cachedSlots   = {};
let _processing    = false; // guard against concurrent correct-answer writes

const CORRECT_REVEAL_MS = 2000;

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Initialise the game.  Called once by the host's game page.
 * Picks the first question, writes full game state to Firebase,
 * then arms the timer and starts watching answer submissions.
 */
export async function startGame(roomCode, difficulty = "mixed") {
  _room = roomCode;

  const lobbyGame = await readGameState(roomCode);
  const perQMs    = _perQuestionMs(lobbyGame);

  const firstWord = await getRandomQuestion({}, difficulty);

  // Both teams see all questions simultaneously — no starting turn
  await writeGameStart(roomCode, firstWord, difficulty, perQMs);
  _armTimer(roomCode, 1, perQMs);
  await _startAnswerWatcher(roomCode);
}

/** Tear down the engine (called when game ends or host navigates away). */
export function stopEngine() {
  _clearTimer();
  if (_unsubAnswers) { _unsubAnswers(); _unsubAnswers = null; }
  _processing = false;
  _room       = null;
}

// ── Answer watcher ────────────────────────────────────────────────────────────

async function _startAnswerWatcher(roomCode) {
  if (_unsubAnswers) _unsubAnswers();

  // Cache slots once; re-read if a player joins/leaves (rare mid-game).
  _cachedSlots = await readSlots(roomCode);

  _unsubAnswers = listenAnswers(roomCode, (answers) => {
    for (const [playerId, sub] of Object.entries(answers)) {
      _handleSubmission(roomCode, playerId, sub).catch(console.error);
    }
  });
}

// ── Submission validation ─────────────────────────────────────────────────────

async function _handleSubmission(roomCode, playerId, sub) {
  if (_processing) return;

  const game = await readGameState(roomCode);
  if (!game || game.phase !== "playing")  return;
  if (sub.seq !== game.currentWord?.seq)  return; // stale

  // Determine submitter's team from cached slots
  const slot       = Object.entries(_cachedSlots).find(([, pid]) => pid === playerId)?.[0];
  const playerTeam = _slotToTeam(slot);
  if (!playerTeam) return; // spectator

  const accepted   = await getQuestionAnswers(game.currentWord.questionId);
  const normalised = normalizeArabic(sub.text);
  const isCorrect  = accepted.some(a => a === normalised);

  if (!isCorrect) return;

  // ── Correct answer — first team to answer wins this question ─────────────
  _processing = true;
  _clearTimer();

  const axePos = normalizeAxePosition(game.axePosition);
  const newAxePos = clampAxePosition(
    playerTeam === "teamA" ? axePos - 1 : axePos + 1,
  );

  const newScore  = (game.scores?.[playerTeam] ?? 0) + 1;
  const nextSeq   = (game.currentWord.seq ?? 1) + 1;

  if (newAxePos <= AXE_POS_MIN) {
    await writeGameOver(roomCode, "teamA", newAxePos);
    _processing = false;
    stopEngine();
    return;
  }
  if (newAxePos >= AXE_POS_MAX) {
    await writeGameOver(roomCode, "teamB", newAxePos);
    _processing = false;
    stopEngine();
    return;
  }

  // Win by time limit
  if (_isTimeUp(game)) {
    const winner = _timeWinner(newAxePos, { ...game.scores, [playerTeam]: newScore });
    await writeGameOver(roomCode, winner, newAxePos);
    _processing = false;
    stopEngine();
    return;
  }

  // Continue — new question shown to both teams; both teams' wordsSeen advances
  const nextWord    = await getRandomQuestion(game.usedQuestions ?? {}, game.difficulty);
  const newSeenA    = (game.wordsSeen?.teamA ?? 0) + 1;
  const newSeenB    = (game.wordsSeen?.teamB ?? 0) + 1;
  const lastCorrect = { word: game.currentWord.word, answer: sub.text, team: playerTeam, seq: game.currentWord.seq };
  await writeCorrectAnswer(roomCode, playerTeam, newAxePos, newScore, nextWord, nextSeq, newSeenA, newSeenB, lastCorrect, playerId);

  _processing = false;
  _scheduleTimerAfterReveal(roomCode, nextSeq);
}

// ── Timer ─────────────────────────────────────────────────────────────────────

function _armTimer(roomCode, seq, duration) {
  _clearTimer();
  // +600 ms grace — absorbs network latency so the host doesn't
  // fire before non-host clients have had a chance to submit.
  _timerHandle = setTimeout(() => _onTimerExpired(roomCode, seq), duration + 600);
}

function _clearTimer() {
  if (_timerHandle) { clearTimeout(_timerHandle); _timerHandle = null; }
}

/** After the correct-answer reveal, start a full question timer (not leftover time). */
function _scheduleTimerAfterReveal(roomCode, seq) {
  setTimeout(async () => {
    if (_room !== roomCode) return;
    const game = await readGameState(roomCode);
    if (!game || game.phase !== "playing" || game.currentWord?.seq !== seq) return;
    const dur = _perQuestionMs(game);
    await writeQuestionTimerStart(roomCode);
    _armTimer(roomCode, seq, dur);
  }, CORRECT_REVEAL_MS);
}

async function _onTimerExpired(roomCode, expectedSeq) {
  _timerHandle = null;

  const game = await readGameState(roomCode);
  if (!game || game.phase !== "playing")          return;
  if (game.currentWord?.seq !== expectedSeq)      return; // already advanced

  // Win by time limit
  if (_isTimeUp(game)) {
    await writeGameOver(roomCode, _timeWinner(game.axePosition, game.scores), game.axePosition);
    stopEngine();
    return;
  }

  // Neither team answered — advance the question for both teams, no turn flip
  const nextSeq  = (game.currentWord.seq ?? 1) + 1;
  const nextWord = await getRandomQuestion(game.usedQuestions ?? {}, game.difficulty);
  const newSeenA = (game.wordsSeen?.teamA ?? 0) + 1;
  const newSeenB = (game.wordsSeen?.teamB ?? 0) + 1;

  await writeTurnExpired(roomCode, nextWord, nextSeq, newSeenA, newSeenB);
  _armTimer(roomCode, nextSeq, _perQuestionMs(game));
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function _perQuestionMs(game) {
  if (!game || typeof game.timerDuration !== "number") return 8000;
  return Math.min(120000, Math.max(3000, game.timerDuration));
}

function _slotToTeam(slotId) {
  if (!slotId) return null;
  return slotId.startsWith("teamA") ? "teamA" : "teamB";
}

function _isTimeUp(game) {
  if (!game.gameStartTime) return false;
  return Date.now() - game.gameStartTime >= (game.gameDuration ?? 180000);
}

function _timeWinner(axePos, scores) {
  const pos = normalizeAxePosition(axePos);
  if (pos <= AXE_POS_MIN) return "teamA";
  if (pos >= AXE_POS_MAX) return "teamB";
  if (pos < 0) return "teamA";
  if (pos > 0) return "teamB";
  const a = scores?.teamA ?? 0, b = scores?.teamB ?? 0;
  if (a > b) return "teamA";
  if (b > a) return "teamB";
  return "draw";
}
