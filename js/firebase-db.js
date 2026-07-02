import { db } from "./firebase-config.js";
import {
  ref, set, get, update, onValue,
  runTransaction, serverTimestamp, onDisconnect,
} from "https://www.gstatic.com/firebasejs/12.10.0/firebase-database.js";
import { state, KEYS } from "./state.js";
import { buildSlotIds, safeReload, clearLocalPlayerData } from "./utils.js";

/** Grace period before a disconnected player is removed from the room. */
export const DISCONNECT_GRACE_MS = 15 * 60 * 1000;

/** Empty slot marker — Firebase deletes keys set to `null`, so use "". */
export const EMPTY_SLOT = "";

let _pruneInFlight = false;
let _hostGraceIntervalId = null;
let _reconnectWatcherAttached = false;
let _markActiveInFlight = false;
const _presenceUiCallbacks = new Set();

export function isSlotOccupied(val) {
  return typeof val === "string" && val.length > 0;
}

export function isSlotOpen(val) {
  return val == null || val === EMPTY_SLOT;
}

/** Merge Firebase slots with the full configured grid (game/maxPlayers). */
export function normalizeSlotsFromFirebase(raw, maxPlayers) {
  const ids = buildSlotIds(maxPlayers);
  const out = {};
  for (const id of ids) {
    const v = raw?.[id];
    out[id] = isSlotOccupied(v) ? v : null;
  }
  return out;
}

function inferMaxPlayersFromSlotKeys(slots) {
  let maxA = 0;
  let maxB = 0;
  for (const id of Object.keys(slots || {})) {
    const ma = id.match(/^teamA_(\d+)$/);
    const mb = id.match(/^teamB_(\d+)$/);
    if (ma) maxA = Math.max(maxA, parseInt(ma[1], 10));
    if (mb) maxB = Math.max(maxB, parseInt(mb[1], 10));
  }
  const perTeam = Math.max(maxA, maxB);
  return perTeam >= 1 ? perTeam * 2 : 0;
}

/** Ensure every slot id for maxPlayers exists in Firebase (empty slots use ""). */
export async function ensureAllSlotKeys(maxPlayers) {
  if (!state.roomCode || maxPlayers < 2 || maxPlayers % 2 !== 0) return;
  const ids = buildSlotIds(maxPlayers);
  const snap = await get(R.slots());
  const slots = snap.exists() ? (snap.val() || {}) : {};
  const patch = {};
  for (const id of ids) {
    if (!(id in slots)) patch[id] = EMPTY_SLOT;
  }
  if (Object.keys(patch).length) await update(R.slots(), patch);
}

export async function refreshCachedSlots(maxPlayers = state.maxPlayers) {
  const n = maxPlayers >= 2 ? maxPlayers : 6;
  const snap = await get(R.slots());
  state.cachedSlots = normalizeSlotsFromFirebase(snap.val() || {}, n);
}

function disconnectTimestampMs(disconnectedAt) {
  if (disconnectedAt == null) return null;
  if (typeof disconnectedAt === "number") return disconnectedAt;
  if (typeof disconnectedAt === "object") {
    if (typeof disconnectedAt.seconds === "number") {
      return disconnectedAt.seconds * 1000;
    }
    // Server timestamp still resolving — treat as just now (do not expire yet).
    return Date.now();
  }
  return null;
}

function isPlayerRecordDisconnected(p) {
  if (!p) return false;
  if (p.isDisconnected === true) return true;
  if (p.isDisconnected === false) return false;
  return disconnectTimestampMs(p.disconnectedAt) != null;
}

export function isPlayerDisconnected(playerId) {
  if (!playerId) return false;
  return isPlayerRecordDisconnected(state.cachedPlayers[playerId]);
}

/** On unexpected disconnect: mark absent only — never delete the player record. */
export function attachPresenceDisconnectHooks() {
  if (!state.playerId || !state.roomCode) return;
  const playerRef = R.players(state.playerId);
  onDisconnect(playerRef).update({
    disconnectedAt: serverTimestamp(),
    isDisconnected: true,
  });
}

/** Register a callback to refresh lobby UI when presence changes (e.g. reconnect). */
export function onPresenceUiChange(fn) {
  _presenceUiCallbacks.add(fn);
  return () => _presenceUiCallbacks.delete(fn);
}

function notifyPresenceUi() {
  _presenceUiCallbacks.forEach((fn) => {
    try { fn(); } catch (e) { console.error(e); }
  });
}

function patchLocalPlayerActive() {
  if (!state.playerId || !state.cachedPlayers[state.playerId]) return;
  state.cachedPlayers[state.playerId] = {
    ...state.cachedPlayers[state.playerId],
    disconnectedAt: null,
    isDisconnected: false,
  };
}

/** Player returned — clear disconnect flags and re-register onDisconnect. */
export async function clearDisconnectedAt() {
  if (!state.playerId || !state.roomCode) return;
  const playerRef = R.players(state.playerId);
  await onDisconnect(playerRef).cancel();
  await update(playerRef, {
    disconnectedAt: null,
    isDisconnected: false,
  });
  patchLocalPlayerActive();
  attachPresenceDisconnectHooks();
  notifyPresenceUi();
}

/** Call when Firebase reconnects or the tab becomes visible again. */
export async function markPlayerActiveAgain() {
  if (!state.playerId || !state.roomCode || _markActiveInFlight) return;
  const self = state.cachedPlayers[state.playerId];
  if (self && !isPlayerRecordDisconnected(self)) return;
  _markActiveInFlight = true;
  try {
    await clearDisconnectedAt();
  } finally {
    _markActiveInFlight = false;
  }
}

/** Detect network/tab return so players turn active without a full page reload. */
export function attachFirebaseReconnectWatcher() {
  if (_reconnectWatcherAttached) return;
  _reconnectWatcherAttached = true;

  const connectedRef = ref(db, ".info/connected");
  let wasConnected = false;

  onValue(connectedRef, (snap) => {
    const connected = snap.val() === true;
    if (connected && !wasConnected) {
      markPlayerActiveAgain();
    }
    wasConnected = connected;
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      markPlayerActiveAgain();
    }
  });
}

/** Host-only: prune disconnected players after 15 minutes (runs every 60s). */
export function startHostDisconnectCleanup() {
  stopHostDisconnectCleanup();
  if (!state.roomCode || state.playerId !== state.currentHostId) return;

  const tick = () => {
    if (state.playerId !== state.currentHostId) return;
    pruneExpiredDisconnects();
  };

  tick();
  _hostGraceIntervalId = setInterval(tick, 60_000);
}

export function stopHostDisconnectCleanup() {
  if (_hostGraceIntervalId != null) {
    clearInterval(_hostGraceIntervalId);
    _hostGraceIntervalId = null;
  }
}

async function removePlayerFromRoom(playerId, slotId) {
  if (!state.roomCode) return;
  const patch = { [`players/${playerId}`]: null };
  if (slotId) patch[`slots/${slotId}`] = EMPTY_SLOT;
  if (state.currentHostId === playerId) {
    patch["game/hostId"] = null;
  }
  await update(ref(db, `rooms/${state.roomCode}`), patch);

  if (playerId === state.playerId) {
    state.mySlot = null;
    localStorage.removeItem(KEYS.SLOT);
  }
}

export async function pruneExpiredDisconnects() {
  if (!state.roomCode || _pruneInFlight) return;
  if (state.playerId !== state.currentHostId) return;

  const playersSnap = await get(R.players());
  const players = playersSnap.val() || {};
  const now = Date.now();
  const expired = [];

  for (const [id, p] of Object.entries(players)) {
    if (!isPlayerRecordDisconnected(p)) continue;
    const ts = disconnectTimestampMs(p.disconnectedAt);
    if (ts != null && now - ts >= DISCONNECT_GRACE_MS) {
      expired.push({ id, slot: p.slot || null });
    }
  }

  if (!expired.length) return;

  _pruneInFlight = true;
  try {
    for (const { id, slot } of expired) {
      await removePlayerFromRoom(id, slot);
      if (id === state.playerId) {
        clearLocalPlayerData();
        safeReload();
        return;
      }
    }
    if (expired.some(e => e.id === state.currentHostId)) {
      await tryClaimHost();
    }
  } finally {
    _pruneInFlight = false;
  }
}

// ── Room-scoped ref helpers ───────────────────────────────────────────────────
// Always reads state.roomCode so refs stay valid after roomCode is assigned.
export const R = {
  game:    (path = "") => ref(db, `rooms/${state.roomCode}/game${path ? "/" + path : ""}`),
  players: (path = "") => ref(db, `rooms/${state.roomCode}/players${path ? "/" + path : ""}`),
  slots:   (path = "") => ref(db, `rooms/${state.roomCode}/slots${path ? "/" + path : ""}`),
};

// ── Room structure init (host only) ──────────────────────────────────────────
export async function initRoomStructure(count = 6) {
  const [gameSnap, slotsSnap] = await Promise.all([
    get(R.game("status")),
    get(R.slots()),
  ]);
  if (!gameSnap.exists()) {
    await update(R.game(), {
      status:          "lobby",
      phase:           "waiting",
      axePosition:     0,           // bridge centre (−5…+5 scale)
      maxPlayers:      count,
      difficulty:      "mixed",     // host can change in lobby before starting
      timerDuration:   8000,        // ms per question (host may change for mid/hard)
    });
  } else {
    const g = gameSnap.val() || {};
    const inLobby = g.status === "lobby" || g.status === "ended"
      || g.phase === "waiting" || g.phase == null;
    const staleCentre = g.axePosition === 5 || g.axePosition === 6;
    if (inLobby && staleCentre) {
      await update(R.game(), { axePosition: 0 });
    }
  }
  if (!slotsSnap.exists()) {
    const slots = {};
    buildSlotIds(count).forEach(id => { slots[id] = EMPTY_SLOT; });
    await set(R.slots(), slots);
  }
}

/** Read configured player cap from game/maxPlayers and repair missing slot keys. */
export async function syncRoomPlayerCapFromFirebase() {
  const [gameSnap, slotsSnap] = await Promise.all([get(R.game()), get(R.slots())]);
  const slots = slotsSnap.exists() ? (slotsSnap.val() || {}) : {};
  const g = gameSnap.exists() ? (gameSnap.val() || {}) : {};
  const mp = g.maxPlayers;
  const mpOk = typeof mp === "number" && mp >= 2 && mp % 2 === 0;

  let n = mpOk ? mp : inferMaxPlayersFromSlotKeys(slots);
  if (n < 2) n = 6;

  if (!mpOk) {
    await update(R.game(), { maxPlayers: n });
  }

  await ensureAllSlotKeys(n);
  return n;
}

/** One-shot read of lobby game fields (difficulty, timer) for UI before listeners fire. */
export async function readLobbyGameForSettings() {
  const snap = await get(R.game());
  if (!snap.exists()) return {};
  return snap.val() || {};
}

// ── Full room reset ───────────────────────────────────────────────────────────
export async function performReset() {
  await update(R.game(), { lastReset: serverTimestamp() });
  await set(ref(db, `rooms/${state.roomCode}`), null);
}

// ── Host election ─────────────────────────────────────────────────────────────
export async function tryClaimHost() {
  const hostRef = R.game("hostId");
  const playersSnap = await get(R.players());
  const players = playersSnap.val();
  if (!players) return;

  const electedId = Object.entries(players)
    .sort(([, a], [, b]) => (a.priority ?? 1) - (b.priority ?? 1))[0][0];

  if (electedId !== state.playerId) return;

  await runTransaction(hostRef, (current) => {
    if (current) return undefined; // abort — someone else is already host
    return state.playerId;
  });

  // hostId is not cleared on disconnect — grace period + host-only prune handles removal.
}

// ── Slot claiming / unreserving ───────────────────────────────────────────────
export async function releaseSlot(slotId = state.mySlot) {
  if (!slotId || !state.roomCode) return;
  if (state.cachedSlots[slotId] !== state.playerId) return;

  await set(R.slots(slotId), EMPTY_SLOT);
  state.mySlot = null;
  localStorage.removeItem(KEYS.SLOT);
  await update(R.players(state.playerId), { slot: "" });
}

async function occupySlot(slotId) {
  const newSlotRef = R.slots(slotId);
  const result = await runTransaction(newSlotRef, (current) => {
    if (isSlotOpen(current) || current === state.playerId) return state.playerId;
    return undefined;
  });

  if (!result.committed) return;

  if (state.mySlot && state.mySlot !== slotId) {
    await set(R.slots(state.mySlot), EMPTY_SLOT);
  }

  state.mySlot = slotId;
  localStorage.setItem(KEYS.SLOT, slotId);
  await update(R.players(state.playerId), { slot: slotId });
}

/** Restore a slot after reconnect without toggling it off. */
export async function restoreSavedSlot(slotId) {
  if (!slotId) return;
  const snap = await get(R.slots(slotId));
  const occupant = snap.val();
  if (occupant === state.playerId) {
    state.mySlot = slotId;
    localStorage.setItem(KEYS.SLOT, slotId);
    await update(R.players(state.playerId), { slot: slotId });
    return;
  }
  if (isSlotOpen(occupant)) await occupySlot(slotId);
}

export async function claimSlot(slotId) {
  if (state.cachedSlots[slotId] === state.playerId) {
    return releaseSlot(slotId);
  }

  await occupySlot(slotId);
}

// ── Enter lobby (write player record + claim host) ───────────────────────────
export async function enterLobbyDB(savedSlot = null) {
  await set(R.players(state.playerId), {
    name:           state.playerName,
    slot:           "",
    isHost:         false,
    joinedAt:       serverTimestamp(),
    priority:       Math.random(),
    disconnectedAt: null,
    isDisconnected: false,
  });
  attachPresenceDisconnectHooks();
  await tryClaimHost();
  if (savedSlot) await restoreSavedSlot(savedSlot);
}

// ── Leave lobby (clean up all presence) ──────────────────────────────────────
export async function leaveRoom() {
  stopHostDisconnectCleanup();
  await onDisconnect(R.players(state.playerId)).cancel();
  if (state.mySlot) {
    await set(R.slots(state.mySlot), EMPTY_SLOT);
    state.mySlot = null;
  }
  if (state.currentHostId === state.playerId) {
    await onDisconnect(R.game("hostId")).cancel();
    await set(R.game("hostId"), null);
  }
  await onDisconnect(ref(db, `rooms/${state.roomCode}`)).cancel();
  await set(R.players(state.playerId), null);
}

// ── Start game (host only) ────────────────────────────────────────────────────
export async function startGame() {
  if (!state.roomCode || !state.playerId) return false;

  const [hostSnap, statusSnap] = await Promise.all([
    get(R.game("hostId")),
    get(R.game("status")),
  ]);

  if (hostSnap.val() !== state.playerId) return false;

  const status = statusSnap.val();
  if (status !== "lobby" && status !== "ended") return false;

  await update(R.game(), { status: "playing" });
  return true;
}

// ── Persistent watchers (attach once after room is joined) ───────────────────
export function attachPersistentResetWatcher() {
  let seen = false;
  onValue(R.game("lastReset"), (snap) => {
    if (!seen) { seen = true; return; }
    if (snap.val()) safeReload();
  });
}

export function attachEmptyPlayersAutoReset() {
  let seen = false;
  const roomRef = ref(db, `rooms/${state.roomCode}`);
  onValue(R.players(), async (snap) => {
    if (!seen) { seen = true; return; }
    const players = snap.val();
    // Only delete when every player has left intentionally (empty players node).
    // Disconnected players remain in players/ during the grace period.
    if (!players) {
      await set(roomRef, null);
    }
  });
}

// ── Real-time listeners (called once lobby screen is active) ─────────────────
// Each returns an unsubscribe fn pushed into state.unsubscribers.

export function listenToSlots(onUpdate) {
  state.unsubscribers.push(
    onValue(R.slots(), (snap) => {
      const raw = snap.val() || {};
      const n = state.maxPlayers >= 2 ? state.maxPlayers : 6;
      state.cachedSlots = normalizeSlotsFromFirebase(raw, n);
      onUpdate();
    })
  );
}

export function listenToPlayers(onUpdate) {
  state.unsubscribers.push(
    onValue(R.players(), async (snap) => {
      state.cachedPlayers = snap.val() || {};

      if (state.cachedPlayers[state.playerId]) {
        state.mySlot = state.cachedPlayers[state.playerId].slot || null;
        if (state.mySlot) localStorage.setItem(KEYS.SLOT, state.mySlot);
      }

      if (state.currentHostId && !state.cachedPlayers[state.currentHostId]) {
        tryClaimHost();
      }

      onUpdate();
    })
  );
}

export function listenToHostId(onUpdate) {
  state.unsubscribers.push(
    onValue(R.game("hostId"), (snap) => {
      state.currentHostId = snap.val() || null;
      if (!state.currentHostId) { tryClaimHost(); return; }
      onUpdate(state.currentHostId);
    })
  );
}

export function listenToGameStatus(onPlaying) {
  state.unsubscribers.push(
    onValue(R.game("status"), (snap) => {
      if (snap.val() === "playing") {
        state.unsubscribers.forEach(fn => fn());
        onPlaying();
      }
    })
  );
}

export function listenToMaxPlayers(onUpdate) {
  state.unsubscribers.push(
    onValue(R.game("maxPlayers"), async (snap) => {
      const v = snap.val();
      const n =
        typeof v === "number" && v >= 2 && v % 2 === 0
          ? v
          : state.maxPlayers >= 2
            ? state.maxPlayers
            : 6;

      await ensureAllSlotKeys(n);
      state.maxPlayers = n;
      const slotsSnap = await get(R.slots());
      state.cachedSlots = normalizeSlotsFromFirebase(slotsSnap.val() || {}, n);
      onUpdate(n);
    })
  );
}

/** Lobby: difficulty + per-question timer (ms), for host UI sync. */
export function listenToGameLobbySettings(onUpdate) {
  state.unsubscribers.push(
    onValue(R.game(), (snap) => {
      const g = snap.val() || {};
      onUpdate({
        difficulty:      g.difficulty || "mixed",
        timerDurationMs: typeof g.timerDuration === "number" ? g.timerDuration : 8000,
      });
    })
  );
}

// ── Game settings write (lobby host) ─────────────────────────────────────────
export const setGameField = (field, value) => update(R.game(), { [field]: value });

// ── Cancel all onDisconnect hooks before intentional page navigation ──────────
// Page navigation closes the WebSocket connection, which normally fires all
// onDisconnect handlers (clearing slots, deleting player records, etc.).
// Call this and await it BEFORE setting window.location.href so Firebase can
// acknowledge the cancellations while the connection is still alive.
export async function cancelAllDisconnectHooks() {
  const cancels = [
    onDisconnect(R.players(state.playerId)).cancel(),
    onDisconnect(ref(db, `rooms/${state.roomCode}`)).cancel(),
    onDisconnect(R.game("hostId")).cancel(),
  ];
  if (state.mySlot) {
    cancels.push(onDisconnect(R.slots(state.mySlot)).cancel());
  }
  await Promise.all(cancels);
}

/** Go straight to the word game (no intermediate loading screen). */
export async function navigateToWordGame() {
  if (!state.roomCode || !state.playerId) return;
  stopHostDisconnectCleanup();
  const params = new URLSearchParams({
    room:   state.roomCode,
    player: state.playerId,
  });
  await cancelAllDisconnectHooks();
  window.location.href = `games/ubar-word/index.html?${params}`;
}

// ── One-time reads ────────────────────────────────────────────────────────────
export const getGameStatus  = ()        => get(R.game("status"));
export const getHostId      = ()        => get(R.game("hostId"));
export const getPlayers     = ()        => get(R.players());
export const getPlayer      = (id)      => get(R.players(id));
export const getRoomStatus  = (code)    => get(ref(db, `rooms/${code}/game/status`));
export const getAnyRoomCode = (code)    => get(ref(db, `rooms/${code}/game/status`));

// Returns true if every slot in the room is occupied.
export async function isRoomFull(code) {
  const [slotsSnap, mpSnap] = await Promise.all([
    get(ref(db, `rooms/${code}/slots`)),
    get(ref(db, `rooms/${code}/game/maxPlayers`)),
  ]);
  if (!slotsSnap.exists()) return false;
  const slots = slotsSnap.val() || {};
  const mpRaw = mpSnap.exists() ? mpSnap.val() : null;
  const slotKeys = Object.keys(slots).length;
  const maxPlayers =
    typeof mpRaw === "number" && mpRaw >= 2
      ? mpRaw
      : slotKeys >= 2
        ? slotKeys
        : 6;
  const ids = buildSlotIds(maxPlayers);
  const filled = ids.filter(id => isSlotOccupied(slots[id])).length;
  return filled >= maxPlayers;
}

// Returns true if any player in the current room already uses this name (case-insensitive).
export async function isNameTaken(name) {
  const snap = await get(R.players());
  if (!snap.exists()) return false;
  const lower = name.trim().toLowerCase();
  return Object.values(snap.val()).some(p => p.name?.trim().toLowerCase() === lower);
}

// ── Reconnect existing player ─────────────────────────────────────────────────
export async function reconnectPlayer(savedSlot) {
  const playerRef = R.players(state.playerId);
  await onDisconnect(playerRef).cancel();
  await set(playerRef, {
    name:           state.playerName,
    slot:           savedSlot || "",
    isHost:         false,
    joinedAt:       serverTimestamp(),
    disconnectedAt: null,
    isDisconnected: false,
  });
  attachPresenceDisconnectHooks();
  if (savedSlot) await restoreSavedSlot(savedSlot);
}
