// All Firebase Realtime Database operations for the ubar-word game.

import { normalizeAxePosition } from "./bridge-pos.js";
import { db } from "../../js/firebase-config.js";
import {
  ref, update, get, onValue, serverTimestamp, onDisconnect,
} from "https://www.gstatic.com/firebasejs/12.10.0/firebase-database.js";

// ── Ref helpers ───────────────────────────────────────────────────────────────
export const G = {
  root:    (room)           => ref(db, `rooms/${room}`),
  game:    (room, path = "") => ref(db, `rooms/${room}/game${path ? "/" + path : ""}`),
  answers: (room, pid = "")  => ref(db, `rooms/${room}/answers${pid ? "/" + pid : ""}`),
  slots:   (room)           => ref(db, `rooms/${room}/slots`),
  players: (room)           => ref(db, `rooms/${room}/players`),
};

// ── One-time reads ────────────────────────────────────────────────────────────
export const readGameState = async (room) => {
  const s = await get(G.game(room));
  if (!s.exists()) return null;
  const v = s.val();
  if (v != null && typeof v.axePosition === "number") {
    return { ...v, axePosition: normalizeAxePosition(v.axePosition) };
  }
  return v;
};

export const readSlots = async (room) => {
  const s = await get(G.slots(room));
  return s.exists() ? s.val() : {};
};

export const readPlayers = async (room) => {
  const s = await get(G.players(room));
  return s.exists() ? s.val() : {};
};

// ── Real-time listeners (return unsubscribe fn) ───────────────────────────────
export function listenGameState(room, cb) {
  return onValue(G.game(room), (snap) => {
    if (!snap.exists()) return;
    const raw = snap.val();
    if (raw == null || typeof raw !== "object") return;
    const v = typeof raw.axePosition === "number"
      ? { ...raw, axePosition: normalizeAxePosition(raw.axePosition) }
      : raw;
    cb(v);
  });
}

export function listenAnswers(room, cb) {
  return onValue(G.answers(room), snap => {
    if (snap.exists()) cb(snap.val());
  });
}

// ── Writes ────────────────────────────────────────────────────────────────────

/** Host: atomically initialise all game state when the game starts. */
export async function writeGameStart(room, firstWord, difficulty, timerDurationMs = 8000) {
  await update(G.root(room), {
    "game/status":          "playing",
    "game/phase":           "playing",
    "game/gameStartTime":   serverTimestamp(),
    "game/gameDuration":    180000,
    "game/axePosition":     0,
    "game/currentTurn":     null,  // no turn — first to answer wins each question
    "game/scores/teamA":    0,
    "game/scores/teamB":    0,
    "game/wordsSeen/teamA": 1,     // both teams see the first question
    "game/wordsSeen/teamB": 1,
    "game/timerDuration":   timerDurationMs,
    "game/winner":          null,
    "game/difficulty":      difficulty,
    "game/currentWord/questionId": firstWord.id,
    "game/currentWord/word":       firstWord.word,
    "game/currentWord/hint":       firstWord.hint,
    "game/currentWord/seq":        1,
    "game/timerStart":      serverTimestamp(),
    [`game/usedQuestions/${firstWord.id}`]: true,
    "game/currentQuestion": null,
    "game/endReason":        null,
    "game/playerStats":      null,
    "game/correctHistory":   null,
  });
}

/** Host: commit a correct-answer state update (first team to answer wins the point). */
export async function writeCorrectAnswer(room, team, newAxePos, newScore, nextWord, nextSeq, newSeenA, newSeenB, lastCorrect, scoringPlayerId) {
  const prevCorrect = scoringPlayerId
    ? (await readGameState(room))?.playerStats?.[scoringPlayerId]?.correct ?? 0
    : 0;

  const patch = {
    "game/axePosition":              newAxePos,
    "game/currentTurn":              team,
    [`game/scores/${team}`]:         newScore,
    "game/wordsSeen/teamA":          newSeenA,
    "game/wordsSeen/teamB":          newSeenB,
    "game/lastCorrect/word":         lastCorrect.word,
    "game/lastCorrect/answer":       lastCorrect.answer,
    "game/lastCorrect/team":         lastCorrect.team,
    "game/lastCorrect/playerId":     scoringPlayerId ?? null,
    "game/lastCorrect/seq":          lastCorrect.seq,
    "game/currentWord/questionId":   nextWord.id,
    "game/currentWord/word":         nextWord.word,
    "game/currentWord/hint":         nextWord.hint,
    "game/currentWord/seq":          nextSeq,
    [`game/usedQuestions/${nextWord.id}`]: true,
    "answers":                       null,
  };

  if (scoringPlayerId) {
    patch[`game/playerStats/${scoringPlayerId}/correct`] = prevCorrect + 1;
  }

  if (lastCorrect?.seq != null) {
    patch[`game/correctHistory/${lastCorrect.seq}`] = {
      word:     lastCorrect.word,
      answer:   lastCorrect.answer,
      team:     lastCorrect.team,
      playerId: scoringPlayerId ?? null,
    };
  }

  await update(G.root(room), patch);
}

/** Host: start the per-question clock when the new question becomes active (after reveal). */
export async function writeQuestionTimerStart(room) {
  await update(G.game(room), { timerStart: serverTimestamp() });
}

/** Host: timer expired — advance to next question for both teams, no turn change. */
export async function writeTurnExpired(room, nextWord, nextSeq, newSeenA, newSeenB) {
  await update(G.root(room), {
    "game/wordsSeen/teamA":               newSeenA,
    "game/wordsSeen/teamB":               newSeenB,
    "game/currentWord/questionId":         nextWord.id,
    "game/currentWord/word":               nextWord.word,
    "game/currentWord/hint":               nextWord.hint,
    "game/currentWord/seq":                nextSeq,
    "game/timerStart":                     serverTimestamp(),
    [`game/usedQuestions/${nextWord.id}`]:  true,
    "answers":                             null,
  });
}

/** Host: mark the game as ended. Setting timerStart null stops all client timers. */
export async function writeGameOver(room, winner, finalAxePos, endReason = null) {
  await update(G.game(room), {
    phase:       "ended",
    status:      "ended",
    winner,
    axePosition: finalAxePos,
    timerStart:  null,
    endReason:   endReason ?? null,
  });
}

/** Cancel onDisconnect handlers before intentional navigation (mirrors main app behaviour). */
export async function cancelWordGamePlayerDisconnects(roomCode, playerId, mySlotId) {
  const base = `rooms/${roomCode}`;
  const cancels = [
    onDisconnect(ref(db, `${base}/players/${playerId}`)).cancel(),
    onDisconnect(ref(db, base)).cancel(),
    onDisconnect(ref(db, `${base}/game/hostId`)).cancel(),
  ];
  if (mySlotId) {
    cancels.push(onDisconnect(ref(db, `${base}/slots/${mySlotId}`)).cancel());
  }
  await Promise.all(cancels);
}

/** Reset word-game fields so the main app treats the room as back in the lobby. Players + slots unchanged. */
export async function writeReturnToLobby(room) {
  await update(G.root(room), {
    "game/status":            "lobby",
    "game/phase":             "waiting",
    "game/winner":            null,
    "game/endReason":         null,
    "game/timerStart":        null,
    "game/gameStartTime":     null,
    "game/currentTurn":       null,
    "game/scores/teamA":      null,
    "game/scores/teamB":      null,
    "game/wordsSeen/teamA":   null,
    "game/wordsSeen/teamB":   null,
    "game/lastCorrect":       null,
    "game/correctHistory":    null,
    "game/playerStats":       null,
    "game/currentWord":       null,
    "game/usedQuestions":     null,
    "game/currentQuestion":   null,
    "answers":                null,
    "game/axePosition":       0,
  });
}

/** Remove this player's slot, player record, and hostId when they were host. */
export async function removePlayerPresenceFromRoom(roomCode, playerId, mySlotId, clearHostId) {
  const patch = {
    [`players/${playerId}`]: null,
  };
  if (mySlotId) patch[`slots/${mySlotId}`] = "";
  if (clearHostId) patch["game/hostId"] = null;
  await update(G.root(roomCode), patch);
}

/** Player: submit an answer attempt. */
export async function submitAnswerDB(room, playerId, text, seq) {
  await update(G.answers(room, playerId), {
    text,
    seq,
    submittedAt: serverTimestamp(),
  });
}
