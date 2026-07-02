// SCREEN: اللوبي — Two-team grid with real-time slot buttons
import { EYES_SVG } from "./_shared.js";
import { state } from "../state.js";
import { escapeHtml, buildSlotIds } from "../utils.js";
import {
  claimSlot, leaveRoom, startGame, setGameField,
  listenToSlots, listenToPlayers, listenToHostId,
  listenToGameStatus, listenToMaxPlayers, listenToGameLobbySettings,
  syncRoomPlayerCapFromFirebase, readLobbyGameForSettings, refreshCachedSlots,
  isPlayerDisconnected, startHostDisconnectCleanup, stopHostDisconnectCleanup,
  onPresenceUiChange, navigateToWordGame,
} from "../firebase-db.js";
import { showScreen } from "../router.js";
import { clearLocalPlayerData } from "../utils.js";

/** Lobby image assets — paths relative to site root (index.html) */
const LOBBY_IMG = {
  eyes:           "images/eyes.png",
  gameBanner:     "images/game1.jpeg",
  gameEmblem:     "images/kuthban.jpeg",
  lockedGame:     "images/locked game.jpeg",
  settings:       "images/settings.jpeg",
  emptySlot:      "images/unused player place.jpeg",
  exit:           "images/exit logo.jpeg",
  howToPlayInfo:  "images/info.jpeg",
  howToPlay:      "images/howtoplay.jpeg",
  howToPlay2:     "images/howtoplay2.jpg",
};

const HOW_TO_PLAY_SLIDES = [
  { src: LOBBY_IMG.howToPlay,  alt: "كيفية اللعب" },
  { src: LOBBY_IMG.howToPlay2, alt: "مثال على اللعب" },
];

function lobbyImg(src, className, alt = "") {
  return `<img class="${className}" src="${encodeURI(src)}" alt="${alt}" aria-hidden="${alt ? "false" : "true"}">`;
}

export const lobbyScreen = {
  template: `
  <div id="screen-lobby" class="screen">
    <div class="lobby-shell">

        <header class="lobby-header">
          ${EYES_SVG}
          <div class="lobby-code-block">
            <p class="lobby-code-decor" aria-hidden="true"><span class="lobby-code-gem">◆</span><span class="lobby-code-line"></span></p>
            <p id="lobby-room-code" class="lobby-room-code"></p>
            <p class="lobby-code-decor lobby-code-decor--after" aria-hidden="true"><span class="lobby-code-line"></span><span class="lobby-code-gem">◆</span></p>
          </div>
          <p class="lobby-code-label">رمز الجلسة</p>
          <p id="lobby-host-absent" class="lobby-host-absent" role="status" hidden>المضيف غائب مؤقتًا</p>
        </header>

        <div class="lobby-middle">
        <section class="lobby-teams-section" aria-label="الفرق">
          <div class="teams-grid">
            <div class="team-panel team-a-panel">
              <div class="team-panel-head">
                <span class="team-panel-line" aria-hidden="true"></span>
                <h2 class="team-title-ar team-a-title">فريق اللهيب</h2>
                <span class="team-panel-line" aria-hidden="true"></span>
              </div>
              <div class="slots-grid" id="slots-grid-a"></div>
            </div>
            <div class="team-panel team-b-panel">
              <div class="team-panel-head">
                <span class="team-panel-line" aria-hidden="true"></span>
                <h2 class="team-title-ar team-b-title">فريق الكثبان</h2>
                <span class="team-panel-line" aria-hidden="true"></span>
              </div>
              <div class="slots-grid" id="slots-grid-b"></div>
            </div>
          </div>
        </section>

        <section class="lobby-tabs-section" aria-label="الألعاب والإعدادات">
          <div class="lobby-tabs-bar" role="tablist">
            <button type="button" class="lobby-tab active" role="tab" aria-selected="true" data-tab="games">
              <span>اختيار اللعبة</span>
            </button>
            <button type="button" class="lobby-tab" role="tab" aria-selected="false" data-tab="settings">
              ${lobbyImg(LOBBY_IMG.settings, "lobby-tab-icon")}
              <span>اعدادات اللعبة</span>
            </button>
          </div>

          <div class="lobby-tab-panels">
            <div class="lobby-tab-pane active" data-pane="games" role="tabpanel">
              <div class="lobby-games-row">
                <article class="lobby-game-card">
                  <div class="lobby-game-media">
                    ${lobbyImg(LOBBY_IMG.gameBanner, "lobby-game-media-img", "لعبة جسر الكلمات")}
                  </div>
                  <div class="lobby-game-title-row">
                    <span class="lobby-game-gem" aria-hidden="true">◆</span>
                    <span class="lobby-game-title">لعبة جسر الكلمات</span>
                    <span class="lobby-game-gem" aria-hidden="true">◆</span>
                  </div>
                  <button type="button" class="lobby-how-to-play-btn" id="btn-how-to-play" aria-label="كيف تلعب؟">
                    ${lobbyImg(LOBBY_IMG.howToPlayInfo, "lobby-how-to-play-icon")}
                    <span class="lobby-how-to-play-label">كيف تلعب؟</span>
                  </button>
                </article>
                <div class="lobby-locked-card">
                  <div class="lobby-locked-media">
                    ${lobbyImg(LOBBY_IMG.lockedGame, "lobby-locked-img")}
                  </div>
                  <p class="lobby-locked-text">
                    <span class="lobby-locked-gem" aria-hidden="true">◆</span>
                    أبواب التحديات الأخرى لم تُفتَح بعد
                    <span class="lobby-locked-gem" aria-hidden="true">◆</span>
                  </p>
                </div>
              </div>
            </div>

            <div class="lobby-tab-pane" data-pane="settings" role="tabpanel" hidden>
              <div class="lobby-difficulty" id="lobby-difficulty" style="display:none">
                <div class="lobby-settings-group">
                  <p class="diff-label">وقت كل سؤال</p>
                  <div class="timer-sec-btns" id="timer-sec-btns">
                    <button type="button" class="btn-sec" data-sec="5">5 ث</button>
                    <button type="button" class="btn-sec" data-sec="8">8 ث</button>
                    <button type="button" class="btn-sec" data-sec="10">10 ث</button>
                    <button type="button" class="btn-sec" data-sec="12">12 ث</button>
                    <button type="button" class="btn-sec" data-sec="15">15 ث</button>
                    <button type="button" class="btn-sec" data-sec="20">20 ث</button>
                    <button type="button" class="btn-sec" data-sec="30">30 ث</button>
                  </div>
                </div>
                <div class="lobby-settings-group">
                  <p class="diff-label">مستوى الصعوبة</p>
                  <div class="diff-btns">
                    <button type="button" class="btn-diff" data-diff="easy">سهل</button>
                    <button type="button" class="btn-diff" data-diff="mid">متوسط</button>
                    <button type="button" class="btn-diff" data-diff="hard">صعب</button>
                    <button type="button" class="btn-diff" data-diff="mixed">مختلط</button>
                  </div>
                </div>
              </div>
              <p class="lobby-settings-guest" id="lobby-settings-guest" hidden>الإعدادات يتحكم بها المضيف فقط</p>
            </div>
          </div>
        </section>
        </div>

      <footer class="lobby-footer">
        <p id="lobby-start-warning" class="lobby-warning-msg"></p>
        <div class="lobby-footer-btns">
          <button type="button" id="btn-start" class="btn-action btn-start-game lobby-footer-btn" style="display:none">
            <span>بدء اللعبة</span>
          </button>
          <button type="button" id="btn-leave" class="btn-action btn-leave-game lobby-footer-btn">
            <span>الخروج من الجلسة</span>
            ${lobbyImg(LOBBY_IMG.exit, "lobby-btn-icon")}
          </button>
        </div>
      </footer>

    </div>

    <div id="how-to-play-overlay" class="how-to-play-overlay" hidden aria-hidden="true">
      <button type="button" class="how-to-play-close" id="how-to-play-close" aria-label="إغلاق">✕</button>
      <div class="how-to-play-carousel" id="how-to-play-carousel">
        <div class="how-to-play-carousel-row">
          <button type="button" class="how-to-play-arrow how-to-play-prev" id="how-to-play-prev" aria-label="الشريحة السابقة" hidden>←</button>
          <div class="how-to-play-overlay-inner">
            <img class="how-to-play-img" id="how-to-play-img" src="${encodeURI(LOBBY_IMG.howToPlay)}" alt="كيفية اللعب">
          </div>
          <button type="button" class="how-to-play-arrow how-to-play-next" id="how-to-play-next" aria-label="الشريحة التالية">→</button>
        </div>
        <div class="how-to-play-dots" id="how-to-play-dots" role="tablist" aria-label="شرائح كيفية اللعب">
          <span class="how-to-play-dot active" role="tab" aria-selected="true" aria-label="1"></span>
          <span class="how-to-play-dot" role="tab" aria-selected="false" aria-label="2"></span>
        </div>
      </div>
    </div>
  </div>`,

  init() {
    onPresenceUiChange(() => {
      renderSlots();
      updateHostAbsentBanner();
    });

    const howToOverlay = document.getElementById("how-to-play-overlay");
    const howToCarousel = document.getElementById("how-to-play-carousel");
    const howToOpenBtn = document.getElementById("btn-how-to-play");
    const howToCloseBtn = document.getElementById("how-to-play-close");
    const howToPrevBtn = document.getElementById("how-to-play-prev");
    const howToNextBtn = document.getElementById("how-to-play-next");
    const howToImg = document.getElementById("how-to-play-img");
    const howToDots = howToOverlay?.querySelectorAll(".how-to-play-dot");

    let howToSlideIndex = 0;

    const showHowToSlide = (index) => {
      howToSlideIndex = Math.max(0, Math.min(index, HOW_TO_PLAY_SLIDES.length - 1));
      const slide = HOW_TO_PLAY_SLIDES[howToSlideIndex];
      if (howToImg) {
        howToImg.src = encodeURI(slide.src);
        howToImg.alt = slide.alt;
      }
      if (howToPrevBtn) howToPrevBtn.hidden = howToSlideIndex === 0;
      if (howToNextBtn) howToNextBtn.hidden = howToSlideIndex === HOW_TO_PLAY_SLIDES.length - 1;
      howToDots?.forEach((dot, i) => {
        const active = i === howToSlideIndex;
        dot.classList.toggle("active", active);
        dot.setAttribute("aria-selected", active ? "true" : "false");
      });
    };

    const openHowToPlay = () => {
      if (!howToOverlay) return;
      showHowToSlide(0);
      howToOverlay.hidden = false;
      howToOverlay.setAttribute("aria-hidden", "false");
    };
    const closeHowToPlay = () => {
      if (!howToOverlay) return;
      howToOverlay.hidden = true;
      howToOverlay.setAttribute("aria-hidden", "true");
    };

    howToOpenBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      openHowToPlay();
    });
    howToCloseBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeHowToPlay();
    });
    howToPrevBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      showHowToSlide(howToSlideIndex - 1);
    });
    howToNextBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      showHowToSlide(howToSlideIndex + 1);
    });
    howToOverlay?.addEventListener("click", closeHowToPlay);
    howToCarousel?.addEventListener("click", (e) => e.stopPropagation());

    document.querySelectorAll(".lobby-tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const tab = tabBtn.dataset.tab;
        document.querySelectorAll(".lobby-tab").forEach((b) => {
          const active = b.dataset.tab === tab;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        document.querySelectorAll(".lobby-tab-pane").forEach((pane) => {
          const active = pane.dataset.pane === tab;
          pane.classList.toggle("active", active);
          pane.hidden = !active;
        });
      });
    });

    document.querySelectorAll(".btn-diff").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!state.roomCode) return;
        document.querySelectorAll(".btn-diff").forEach(b => b.classList.remove("selected"));
        btn.classList.add("selected");
        const d = btn.dataset.diff;
        await setGameField("difficulty", d);
      });
    });

    document.querySelectorAll(".btn-sec").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!state.roomCode) return;
        const sec = parseInt(btn.dataset.sec, 10);
        if (Number.isNaN(sec)) return;
        await setGameField("timerDuration", sec * 1000);
      });
    });

    document.getElementById("btn-leave").addEventListener("click", async () => {
      stopHostDisconnectCleanup();
      await leaveRoom();
      clearLocalPlayerData();
      state.roomCode = null;
      state.playerId = null;
      state.playerName = null;
      state.unsubscribers.forEach(fn => fn());
      state.unsubscribers.length = 0;
      location.reload();
    });

    let startConfirmPending = false;
    let startConfirmTimer = null;

    document.getElementById("btn-start").addEventListener("click", async () => {
      if (state.currentHostId !== state.playerId) return;

      const allFilled = state.SLOT_IDS.every(id => state.cachedSlots[id]);
      if (!allFilled) {
        const warn = document.getElementById("lobby-start-warning");
        if (!startConfirmPending) {
          startConfirmPending = true;
          if (warn) warn.textContent = "بعض المقاعد فارغة. اضغط مرة أخرى للبدء على أي حال.";
          startConfirmTimer = setTimeout(() => {
            startConfirmPending = false;
            if (warn) warn.textContent = "";
          }, 5000);
          return;
        }
        clearTimeout(startConfirmTimer);
        startConfirmPending = false;
        if (warn) warn.textContent = "";
      }
      const started = await startGame();
      if (!started) {
        const warn = document.getElementById("lobby-start-warning");
        if (warn) warn.textContent = "فقط المضيف يمكنه بدء اللعبة.";
      }
    });
  },

  mount() {
    const codeEl = document.getElementById("lobby-room-code");
    if (codeEl) codeEl.textContent = state.roomCode ?? "";

    listenToGameStatus(() => {
      navigateToWordGame();
    });

    (async () => {
      const n = await syncRoomPlayerCapFromFirebase();
      state.maxPlayers = n;
      await refreshCachedSlots(n);
      buildSlotGrid(n);
      renderSlots();

      applyHostLobbyChrome(state.currentHostId);

      const g = await readLobbyGameForSettings();
      syncLobbyGameSettings({
        difficulty:      g.difficulty || "mixed",
        timerDurationMs: typeof g.timerDuration === "number" ? g.timerDuration : 8000,
      });

      listenToMaxPlayers((n2) => {
        state.maxPlayers = n2;
        buildSlotGrid(n2);
        renderSlots();
      });
      listenToSlots(() => {
        renderSlots();
        updateHostAbsentBanner();
      });
      listenToPlayers(() => {
        renderSlots();
        updateHostAbsentBanner();
      });
      listenToHostId((hostId) => {
        applyHostLobbyChrome(hostId);
        syncHostGraceCleanup();
        updateHostAbsentBanner();
      });
      syncHostGraceCleanup();
      updateHostAbsentBanner();
      listenToGameLobbySettings(syncLobbyGameSettings);
    })();
  },
};

function applyHostLobbyChrome(hostId) {
  const isHost = hostId === state.playerId;
  const startBtn = document.getElementById("btn-start");
  const diffBox  = document.getElementById("lobby-difficulty");
  const guestMsg = document.getElementById("lobby-settings-guest");
  if (startBtn) {
    startBtn.style.display = isHost ? "flex" : "none";
    startBtn.disabled = !isHost;
  }
  if (diffBox)  diffBox.style.display  = isHost ? "flex" : "none";
  if (guestMsg) guestMsg.hidden = isHost;
}

function syncHostGraceCleanup() {
  if (state.currentHostId === state.playerId) {
    startHostDisconnectCleanup();
  } else {
    stopHostDisconnectCleanup();
  }
}

function updateHostAbsentBanner() {
  const el = document.getElementById("lobby-host-absent");
  if (!el) return;
  const hostId = state.currentHostId;
  const show =
    hostId &&
    hostId !== state.playerId &&
    isPlayerDisconnected(hostId);
  el.hidden = !show;
}

function syncLobbyGameSettings({ difficulty, timerDurationMs }) {
  const validDiff = new Set(["easy", "mid", "hard", "mixed"]);
  const diffKey = validDiff.has(difficulty) ? difficulty : "mixed";
  document.querySelectorAll(".btn-diff").forEach((b) => {
    b.classList.toggle("selected", b.dataset.diff === diffKey);
  });
  const sec = Math.round(timerDurationMs / 1000);
  const allowedSecs = [5, 8, 10, 12, 15, 20, 30];
  const snapSec = allowedSecs.includes(sec) ? sec : 8;
  document.querySelectorAll(".btn-sec").forEach((b) => {
    b.classList.toggle("selected", parseInt(b.dataset.sec, 10) === snapSec);
  });
}

function buildSlotGrid(n) {
  const perTeam = n / 2;
  state.SLOT_IDS = buildSlotIds(n);
  const gridA = document.getElementById("slots-grid-a");
  const gridB = document.getElementById("slots-grid-b");
  if (!gridA || !gridB) return;
  gridA.innerHTML = "";
  gridB.innerHTML = "";
  for (let i = 1; i <= perTeam; i++) gridA.appendChild(createSlotBtn(`teamA_${i}`, i));
  for (let i = 1; i <= perTeam; i++) gridB.appendChild(createSlotBtn(`teamB_${i}`, i));
}

function createSlotBtn(slotId, slotNum) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "slot-btn slot-available";
  btn.dataset.slot = slotId;
  btn.dataset.slotNum = String(slotNum);
  btn.innerHTML = slotEmptyHtml(slotNum);
  return btn;
}

function slotNumFromId(slotId) {
  const m = slotId.match(/_(\d+)$/);
  return m ? m[1] : "";
}

function slotAvatarHtml(lit = false) {
  const cls = lit ? "slot-avatar slot-avatar--lit" : "slot-avatar";
  return lobbyImg(LOBBY_IMG.emptySlot, cls);
}

function slotEmptyHtml(num) {
  return `
    ${slotAvatarHtml(false)}
    <span class="slot-label">انضم</span>
    <span class="slot-num">${num}</span>`;
}

function slotBadgesHtml(isHostSlot, isSelf) {
  const parts = [];
  if (isHostSlot) parts.push('<span class="slot-badge slot-badge-host">المضيف</span>');
  if (isSelf) parts.push('<span class="slot-badge slot-badge-you">أنت</span>');
  if (!parts.length) return "";
  return `<div class="slot-badges">${parts.join("")}</div>`;
}

function slotOccupiedHtml(num, name, badgesHtml, disconnected = false) {
  const discBadge = disconnected
    ? `<span class="slot-disconnected-badge" title="غائب">غائب</span>`
    : "";
  return `
    ${slotAvatarHtml(!disconnected)}
    <span class="slot-label">${escapeHtml(name)}</span>
    ${discBadge}
    ${badgesHtml}
    <span class="slot-num">${num}</span>`;
}

function renderSlots() {
  const nameMap = Object.fromEntries(
    Object.entries(state.cachedPlayers).map(([id, p]) => [id, p.name])
  );

  for (const slotId of state.SLOT_IDS) {
    const btn = document.querySelector(`[data-slot="${slotId}"]`);
    if (!btn) continue;

    const occupiedBy = state.cachedSlots[slotId] ?? null;
    const num = btn.dataset.slotNum || slotNumFromId(slotId);

    btn.classList.remove(
      "slot-available", "slot-active", "slot-taken", "slot-mine", "slot-host", "slot-disconnected"
    );
    btn.onclick = null;
    btn.disabled = false;

    const isHost = occupiedBy === state.currentHostId;
    const disconnected = isPlayerDisconnected(occupiedBy);

    if (!occupiedBy) {
      btn.classList.add("slot-available");
      btn.innerHTML = slotEmptyHtml(num);
      btn.onclick = () => claimSlot(slotId);
    } else if (occupiedBy === state.playerId) {
      btn.classList.add("slot-mine");
      if (isHost) btn.classList.add("slot-host");
      if (disconnected) btn.classList.add("slot-disconnected");
      else btn.classList.add("slot-active");
      const label = nameMap[occupiedBy] || state.playerName || "أنت";
      btn.innerHTML = slotOccupiedHtml(
        num,
        label,
        slotBadgesHtml(isHost, true),
        disconnected
      );
      btn.onclick = () => claimSlot(slotId);
    } else if (isHost) {
      btn.classList.add("slot-host");
      if (disconnected) btn.classList.add("slot-disconnected");
      else btn.classList.add("slot-active");
      btn.innerHTML = slotOccupiedHtml(
        num,
        nameMap[occupiedBy] || "المضيف",
        slotBadgesHtml(true, false),
        disconnected
      );
      btn.disabled = true;
    } else {
      btn.classList.add("slot-taken");
      if (disconnected) btn.classList.add("slot-disconnected");
      else btn.classList.add("slot-active");
      btn.disabled = true;
      btn.innerHTML = slotOccupiedHtml(
        num,
        nameMap[occupiedBy] || "ملتزم",
        "",
        disconnected
      );
    }
  }
}
