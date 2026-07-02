// SCREEN: ادخل اسمك
import { EYES_SVG, NAV_NEXT_ONLY } from "./_shared.js";
import { shakeInput } from "../utils.js";
import { state, KEYS } from "../state.js";
import { isNameTaken } from "../firebase-db.js";

// handleNameSubmit is set by app.js so the screen doesn't need to know about routing
let _onSubmit = null;
export function setNameSubmitHandler(fn) { _onSubmit = fn; }

export const nameScreen = {
  template: `
  <div id="screen-name" class="screen">
    <div class="game-frame game-frame--compact">
      ${EYES_SVG}
      <div class="panel">
        <p class="panel-label">ادخل اسمك</p>
        <input
          type="text"
          id="input-name"
          class="text-input"
          placeholder="اسمك…"
          maxlength="20"
          autocomplete="off"
        >
      </div>
      ${NAV_NEXT_ONLY("btn-enter")}
    </div>
  </div>`,

  init() {
    document.getElementById("btn-enter").addEventListener("click", submit);
    document.getElementById("input-name").addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
  },
};

async function submit() {
  const input = document.getElementById("input-name");
  const btn   = document.getElementById("btn-enter");
  const name  = input.value.trim();
  if (!name) { shakeInput(input); return; }

  // Only check uniqueness once the player has a room (i.e. not first entry without a room)
  if (state.roomCode) {
    btn.disabled = true;
    const taken = await isNameTaken(name);
    btn.disabled = false;
    if (taken) {
      shakeInput(input);
      showNameError("هذا الاسم مأخوذ، اختر اسماً آخر.");
      return;
    }
  }

  clearNameError();
  state.playerName = name;
  localStorage.setItem(KEYS.NAME, name);
  _onSubmit?.();
}

function showNameError(msg) {
  let err = document.getElementById("name-error");
  if (!err) {
    err = document.createElement("p");
    err.id = "name-error";
    err.className = "name-error-msg";
    document.getElementById("input-name").insertAdjacentElement("afterend", err);
  }
  err.textContent = msg;
}

function clearNameError() {
  document.getElementById("name-error")?.remove();
}
