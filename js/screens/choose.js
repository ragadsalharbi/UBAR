// SCREEN: اختر (الشاشة الرئيسية)
import { EYES_SVG } from "./_shared.js";
import { showScreen } from "../router.js";

export const chooseScreen = {
  template: `
  <div id="screen-choose" class="screen active">
    <div class="game-frame game-frame--compact">
      ${EYES_SVG}
      <div class="panel choose-panel">
        <button id="btn-go-create" class="btn-menu">إنشاء جلسة</button>
        <button id="btn-go-join"   class="btn-menu">الانضمام للجلسة</button>
        <p id="choose-error" class="choose-error-msg"></p>
      </div>
    </div>
  </div>`,

  init() {
    document.getElementById("btn-go-create").addEventListener("click", () => {
      showScreen("screen-count");
    });
    document.getElementById("btn-go-join").addEventListener("click", () => {
      showScreen("screen-join-code");
    });
  },
};
