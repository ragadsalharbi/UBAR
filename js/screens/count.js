// SCREEN: عدد اللاعبين (للمضيف فقط)
import { EYES_SVG, NAV_BACK_NEXT } from "./_shared.js";
import { showScreen } from "../router.js";

export const countScreen = {
  template: `
  <div id="screen-count" class="screen">
    <div class="game-frame game-frame--compact">
      ${EYES_SVG}
      <div class="panel">
        <p class="panel-label">حدد عدد اللاعبين</p>
        <div class="count-buttons">
          <button class="btn-count" data-count="2">٢</button>
          <button class="btn-count" data-count="4">٤</button>
          <button class="btn-count selected" data-count="6">٦</button>
          <button class="btn-count" data-count="8">٨</button>
        </div>
        <p id="count-error" class="count-error-msg"></p>
      </div>
      ${NAV_BACK_NEXT("count-back", "count-next")}
    </div>
  </div>`,

  init() {
    document.getElementById("count-back").addEventListener("click", () => {
      showScreen("screen-choose");
    });

    // count-next click is handled in app.js (needs handleCreateGame)

    document.querySelectorAll(".btn-count").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".btn-count").forEach(b => b.classList.remove("selected"));
        btn.classList.add("selected");
      });
    });
  },

  // Returns the currently selected player count
  getSelectedCount() {
    return parseInt(document.querySelector(".btn-count.selected")?.dataset.count ?? "6");
  },
};
