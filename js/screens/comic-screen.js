// SCREEN: Comic intro — shown once per browser session before the main app flow
import { showScreen } from "../router.js";

const COMIC_SEEN_KEY = "comicSeen";

const COMIC_PAGES = [
  "images/story-1.jpeg",
  "images/story-2.jpeg",
  "images/story-3.jpeg",
];

let _onComplete = () => {};
let _slideIndex = 0;

export function hasSeenComicThisSession() {
  return sessionStorage.getItem(COMIC_SEEN_KEY) === "true";
}

export function setComicCompleteHandler(fn) {
  _onComplete = fn;
}

function finishComic() {
  sessionStorage.setItem(COMIC_SEEN_KEY, "true");
  _onComplete();
}

function showComicSlide(index) {
  _slideIndex = Math.max(0, Math.min(index, COMIC_PAGES.length - 1));
  const img = document.getElementById("comic-img");
  const nextBtn = document.getElementById("comic-btn-next");
  const dots = document.querySelectorAll(".comic-dot");

  if (img) {
    img.src = encodeURI(COMIC_PAGES[_slideIndex]);
    img.alt = `صفحة ${_slideIndex + 1} من ${COMIC_PAGES.length}`;
  }

  if (nextBtn) {
    nextBtn.textContent = _slideIndex === COMIC_PAGES.length - 1 ? "ابدأ" : "التالي";
  }

  dots?.forEach((dot, i) => {
    dot.classList.toggle("active", i === _slideIndex);
  });
}

export const comicScreen = {
  template: `
  <div id="screen-comic" class="screen screen-comic">
    <div class="comic-viewport">
      <div class="comic-image-frame" id="comic-image-frame">
        <img id="comic-img" class="comic-img" src="${encodeURI(COMIC_PAGES[0])}" alt="صفحة 1 من 3">
      </div>
    </div>
    <div class="comic-dots" role="tablist" aria-label="صفحات القصة المصورة">
      <span class="comic-dot active" role="tab" aria-selected="true" aria-label="1"></span>
      <span class="comic-dot" role="tab" aria-selected="false" aria-label="2"></span>
      <span class="comic-dot" role="tab" aria-selected="false" aria-label="3"></span>
    </div>
    <footer class="comic-footer">
      <div class="comic-bottom-bar">
        <button type="button" class="comic-btn comic-btn-skip" id="comic-btn-skip">تخطي</button>
        <button type="button" class="comic-btn comic-btn-next" id="comic-btn-next">التالي</button>
      </div>
    </footer>
  </div>`,

  init() {
    document.getElementById("comic-btn-skip")?.addEventListener("click", finishComic);
    document.getElementById("comic-btn-next")?.addEventListener("click", () => {
      if (_slideIndex >= COMIC_PAGES.length - 1) {
        finishComic();
      } else {
        showComicSlide(_slideIndex + 1);
      }
    });
  },

  mount() {
    showComicSlide(0);
  },
};

/** Show comic first if not seen this session; otherwise run the normal app entry. */
export function startWithComicIfNeeded(continueToApp) {
  setComicCompleteHandler(continueToApp);
  if (!hasSeenComicThisSession()) {
    showScreen("screen-comic");
  } else {
    continueToApp();
  }
}
