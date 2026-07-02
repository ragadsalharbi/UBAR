import { state, KEYS } from "./state.js";

// ── XSS protection ────────────────────────────────────────────────────────────
// Use whenever inserting player-provided strings into innerHTML.
export function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// ── Room code generation ──────────────────────────────────────────────────────
// Unambiguous characters — avoids 0/O and 1/I confusion.
export function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// ── Slot ID builder ───────────────────────────────────────────────────────────
// Returns ["teamA_1", ..., "teamA_n/2", "teamB_1", ..., "teamB_n/2"]
export function buildSlotIds(n) {
  const perTeam = n / 2;
  const ids = [];
  for (let i = 1; i <= perTeam; i++) ids.push(`teamA_${i}`);
  for (let i = 1; i <= perTeam; i++) ids.push(`teamB_${i}`);
  return ids;
}

// ── Device helpers ────────────────────────────────────────────────────────────
export function isMobilePhone() {
  return window.innerWidth <= 900 || window.innerHeight <= 900;
}

export function isPortrait() {
  if (screen.orientation) return screen.orientation.angle === 0 || screen.orientation.angle === 180;
  return window.innerHeight > window.innerWidth;
}

// ── LocalStorage helpers ──────────────────────────────────────────────────────
export function clearLocalPlayerData() {
  Object.values(KEYS).forEach(k => localStorage.removeItem(k));
}

export function safeReload() {
  if (state.reloading) return;
  state.reloading = true;
  clearLocalPlayerData();
  location.reload();
}

// ── Input validation shake ────────────────────────────────────────────────────
export function shakeInput(inputEl) {
  inputEl.focus();
  inputEl.classList.add("shake");
  setTimeout(() => inputEl.classList.remove("shake"), 400);
}
