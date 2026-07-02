// ── Screen registry ───────────────────────────────────────────────────────────
// Maps screen id → screen module { template, init, mount? }
const registry = new Map();

// Called by app.js to register each screen module.
export function register(id, screenModule) {
  registry.set(id, screenModule);
}

// ── Navigate to a screen ──────────────────────────────────────────────────────
// Hides all screens, shows the target, then calls mount() if defined.
export function showScreen(id) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  const el = document.getElementById(id);
  if (el) el.classList.add("active");
  registry.get(id)?.mount?.();
}
