// ── Shared SVG snippets reused across screen templates ────────────────────────

export const EYES_SVG = `
  <div class="eyes-mascot">
    <img src="images/eyes.png" alt="" aria-hidden="true">
  </div>`;

export const NAV_BACK_NEXT = (backId, nextId) => `
  <div class="nav-buttons">
    <div class="nav-btn-wrap">
      <button class="btn-nav btn-nav-back" id="${backId}">→</button>
      <span class="nav-label">تراجع</span>
    </div>
    <div class="nav-btn-wrap">
      <button class="btn-nav btn-nav-next" id="${nextId}">←</button>
      <span class="nav-label">التالي</span>
    </div>
  </div>`;

export const NAV_NEXT_ONLY = (nextId) => `
  <div class="nav-buttons">
    <div class="nav-btn-wrap">
      <button class="btn-nav btn-nav-next" id="${nextId}">←</button>
      <span class="nav-label">التالي</span>
    </div>
  </div>`;
