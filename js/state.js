// ── Shared mutable application state ─────────────────────────────────────────
// All modules import and mutate this single object directly.
// This avoids prop-drilling and keeps state in one place.

export const state = {
  // Player identity
  playerId:      null,
  playerName:    null,

  // Room
  roomCode:      null,
  maxPlayers:    6,

  // Session
  mySlot:        null,
  currentHostId: null,

  // Real-time caches (updated by Firebase listeners)
  cachedSlots:   {},
  cachedPlayers: {},

  // Computed slot list for current maxPlayers (rebuilt by listenToMaxPlayers)
  SLOT_IDS:      [],

  // Guards
  reloading:     false,

  // Unsubscribe functions returned by onValue — call all to detach listeners
  unsubscribers: [],
};

// ── localStorage keys (single source of truth) ────────────────────────────────
export const KEYS = {
  ID:     "ubar_playerId",
  NAME:   "ubar_playerName",
  SLOT:   "ubar_mySlot",
  ROOM:   "ubar_roomCode",
  ISHOST: "ubar_isHost",
};
