// SCREEN: مشاركة الرمز (للمضيف)
import { EYES_SVG, NAV_NEXT_ONLY } from "./_shared.js";
import { showScreen } from "../router.js";
import { state } from "../state.js";

export const shareCodeScreen = {
  template: `
  <div id="screen-share-code" class="screen">
    <div class="game-frame game-frame--compact">
      ${EYES_SVG}
      <div class="panel">
        <p class="panel-label">انسخ الرمز وشاركه</p>
        <div class="copy-box" id="copy-box" role="button" tabindex="0" aria-label="انسخ رمز الغرفة">
          <svg class="copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
          <span id="room-code-display" class="copy-code">----</span>
        </div>
        <p class="copy-hint" id="copy-hint"></p>
      </div>
      ${NAV_NEXT_ONLY("share-next")}
    </div>
  </div>`,

  init() {
    document.getElementById("share-next").addEventListener("click", () => {
      showScreen("screen-story");
    });

    const copyBox = document.getElementById("copy-box");
    copyBox.addEventListener("click", copyRoomCode);
    copyBox.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") copyRoomCode();
    });
  },

  // Called by router when this screen becomes active — refreshes the displayed code.
  mount() {
    const display = document.getElementById("room-code-display");
    if (display && state.roomCode) display.textContent = state.roomCode;
  },
};

async function copyRoomCode() {
  if (!state.roomCode) return;
  try {
    await navigator.clipboard.writeText(state.roomCode);
    const hint = document.getElementById("copy-hint");
    hint.textContent = "تم النسخ ✓";
    hint.classList.add("copied");
    setTimeout(() => { hint.textContent = ""; hint.classList.remove("copied"); }, 2000);
  } catch {
    // Clipboard API unavailable — silently ignore
  }
}
