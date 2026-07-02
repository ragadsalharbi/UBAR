// SCREEN: انضمام — ادخل رمز الجلسة
import { EYES_SVG, NAV_BACK_NEXT } from "./_shared.js";
import { showScreen } from "../router.js";

export const joinCodeScreen = {
  template: `
  <div id="screen-join-code" class="screen">
    <div class="game-frame game-frame--compact">
      ${EYES_SVG}
      <div class="panel">
        <p class="panel-label">ادخل رمز الجلسة</p>
        <input
          type="text"
          id="input-code"
          class="text-input code-input"
          placeholder="- - - - -"
          maxlength="5"
          autocomplete="off"
          spellcheck="false"
          autocapitalize="characters"
        >
        <p id="join-code-error" class="join-error-msg"></p>
      </div>
      ${NAV_BACK_NEXT("join-back", "btn-join")}
    </div>
  </div>`,

  init() {
    document.getElementById("join-back").addEventListener("click", () => {
      // Clear any lingering error when going back
      document.getElementById("join-code-error").textContent = "";
      showScreen("screen-choose");
    });

    // btn-join click + Enter are wired in app.js (needs handleJoinGame)
  },
};
