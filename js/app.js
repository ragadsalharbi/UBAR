// ── Entry point ───────────────────────────────────────────────────────────────
// 1. Injects all screen templates into #app
// 2. Registers each screen with the router
// 3. Calls init() on every screen (attaches event listeners)
// 4. Runs session-restore logic (reconnect or start fresh)
import { state, KEYS } from "./state.js";
import { register, showScreen } from "./router.js";
import {
  clearLocalPlayerData, generateRoomCode, shakeInput,
} from "./utils.js";
import {
  R, initRoomStructure, enterLobbyDB, attachPersistentResetWatcher,
  attachEmptyPlayersAutoReset, tryClaimHost, getRoomStatus, isRoomFull, getGameStatus,
  getHostId, getPlayers, getPlayer, reconnectPlayer, performReset,
  clearDisconnectedAt, attachPresenceDisconnectHooks, attachFirebaseReconnectWatcher,
  navigateToWordGame,
} from "./firebase-db.js";

// ── Screen modules ────────────────────────────────────────────────────────────
import { comicScreen, startWithComicIfNeeded } from "./screens/comic-screen.js";
import { chooseScreen }   from "./screens/choose.js";
import { countScreen }    from "./screens/count.js";
import { joinCodeScreen } from "./screens/join-code.js";
import { shareCodeScreen } from "./screens/share-code.js";
import { storyScreen }    from "./screens/story.js";
import { nameScreen, setNameSubmitHandler } from "./screens/name.js";
import { lobbyScreen }    from "./screens/lobby-screen.js";

// ── Screen list (order = DOM insertion order) ─────────────────────────────────
const SCREENS = [
  ["screen-comic",      comicScreen],
  ["screen-choose",     chooseScreen],
  ["screen-count",      countScreen],
  ["screen-join-code",  joinCodeScreen],
  ["screen-share-code", shareCodeScreen],
  ["screen-story",      storyScreen],
  ["screen-name",       nameScreen],
  ["screen-lobby",      lobbyScreen],
];

// ── Bootstrap ─────────────────────────────────────────────────────────────────
(function bootstrap() {
  const app = document.getElementById("app");

  // 1. Inject all screen templates into the DOM
  SCREENS.forEach(([, mod]) => {
    app.insertAdjacentHTML("beforeend", mod.template);
  });

  // 2. Register screens with the router
  SCREENS.forEach(([id, mod]) => register(id, mod));

  // 3. Wire static event listeners on each screen
  SCREENS.forEach(([, mod]) => mod.init());

  // 4. Wire cross-screen handlers that screens can't own themselves
  wireCreateGame();
  wireJoinGame();
  setNameSubmitHandler(enterLobby);

  // 5. Watch Firebase reconnect / tab visibility (clear غائب without full reload)
  attachFirebaseReconnectWatcher();

  // 6. Comic intro (once per session), then restore or start session
  startWithComicIfNeeded(restoreSession);
})();

// ══════════════════════════════════════════════════════════════════════════════
// CROSS-SCREEN WIRING
// These handlers are here because they orchestrate multiple screens/modules.
// ══════════════════════════════════════════════════════════════════════════════

function wireCreateGame() {
  document.getElementById("count-next").addEventListener("click", handleCreateGame);
}

function wireJoinGame() {
  document.getElementById("btn-join").addEventListener("click", handleJoinGame);
  document.getElementById("input-code").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleJoinGame();
  });
}

// ── Create game ───────────────────────────────────────────────────────────────
async function handleCreateGame() {
  const btn = document.getElementById("count-next");
  btn.disabled = true;

  try {
    // Find an unused room code (up to 10 attempts)
    let code = null;
    for (let i = 0; i < 10; i++) {
      const candidate = generateRoomCode();
      const snap = await getRoomStatus(candidate);
      if (!snap.exists()) { code = candidate; break; }
    }

    if (!code) {
      const errEl = document.getElementById("count-error");
      if (errEl) errEl.textContent = "لم نتمكن من إنشاء رمز غرفة فريد. يرجى المحاولة مرة أخرى.";
      return;
    }

    state.playerId = crypto.randomUUID();
    state.roomCode = code;
    localStorage.setItem(KEYS.ID,     state.playerId);
    localStorage.setItem(KEYS.ROOM,   state.roomCode);
    localStorage.setItem(KEYS.ISHOST, "true");

    attachPersistentResetWatcher();
    attachEmptyPlayersAutoReset();

    const selectedCount = countScreen.getSelectedCount();
    await initRoomStructure(selectedCount);

    showScreen("screen-share-code"); // mount() will populate the code display
  } catch (err) {
    console.error("handleCreateGame error:", err);
    const errEl = document.getElementById("count-error");
    if (errEl) errEl.textContent = "حدث خطأ أثناء إنشاء الغرفة. يرجى المحاولة مرة أخرى.";
  } finally {
    btn.disabled = false;
  }
}

// ── Join game ─────────────────────────────────────────────────────────────────
async function handleJoinGame() {
  const input = document.getElementById("input-code");
  const code  = input.value.trim().toUpperCase();
  if (!code) {
    shakeInput(input);
    return;
  }

  const btn = document.getElementById("btn-join");
  btn.disabled = true;

  const snap = await getRoomStatus(code);
  if (!snap.exists()) {
    showJoinError("الغرفة غير موجودة. تحقق من الرمز وحاول مرة أخرى.");
    btn.disabled = false; input.focus(); return;
  }
  if (snap.val() !== "lobby") {
    showJoinError("هذه اللعبة بدأت بالفعل. اطلب من المضيف إعادة التشغيل.");
    btn.disabled = false; input.focus(); return;
  }
  if (await isRoomFull(code)) {
    showJoinError("الغرفة ممتلئة. لا توجد مقاعد شاغرة.");
    btn.disabled = false; input.focus(); return;
  }

  state.playerId = crypto.randomUUID();
  state.roomCode = code;
  localStorage.setItem(KEYS.ID,   state.playerId);
  localStorage.setItem(KEYS.ROOM, state.roomCode);

  attachPersistentResetWatcher();
  attachEmptyPlayersAutoReset();

  btn.disabled = false;
  document.getElementById("join-code-error").textContent = "";
  showScreen("screen-story");
}

function showJoinError(msg) {
  const el = document.getElementById("join-code-error");
  if (el) el.textContent = msg;
  shakeInput(document.getElementById("input-code"));
}

// ── Enter lobby ───────────────────────────────────────────────────────────────
async function enterLobby(savedSlot = null) {
  await enterLobbyDB(savedSlot);
  showScreen("screen-lobby"); // mount() attaches all real-time listeners
}

// ══════════════════════════════════════════════════════════════════════════════
// SESSION RESTORE
// Runs on every page load to decide where to drop the player.
// ══════════════════════════════════════════════════════════════════════════════
async function restoreSession() {
  state.playerId   = localStorage.getItem(KEYS.ID);
  state.playerName = localStorage.getItem(KEYS.NAME);
  state.roomCode   = localStorage.getItem(KEYS.ROOM);
  const savedSlot  = localStorage.getItem(KEYS.SLOT);

  // No room context — start fresh
  if (!state.roomCode) { showScreen("screen-choose"); return; }

  // Has room — attach persistent watchers before any async work
  attachPersistentResetWatcher();
  attachEmptyPlayersAutoReset();

  const [statusSnap, hostSnap, playersSnap] = await Promise.all([
    getGameStatus(),
    getHostId(),
    getPlayers(),
  ]);
  const status = statusSnap.val();
  state.currentHostId = hostSnap.val();

  // No game data — enter lobby fresh
  if (!status) { await enterLobby(savedSlot); return; }

  // Game was playing with no players — stale room, reset and reload
  if (status === "playing" && !playersSnap.val()) {
    await performReset();
    return;
  }

  if (status !== "lobby" && status !== "ended") {
    // Word game in progress (status "playing")
    if (state.playerId && state.playerName) {
      const playerSnap = await getPlayer(state.playerId);
      if (playerSnap.exists()) {
        state.mySlot = playerSnap.val().slot || null;
        await clearDisconnectedAt();
        attachPresenceDisconnectHooks();
      } else {
        await reconnectPlayer(savedSlot);
        state.mySlot = savedSlot;
      }
      navigateToWordGame();
      return;
    }
    // Player has no identity in this room — clear stale data and send them back
    clearLocalPlayerData();
    state.roomCode = null;
    showScreen("screen-choose");
    const errEl = document.getElementById("choose-error");
    if (errEl) errEl.textContent = "اللعبة بدأت بالفعل أو انتهت. اطلب من المضيف إعادة تشغيل الجلسة.";
    return;
  }

  // Status is "lobby" or "ended" (round finished; room still open until players leave)
  if (state.playerId && state.playerName) {
    const playerSnap = await getPlayer(state.playerId);
    if (playerSnap.exists()) {
      state.mySlot = playerSnap.val().slot || null;
      await clearDisconnectedAt();
      attachPresenceDisconnectHooks();
      await tryClaimHost();
      showScreen("screen-lobby");
    } else {
      await enterLobby(savedSlot);
    }
  } else if (state.roomCode && !state.playerName) {
    // Room exists but name was lost — re-enter story + name
    showScreen("screen-story");
  } else {
    showScreen("screen-choose");
  }
}
