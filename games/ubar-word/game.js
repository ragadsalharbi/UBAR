// ── ubar-word main controller ─────────────────────────────────────────────────
// Entry point for the game page.  Reads ?room= and ?player= from the URL,
// determines the player's role, and drives the full game UI.
//
// Architecture
//   • Host tab   : imports game-engine.js, calls startGame(), manages the timer
//   • Player tabs: only watch Firebase, submit answers via game-db.js
//   • All tabs   : share the same rendering loop driven by listenGameState

import {
  readGameState, readSlots, readPlayers, listenGameState, submitAnswerDB, writeGameOver,
  cancelWordGamePlayerDisconnects, removePlayerPresenceFromRoom,
  writeReturnToLobby,
} from "./game-db.js";
import { clearLocalPlayerData, escapeHtml } from "../../js/utils.js";
import {
  normalizeAxePosition, axePositionToCellIndex,
  AXE_POS_MIN, AXE_POS_MAX, AXE_POS_CENTER,
} from "./bridge-pos.js";
import { state } from "../../js/state.js";
import {
  clearDisconnectedAt, attachPresenceDisconnectHooks,
  startHostDisconnectCleanup, stopHostDisconnectCleanup,
} from "../../js/firebase-db.js";

// ── URL params ────────────────────────────────────────────────────────────────
const params   = new URLSearchParams(window.location.search);
const roomCode = params.get("room");
const playerId = params.get("player");

// ── Role + team ───────────────────────────────────────────────────────────────
let isHost    = false;
let myTeam    = null;   // "teamA" | "teamB" | null (spectator)
let mySlotId  = null;   // e.g. teamA1 — for Firebase cleanup on leave

// ── Reactive game state (updated by Firebase listener) ────────────────────────
let gs = {};   // mirrors rooms/{code}/game/

// ── Match timer (session countdown) — independent setInterval ─────────────────
let _matchTimerInterval = null;
let _matchTimeRemainingMs = 0;

// ── Question timer — rAF progress bar + label, never tied to match timer ──────
let _questionStartTime = null;
let _questionDurationMs = 8000;
let _questionAnimFrameId = null;

// ── Pending answer feedback timeout ──────────────────────────────────────────
let _lastSubmitSeq = -1;

// ── DOM refs (resolved after DOMContentLoaded) ────────────────────────────────
let axeEl, bridgeRoadEl, timerFillEl, timerLabelEl,
    wordTextEl, hintTextEl, wordCardEl,
    answerInputEl, btnSubmitEl, answerRowEl, waitingRowEl, spectatorRowEl,
    scoreValAEl, scoreValBEl, scoreBlockAEl, scoreBlockBEl,
    turnBadgeEl, gameClockEl, btnEndGameEl,
    phaseLoadingEl, phasePlayingEl, phaseOverEl,
    resultsWinnerIconWrapEl, resultsWinnerIconEl, resultsWinnerHeadingEl, resultsWinnerSubEl,
    resultsScoreWinnerIconEl, resultsScoreWinnerNameEl, resultsScoreWinnerPtsEl,
    resultsScoreLoserIconEl, resultsScoreLoserNameEl, resultsScoreLoserPtsEl,
    resultsLeaderboardEl, resultsFooterNoteEl, resultsFooterTextEl,
    btnStoryEndEl, btnReturnLobbyEl,
    storyEndOverlayEl, storyEndCloseEl, storyEndImgEl,
    btnLeaveSessionEl, btnLeaveLoadingEl,
    answerHistoryEl,
    wordCardBodyEl, correctRevealEl, correctRevealAnswerEl, correctRevealPlayerEl;

const AXE_IMG_LEFT  = "../../images/axe-left.png";
const AXE_IMG_RIGHT = "../../images/axe-right.png";
const CORRECT_REVEAL_MS      = 2000;

let   _prevLastCorrectSeq = null;
let   _playersCache = {};
let   _lastHistoryTopSeq = null;
let   _historyRenderKey = "";
let   _revealActive = false;
let   _revealTimer = null;

// Stored reference to stopEngine (set when the host dynamically imports the engine)
let _stopEngine = null;

let _lobbyReturnCommitted = false;

const TEAM_META = {
  teamA: { name: "اللهيب", icon: "../../images/laheeb.jpeg", winHeading: "فاز فريق اللهيب!", winSub: "حين يشتعل اللهيب... ينتهي كل شيء" },
  teamB: { name: "الكثبان", icon: "../../images/kuthban.jpeg", winHeading: "فاز فريق الكثبان!", winSub: "حين تهمس الرمال... يقترب الهلاك" },
};

function _teamIconImg(team) {
  const meta = TEAM_META[team];
  if (!meta) return "";
  return `<img class="team-icon" src="${meta.icon}" alt="${escapeHtml(meta.name)}" width="28" height="28">`;
}

// ═════════════════════════════════════════════════════════════════════════════
// BOOT
// ═════════════════════════════════════════════════════════════════════════════
document.addEventListener("DOMContentLoaded", async () => {
  _bindDom();
  _bindStaticHandlers();

  if (!roomCode || !playerId) {
    _showError("معطيات اللعبة غير صالحة — عد إلى اللوبي.");
    if (btnLeaveLoadingEl) btnLeaveLoadingEl.style.display = "inline-block";
    return;
  }

  state.roomCode = roomCode;
  state.playerId = playerId;
  await clearDisconnectedAt();
  attachPresenceDisconnectHooks();

  // 1. Read current game state once
  const initialState = await readGameState(roomCode);
  if (!initialState) {
    _showError("الغرفة غير موجودة.");
    if (btnLeaveLoadingEl) btnLeaveLoadingEl.style.display = "inline-block";
    return;
  }

  // 2. Determine this player's team from slots
  const [slots, players] = await Promise.all([readSlots(roomCode), readPlayers(roomCode)]);
  _playersCache = players ?? {};
  const slotEntry = Object.entries(slots).find(([, pid]) => pid === playerId);
  mySlotId = slotEntry?.[0] ?? null;
  myTeam   = _slotToTeam(mySlotId);

  // 3. Determine host role
  isHost = initialState.hostId === playerId;
  state.currentHostId = initialState.hostId || null;
  if (isHost) startHostDisconnectCleanup();

  // 4. If host and game not yet initialised, start the engine
  if (isHost && initialState.phase !== "playing") {
    const engine = await import("./game-engine.js");
    _stopEngine   = engine.stopEngine;
    await engine.startGame(roomCode, initialState.difficulty || "mixed");
  } else if (isHost) {
    // Host reconnected to a running game — load engine to get stopEngine ref
    const engine = await import("./game-engine.js");
    _stopEngine   = engine.stopEngine;
  }

  // 5. Subscribe to real-time game state — drives all rendering
  listenGameState(roomCode, (incoming) => {
    const prev = gs;
    const merged =
      incoming.phase != null || prev.phase == null
        ? incoming
        : { ...prev, ...incoming };
    _onStateChange(merged);
  });

  if (btnLeaveLoadingEl) btnLeaveLoadingEl.style.display = "inline-block";
});

// ═════════════════════════════════════════════════════════════════════════════
// STATE HANDLER — called every time Firebase pushes a game state update
// ═════════════════════════════════════════════════════════════════════════════
function _onStateChange(newState) {
  const prevPhase = gs.phase;
  const prevSeq   = gs.currentWord?.seq;
  const prevAxe   = gs.axePosition;

  const lc = newState.lastCorrect;
  const lcSeqChanged = lc?.seq != null && lc.seq !== _prevLastCorrectSeq;

  if (lcSeqChanged && prevPhase === "playing") {
    _freezeQuestionTimer();
    _prevLastCorrectSeq = lc.seq;
  }

  gs = newState;

  // Any player returned to lobby — sync all clients off the results screen
  if (
    !_lobbyReturnCommitted &&
    roomCode &&
    gs.status === "lobby" &&
    gs.phase === "waiting" &&
    prevPhase === "ended"
  ) {
    _lobbyReturnCommitted = true;
    window.location.href = "../../index.html";
    return;
  }

  // Phase transitions
  if (gs.phase === "playing" && prevPhase !== "playing") {
    _showPhase("playing");
    _startMatchTimer();
    if (btnLeaveSessionEl) btnLeaveSessionEl.style.display = "block";
    // Clear any stale history from a previous game
    if (answerHistoryEl) answerHistoryEl.innerHTML = "";
    _prevLastCorrectSeq = null;
    _lastHistoryTopSeq = null;
    _historyRenderKey = "";
    _clearCorrectReveal();
    _startNewQuestion();
  }

  if (gs.phase === "ended" && prevPhase !== "ended") {
    _clearCorrectReveal();
    _stopTimerLoop();
    // If axe hit an end: animate collapse, then show game over
    const endPos = normalizeAxePosition(gs.axePosition);
    if (endPos <= AXE_POS_MIN || endPos >= AXE_POS_MAX) {
      _animateCollapse(endPos <= AXE_POS_MIN ? "teamB" : "teamA");
      setTimeout(() => { void _showGameOver(); }, 1500);
    } else {
      void _showGameOver();
    }
    return;
  }

  if (gs.phase !== "playing") return;

  if (lcSeqChanged && prevPhase === "playing") {
    void _startCorrectReveal(lc);
  }

  // ── Render all playing-phase components ──────────────────────────────────
  _renderScores();
  _renderTurnBadge();
  _renderAxe(prevAxe, prevSeq, gs.currentWord?.seq);

  const newSeq     = gs.currentWord?.seq;
  const seqChanged = prevSeq != null && newSeq != null && prevSeq !== newSeq;

  if (!_revealActive) {
    _renderWordCard(prevSeq, newSeq);
  }

  // Timeout / turn-expired: new question visible, no correct-answer popup — restart from 0.
  // Correct-answer path restarts in the reveal timeout (lcSeqChanged); skip here to avoid double-start.
  if (seqChanged && !_revealActive && !lcSeqChanged) {
    _startNewQuestion();
  }

  _renderInput();

  const histKey = JSON.stringify(gs.correctHistory ?? null) + "|" + (gs.lastCorrect?.seq ?? "");
  if (histKey !== _historyRenderKey) {
    _historyRenderKey = histKey;
    void _renderAnswerHistory();
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// RENDERING
// ═════════════════════════════════════════════════════════════════════════════

function _renderScores() {
  const a = gs.scores?.teamA ?? 0;
  const b = gs.scores?.teamB ?? 0;
  const prevA = parseInt(scoreValAEl.textContent) || 0;
  const prevB = parseInt(scoreValBEl.textContent) || 0;

  scoreValAEl.textContent = a;
  scoreValBEl.textContent = b;

  if (a !== prevA) _bump(scoreValAEl);
  if (b !== prevB) _bump(scoreValBEl);
}

function _renderTurnBadge() {
  const lastScorer = gs.currentTurn;
  const isA  = lastScorer === "teamA";
  const isB  = lastScorer === "teamB";
  const wasA = turnBadgeEl.classList.contains("turn-a");
  const wasB = turnBadgeEl.classList.contains("turn-b");

  if (isA) {
    turnBadgeEl.innerHTML = `${_teamIconImg("teamA")}<span>آخر نقطة: اللهيب</span>`;
  } else if (isB) {
    turnBadgeEl.innerHTML = `${_teamIconImg("teamB")}<span>آخر نقطة: الكثبان</span>`;
  } else {
    turnBadgeEl.textContent = "⚡ من يُجيب أولاً؟";
  }

  turnBadgeEl.classList.toggle("turn-a", isA);
  turnBadgeEl.classList.toggle("turn-b", isB);

  // Animate when last scorer changes
  if ((isA && !wasA) || (isB && !wasB)) {
    turnBadgeEl.classList.remove("turn-change");
    void turnBadgeEl.offsetWidth;
    turnBadgeEl.classList.add("turn-change");
  }

  // Highlight the last scorer's score block as momentum indicator
  scoreBlockAEl.classList.toggle("active-turn", isA);
  scoreBlockBEl.classList.toggle("active-turn", isB);
}

function _renderAxe(prevAxe, prevSeq, newSeq) {
  const pos = normalizeAxePosition(gs.axePosition ?? AXE_POS_CENTER);
  const prevPos = normalizeAxePosition(prevAxe ?? pos);
  _updateAxeSprite(prevPos, pos);
  _positionAxe(pos);

  document.querySelectorAll(".bridge-sq").forEach(sq => {
    const cellAxe = parseInt(sq.dataset.axe, 10);
    sq.classList.toggle("axe-here", pos !== AXE_POS_CENTER && cellAxe === pos);
  });

  if (prevAxe !== undefined && normalizeAxePosition(prevAxe) !== pos && prevSeq !== newSeq) {
    axeEl.classList.remove("moved");
    void axeEl.offsetWidth;
    axeEl.classList.add("moved");
  }
}

function _updateAxeSprite(prevPos, pos) {
  if (!axeEl) return;
  const a = normalizeAxePosition(prevPos);
  const b = normalizeAxePosition(pos);
  if (b > a) {
    axeEl.src = AXE_IMG_RIGHT;
  } else if (b < a) {
    axeEl.src = AXE_IMG_LEFT;
  } else if (!axeEl.getAttribute("src")) {
    axeEl.src = AXE_IMG_RIGHT;
  }
}

function _positionAxe(rawPos) {
  if (!bridgeRoadEl || !axeEl) return;
  const pos = normalizeAxePosition(rawPos);
  if (pos === AXE_POS_CENTER) {
    axeEl.style.display = "none";
    axeEl.style.opacity = "0";
    return;
  }
  axeEl.style.display = "";
  axeEl.style.opacity = "1";
  const roadW = bridgeRoadEl.offsetWidth;
  if (!roadW) return;
  const sqWidth = roadW / 11;
  const cellIdx = axePositionToCellIndex(pos);
  const left    = (cellIdx + 0.5) * sqWidth;
  axeEl.style.left = `${left}px`;
  axeEl.style.top  = "";
}

function _renderWordCard(prevSeq, newSeq) {
  const cw = gs.currentWord;
  if (!cw) return;

  wordTextEl.textContent = cw.word ?? "—";
  hintTextEl.textContent = cw.hint ?? "—";

  // All players (both teams) always see the full question
  wordCardEl.classList.remove("dimmed");

  // Flash green on any new question
  if (prevSeq !== undefined && newSeq !== undefined && prevSeq !== newSeq) {
    wordCardEl.classList.remove("correct-flash", "wrong-flash");
    void wordCardEl.offsetWidth;
    wordCardEl.classList.add("correct-flash");
    _lastSubmitSeq = -1;
  }
}

function _clearCorrectReveal() {
  clearTimeout(_revealTimer);
  _revealTimer = null;
  _revealActive = false;
  if (wordCardEl) wordCardEl.classList.remove("showing-reveal");
}

function _stopQuestionTimer() {
  if (_questionAnimFrameId != null) {
    cancelAnimationFrame(_questionAnimFrameId);
    _questionAnimFrameId = null;
  }
  _questionStartTime = null;
}

/** Single entry point: reset bar + label to 0 and run rAF animation for current question. */
function _startNewQuestion() {
  if (gs.phase !== "playing" || _revealActive) return;

  _stopQuestionTimer();
  _questionDurationMs = gs.timerDuration ?? 8000;
  _questionStartTime = performance.now();

  if (timerFillEl) {
    timerFillEl.classList.remove("warn", "danger");
    timerFillEl.style.transition = "none";
    timerFillEl.style.width = "0%";
    void timerFillEl.offsetWidth;
    timerFillEl.style.transition = "";
  }
  if (timerLabelEl) {
    timerLabelEl.textContent = String(Math.ceil(_questionDurationMs / 1000));
  }

  _animateProgressBar();
}

function _animateProgressBar() {
  if (_questionStartTime == null || _revealActive || gs.phase !== "playing") return;

  const elapsed = performance.now() - _questionStartTime;
  const pct = Math.min((elapsed / _questionDurationMs) * 100, 100);
  const remMs = Math.max(0, _questionDurationMs - elapsed);
  const remSec = Math.ceil(remMs / 1000);

  if (timerFillEl) {
    timerFillEl.style.width = `${pct}%`;
    timerFillEl.classList.toggle("warn",   remSec <= 4 && remSec > 2);
    timerFillEl.classList.toggle("danger", remSec <= 2);
  }
  if (timerLabelEl) {
    timerLabelEl.textContent = String(remSec);
  }

  if (pct < 100) {
    _questionAnimFrameId = requestAnimationFrame(_animateProgressBar);
  } else {
    _questionAnimFrameId = null;
    _questionStartTime = null;
  }
}

function _freezeQuestionTimer() {
  if (_questionAnimFrameId != null) {
    cancelAnimationFrame(_questionAnimFrameId);
    _questionAnimFrameId = null;
  }
  _questionStartTime = null;
}

async function _startCorrectReveal(lc) {
  if (!wordCardEl || !correctRevealEl) return;

  clearTimeout(_revealTimer);
  _revealTimer = null;
  _revealActive = true;

  const players = await readPlayers(roomCode).catch(() => _playersCache);
  if (players) _playersCache = players;

  const playerName = (lc.playerId && _playersCache[lc.playerId]?.name?.trim()) || "لاعب";
  if (correctRevealAnswerEl) correctRevealAnswerEl.textContent = lc.answer ?? "—";
  if (correctRevealPlayerEl) correctRevealPlayerEl.textContent = playerName;

  wordCardEl.classList.add("showing-reveal");
  _renderInput();

  _revealTimer = setTimeout(() => {
    _revealActive = false;
    _revealTimer = null;
    wordCardEl.classList.remove("showing-reveal");
    _renderWordCard(undefined, gs.currentWord?.seq);
    _startNewQuestion();
    _renderInput();
    if (myTeam !== null && answerInputEl) answerInputEl.focus();
  }, CORRECT_REVEAL_MS);
}

function _renderInput() {
  // End-game button: only the host sees it
  if (btnEndGameEl) btnEndGameEl.style.display = isHost ? "block" : "none";

  if (_revealActive) {
    if (answerRowEl) answerRowEl.style.display = "none";
    if (answerInputEl) answerInputEl.disabled = true;
    if (btnSubmitEl) btnSubmitEl.disabled = true;
    if (waitingRowEl) waitingRowEl.style.display = "none";
    if (spectatorRowEl) spectatorRowEl.style.display = "none";
    return;
  }

  if (myTeam === null) {
    // Spectator — cannot answer
    answerRowEl.style.display    = "none";
    waitingRowEl.style.display   = "none";
    spectatorRowEl.style.display = "block";
    return;
  }

  // Both teams always see the answer input — first to answer wins
  spectatorRowEl.style.display = "none";
  waitingRowEl.style.display   = "none";
  answerRowEl.style.display    = "flex";
  answerInputEl.disabled       = false;
  btnSubmitEl.disabled         = false;
  answerInputEl.focus();
}

function _historyEntries() {
  const hist = gs.correctHistory;
  if (hist && typeof hist === "object" && Object.keys(hist).length > 0) {
    return Object.entries(hist).map(([seq, entry]) => ({
      seq: Number(seq),
      word: entry.word,
      answer: entry.answer,
      team: entry.team,
      playerId: entry.playerId,
    }));
  }
  const lc = gs.lastCorrect;
  if (lc?.seq != null) {
    return [{
      seq: lc.seq,
      word: lc.word,
      answer: lc.answer,
      team: lc.team,
      playerId: lc.playerId,
    }];
  }
  return [];
}

async function _renderAnswerHistory() {
  if (!answerHistoryEl) return;

  const players = await readPlayers(roomCode).catch(() => _playersCache);
  if (players) _playersCache = players;

  const entries = _historyEntries().sort((a, b) => b.seq - a.seq);
  const topSeq = entries[0]?.seq ?? null;
  const animateTop = topSeq != null && topSeq !== _lastHistoryTopSeq;
  _lastHistoryTopSeq = topSeq;

  answerHistoryEl.innerHTML = entries.map((entry, i) => {
    const teamName = entry.team === "teamA" ? "اللهيب" : "الكثبان";
    const playerName = (entry.playerId && _playersCache[entry.playerId]?.name?.trim()) || "لاعب";
    const rowClass = [
      "history-entry",
      i === 0 && animateTop ? "history-entry--new" : "",
    ].filter(Boolean).join(" ");

    const teamIcon = entry.team === "teamA" || entry.team === "teamB"
      ? _teamIconImg(entry.team)
      : "";

    return `
      <div class="${rowClass}">
        ${teamIcon}
        <span class="history-entry-player">${escapeHtml(playerName)}</span>
        &nbsp;• ${escapeHtml(teamName)}
        &nbsp;• ${escapeHtml(entry.word ?? "")}
        &nbsp;← ${escapeHtml(entry.answer ?? "")}
      </div>`;
  }).join("");
}

// ═════════════════════════════════════════════════════════════════════════════
// MATCH TIMER — session countdown only; never touches the question progress bar
// ═════════════════════════════════════════════════════════════════════════════
/** Firebase RTDB timestamps are ms since epoch; values below ~1e11 are treated as Unix seconds. */
function _toMillis(ts) {
  if (ts == null || ts === false) return null;
  const n = typeof ts === "number" ? ts : Number(ts);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1e11) return Math.round(n * 1000);
  return Math.round(n);
}

function _syncMatchTimerDisplay() {
  if (!gameClockEl) return;
  const rem = _matchTimeRemainingMs;
  const mm  = Math.floor(rem / 60000);
  const ss  = String(Math.floor((rem % 60000) / 1000)).padStart(2, "0");
  gameClockEl.textContent = `${mm}:${ss}`;
  gameClockEl.classList.toggle("urgent", rem < 30000);
}

function _startMatchTimer() {
  _stopMatchTimer();
  const startMs = _toMillis(gs.gameStartTime);
  const dur     = gs.gameDuration ?? 180000;
  _matchTimeRemainingMs = startMs != null
    ? Math.max(0, startMs + dur - Date.now())
    : dur;
  _syncMatchTimerDisplay();

  _matchTimerInterval = setInterval(() => {
    if (gs.phase !== "playing") return;
    _matchTimeRemainingMs = Math.max(0, _matchTimeRemainingMs - 1000);
    _syncMatchTimerDisplay();
    if (_matchTimeRemainingMs <= 0) {
      _stopMatchTimer();
    }
  }, 1000);
}

function _stopMatchTimer() {
  if (_matchTimerInterval != null) {
    clearInterval(_matchTimerInterval);
    _matchTimerInterval = null;
  }
}

function _stopTimerLoop() {
  _stopMatchTimer();
  _stopQuestionTimer();
}

// ═════════════════════════════════════════════════════════════════════════════
// ANSWER SUBMISSION
// ═════════════════════════════════════════════════════════════════════════════
function _bindStaticHandlers() {
  btnSubmitEl?.addEventListener("click", _submitAnswer);
  answerInputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") _submitAnswer();
  });

  // ── End-game: two-click confirmation ─────────────────────────────────────
  let _endConfirmTimer = null;
  btnEndGameEl?.addEventListener("click", async () => {
    if (!isHost || gs.phase !== "playing") return;

    if (!btnEndGameEl.classList.contains("confirming")) {
      // First click — enter confirmation state
      btnEndGameEl.classList.add("confirming");
      btnEndGameEl.textContent = "تأكيد الإنهاء؟";
      _endConfirmTimer = setTimeout(() => {
        btnEndGameEl.classList.remove("confirming");
        btnEndGameEl.textContent = "إنهاء اللعبة";
      }, 3000);
      return;
    }

    // Second click — confirmed
    clearTimeout(_endConfirmTimer);
    btnEndGameEl.disabled = true;

    const axePos = normalizeAxePosition(gs.axePosition ?? AXE_POS_CENTER);
    const scores = gs.scores ?? { teamA: 0, teamB: 0 };
    const winner = _timeWinner(axePos, scores);

    _stopEngine?.();
    await writeGameOver(roomCode, winner, axePos, "host_ended_early");
    // _onStateChange will handle the UI transition via Firebase listener
  });

  btnStoryEndEl?.addEventListener("click", () => _openStoryEndOverlay());

  btnReturnLobbyEl?.addEventListener("click", () => {
    if (btnReturnLobbyEl?.disabled) return;
    void _goToMainAppLobby();
  });

  _bindLeaveSessionHandlers();
}

function _bindLeaveSessionHandlers() {
  let confirmTimer = null;

  const bind = (btn) => {
    if (!btn) return;
    btn.addEventListener("click", async () => {
      if (!btn.classList.contains("confirming")) {
        btn.classList.add("confirming");
        const prev = btn.textContent;
        btn.dataset.prevLabel = prev;
        btn.textContent = "تأكيد الخروج؟";
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(() => {
          btn.classList.remove("confirming");
          btn.textContent = btn.dataset.prevLabel || "الخروج من الجلسة";
        }, 3000);
        return;
      }
      clearTimeout(confirmTimer);
      btn.disabled = true;
      await _leaveSession();
    });
  };

  bind(btnLeaveSessionEl);
  bind(btnLeaveLoadingEl);
}

async function _leaveSession() {
  if (!roomCode || !playerId) {
    clearLocalPlayerData();
    window.location.href = "../../index.html";
    return;
  }

  const [fresh, slots] = await Promise.all([readGameState(roomCode), readSlots(roomCode)]);
  const slotId   = Object.entries(slots).find(([, pid]) => pid === playerId)?.[0] ?? mySlotId;
  const inPlay   = fresh?.phase === "playing";
  const stillHost = fresh?.hostId === playerId;

  stopHostDisconnectCleanup();
  await cancelWordGamePlayerDisconnects(roomCode, playerId, slotId);

  if (stillHost && inPlay) {
    _stopEngine?.();
    await writeGameOver(roomCode, "draw", normalizeAxePosition(fresh?.axePosition ?? AXE_POS_CENTER), "host_left");
  }

  await removePlayerPresenceFromRoom(roomCode, playerId, slotId, stillHost);
  clearLocalPlayerData();
  window.location.href = "../../index.html";
}

async function _submitAnswer() {
  if (!roomCode || !playerId) return;
  if (gs.phase !== "playing")   return;
  if (!myTeam) return; // spectators cannot answer

  const text = answerInputEl.value.trim();
  if (!text) return;

  const seq = gs.currentWord?.seq;
  if (!seq) return;

  // Disable briefly to prevent double-submit
  answerInputEl.disabled = true;
  btnSubmitEl.disabled   = true;
  _lastSubmitSeq = seq;

  await submitAnswerDB(roomCode, playerId, text, seq);

  answerInputEl.value    = "";
  answerInputEl.disabled = false;
  btnSubmitEl.disabled   = false;

  // Wrong answer feedback: if seq hasn't changed after 900ms, flash red
  const submittedSeq = seq;
  setTimeout(() => {
    if (gs.currentWord?.seq === submittedSeq && _lastSubmitSeq === submittedSeq) {
      wordCardEl.classList.remove("wrong-flash");
      void wordCardEl.offsetWidth;
      wordCardEl.classList.add("wrong-flash");
    }
  }, 900);

  answerInputEl.focus();
}

// ═════════════════════════════════════════════════════════════════════════════
// RESULTS SCREEN
// ═════════════════════════════════════════════════════════════════════════════
async function _showGameOver() {
  const winner = gs.winner;
  const scores = gs.scores ?? { teamA: 0, teamB: 0 };
  const ptsA = scores.teamA ?? 0;
  const ptsB = scores.teamB ?? 0;

  if (winner === "teamA") {
    resultsWinnerIconWrapEl.hidden = false;
    resultsWinnerIconEl.src = TEAM_META.teamA.icon;
    resultsWinnerHeadingEl.textContent = TEAM_META.teamA.winHeading;
    resultsWinnerSubEl.textContent = TEAM_META.teamA.winSub;
  } else if (winner === "teamB") {
    resultsWinnerIconWrapEl.hidden = false;
    resultsWinnerIconEl.src = TEAM_META.teamB.icon;
    resultsWinnerHeadingEl.textContent = TEAM_META.teamB.winHeading;
    resultsWinnerSubEl.textContent = TEAM_META.teamB.winSub;
  } else {
    resultsWinnerIconWrapEl.hidden = true;
    resultsWinnerHeadingEl.textContent = "تعادل!";
    resultsWinnerSubEl.textContent = "كلا الفريقين متكافئان";
  }

  const winTeam = winner === "draw"
    ? (ptsA >= ptsB ? "teamA" : "teamB")
    : winner;
  const loseTeam = winTeam === "teamA" ? "teamB" : "teamA";
  const winMeta = TEAM_META[winTeam];
  const loseMeta = TEAM_META[loseTeam];

  resultsScoreWinnerIconEl.src = winMeta.icon;
  resultsScoreWinnerNameEl.textContent = winMeta.name;
  resultsScoreWinnerPtsEl.textContent = String(scores[winTeam] ?? 0);
  resultsScoreLoserIconEl.src = loseMeta.icon;
  resultsScoreLoserNameEl.textContent = loseMeta.name;
  resultsScoreLoserPtsEl.textContent = String(scores[loseTeam] ?? 0);

  const [players, slots] = await Promise.all([
    readPlayers(roomCode),
    readSlots(roomCode),
  ]);
  _renderResultsLeaderboard(players, slots, gs.playerStats ?? {});

  const showEarlyFooter = _shouldShowEarlyEndFooter();
  resultsFooterNoteEl.hidden = !showEarlyFooter;
  if (showEarlyFooter) {
    resultsFooterTextEl.textContent = "أنهى المضيف اللعبة مبكرًا";
  }

  if (btnReturnLobbyEl) {
    btnReturnLobbyEl.disabled = !!_lobbyReturnCommitted;
    btnReturnLobbyEl.classList.remove("results-btn--dimmed");
  }

  _showPhase("over");
}

function _shouldShowEarlyEndFooter() {
  if (gs.endReason === "host_left") return false;
  const endPos = normalizeAxePosition(gs.axePosition);
  if (endPos <= AXE_POS_MIN || endPos >= AXE_POS_MAX) return false;
  const elapsed = gs.gameStartTime ? Date.now() - gs.gameStartTime : 0;
  if (elapsed >= (gs.gameDuration ?? 180000)) return false;
  if (gs.endReason === "host_ended_early") return true;
  return !gs.endReason;
}

function _renderResultsLeaderboard(players, slots, playerStats) {
  if (!resultsLeaderboardEl) return;

  const slotByPlayer = {};
  for (const [slotId, pid] of Object.entries(slots)) {
    if (pid) slotByPlayer[pid] = slotId;
  }

  const rows = Object.entries(players)
    .map(([id, p]) => {
      const slotId = p.slot || slotByPlayer[id] || "";
      const team = _slotToTeam(slotId);
      return {
        id,
        name: (p.name || "لاعب").trim(),
        team,
        teamLabel: team === "teamA" ? TEAM_META.teamA.name : team === "teamB" ? TEAM_META.teamB.name : "—",
        correct: playerStats[id]?.correct ?? 0,
      };
    })
    .sort((a, b) => b.correct - a.correct || a.name.localeCompare(b.name, "ar"));

  resultsLeaderboardEl.innerHTML = rows.map((row, i) => {
    const rank = i + 1;
    const rowClass = rank === 1 ? "results-lb-row results-lb-row--first" : "results-lb-row";
    return `
      <div class="${rowClass}">
        <div class="results-lb-info">
          <span class="results-lb-rank" aria-label="المرتبة ${rank}">◆ ${rank}</span>
          <div class="results-lb-text">
            <span class="results-lb-name">${escapeHtml(row.name)}</span>
            <span class="results-lb-team">${escapeHtml(row.teamLabel)}</span>
          </div>
        </div>
        <span class="results-lb-count">${row.correct} إجابة</span>
      </div>`;
  }).join("");
}

function _openStoryEndOverlay() {
  if (!storyEndOverlayEl) return;
  storyEndOverlayEl.hidden = false;
  storyEndOverlayEl.setAttribute("aria-hidden", "false");
}

function _closeStoryEndOverlay() {
  if (!storyEndOverlayEl) return;
  storyEndOverlayEl.hidden = true;
  storyEndOverlayEl.setAttribute("aria-hidden", "true");
}

function _bindStoryEndOverlay() {
  if (!storyEndOverlayEl) return;

  storyEndCloseEl?.addEventListener("click", (e) => {
    e.stopPropagation();
    _closeStoryEndOverlay();
  });

  storyEndImgEl?.addEventListener("click", (e) => e.stopPropagation());

  storyEndOverlayEl.addEventListener("click", () => _closeStoryEndOverlay());
}

async function _goToMainAppLobby() {
  if (_lobbyReturnCommitted || !roomCode) return;
  _lobbyReturnCommitted = true;
  _closeStoryEndOverlay();
  if (btnReturnLobbyEl) {
    btnReturnLobbyEl.disabled = true;
  }
  await writeReturnToLobby(roomCode).catch((err) => console.warn("writeReturnToLobby", err));
  window.location.href = "../../index.html";
}

// ═════════════════════════════════════════════════════════════════════════════
// BRIDGE COLLAPSE ANIMATION
// ═════════════════════════════════════════════════════════════════════════════
function _animateCollapse(losingTeam) {
  // losingTeam = "teamA" → axe at +5 (اللهيب end) → right side falls
  const dir = losingTeam === "teamA" ? "collapse-right" : "collapse-left";
  bridgeRoadEl.classList.add(dir);
  // Axe drop
  axeEl.style.transition = "top 1.2s ease-in, left 1.2s ease-in";
  const dropFrom = bridgeRoadEl.offsetHeight / 2;
  axeEl.style.top = `${dropFrom + 120}px`;
}

// ═════════════════════════════════════════════════════════════════════════════
// PHASE MANAGER
// ═════════════════════════════════════════════════════════════════════════════
function _showPhase(name) {
  phaseLoadingEl.classList.toggle("active", name === "loading");
  phasePlayingEl.classList.toggle("active", name === "playing");
  phaseOverEl.classList.toggle("active",   name === "over");

  if (name === "playing") {
    // Ensure axe is positioned correctly after layout settles
    requestAnimationFrame(() => _positionAxe(gs.axePosition ?? AXE_POS_CENTER));
  }
}

function _showError(msg) {
  phaseLoadingEl.querySelector(".loading-text").textContent = msg;
  _showPhase("loading");
}

// ═════════════════════════════════════════════════════════════════════════════
// HELPERS
// ═════════════════════════════════════════════════════════════════════════════
function _slotToTeam(slotId) {
  if (!slotId) return null;
  return slotId.startsWith("teamA") ? "teamA" : "teamB";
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

function _bump(el) {
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
}

function _bindDom() {
  axeEl           = document.getElementById("axe");
  axeEl?.addEventListener("load", () => {
    if (gs.phase === "playing") _positionAxe(gs.axePosition ?? AXE_POS_CENTER);
  });
  bridgeRoadEl    = document.getElementById("bridge-road");
  timerFillEl     = document.getElementById("timer-fill");
  timerLabelEl    = document.getElementById("timer-label");
  wordTextEl      = document.getElementById("word-text");
  hintTextEl      = document.getElementById("hint-text");
  wordCardEl            = document.getElementById("word-card");
  wordCardBodyEl        = document.getElementById("word-card-body");
  correctRevealEl       = document.getElementById("correct-reveal");
  correctRevealAnswerEl = document.getElementById("correct-reveal-answer");
  correctRevealPlayerEl = document.getElementById("correct-reveal-player");
  answerHistoryEl       = document.getElementById("answer-history");
  answerInputEl   = document.getElementById("answer-input");
  btnSubmitEl     = document.getElementById("btn-submit");
  answerRowEl     = document.getElementById("answer-row");
  waitingRowEl    = document.getElementById("waiting-row");
  spectatorRowEl  = document.getElementById("spectator-row");
  scoreValAEl     = document.getElementById("score-val-a");
  scoreValBEl     = document.getElementById("score-val-b");
  scoreBlockAEl   = document.getElementById("score-block-a");
  scoreBlockBEl   = document.getElementById("score-block-b");
  turnBadgeEl     = document.getElementById("turn-badge");
  gameClockEl     = document.getElementById("game-clock");
  phaseLoadingEl  = document.getElementById("phase-loading");
  phasePlayingEl  = document.getElementById("phase-playing");
  phaseOverEl              = document.getElementById("phase-over");
  resultsWinnerIconWrapEl  = document.getElementById("results-winner-icon-wrap");
  resultsWinnerIconEl      = document.getElementById("results-winner-icon");
  resultsWinnerHeadingEl   = document.getElementById("results-winner-heading");
  resultsWinnerSubEl       = document.getElementById("results-winner-sub");
  resultsScoreWinnerIconEl = document.getElementById("results-score-winner-icon");
  resultsScoreWinnerNameEl = document.getElementById("results-score-winner-name");
  resultsScoreWinnerPtsEl  = document.getElementById("results-score-winner-pts");
  resultsScoreLoserIconEl  = document.getElementById("results-score-loser-icon");
  resultsScoreLoserNameEl  = document.getElementById("results-score-loser-name");
  resultsScoreLoserPtsEl   = document.getElementById("results-score-loser-pts");
  resultsLeaderboardEl     = document.getElementById("results-leaderboard");
  resultsFooterNoteEl      = document.getElementById("results-footer-note");
  resultsFooterTextEl      = document.getElementById("results-footer-text");
  btnStoryEndEl            = document.getElementById("btn-story-end");
  btnReturnLobbyEl         = document.getElementById("btn-return-lobby");
  storyEndOverlayEl      = document.getElementById("story-end-overlay");
  storyEndCloseEl        = document.getElementById("story-end-close");
  storyEndImgEl          = document.getElementById("story-end-img");
  _bindStoryEndOverlay();
  btnEndGameEl             = document.getElementById("btn-end-game");
  btnLeaveSessionEl  = document.getElementById("btn-leave-session");
  btnLeaveLoadingEl  = document.getElementById("btn-leave-loading");
}

// Re-position axe on window resize (bridge width may change)
window.addEventListener("resize", () => {
  if (gs.phase === "playing") _positionAxe(gs.axePosition ?? AXE_POS_CENTER);
});
