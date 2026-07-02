/** Symmetric bridge scale: الكثبان −5…−1, center 0, اللهيب +1…+5 */

export const AXE_POS_MIN = -5;
export const AXE_POS_MAX = 5;
export const AXE_POS_CENTER = 0;
export const BRIDGE_CELL_COUNT = 11;

/**
 * Map legacy 11-cell index (centre 6) to symmetric scale.
 * Only 6–11 are unambiguous legacy values; 1–5 are the symmetric +1…+5 scale.
 */
export function normalizeAxePosition(pos) {
  if (typeof pos !== "number" || !Number.isFinite(pos)) return AXE_POS_CENTER;
  const n = Math.round(pos);
  if (n >= 6 && n <= 11) return n - 6;
  return Math.max(AXE_POS_MIN, Math.min(AXE_POS_MAX, n));
}

export function axePositionToCellIndex(pos) {
  return normalizeAxePosition(pos) + 5;
}

export function clampAxePosition(pos) {
  return Math.max(AXE_POS_MIN, Math.min(AXE_POS_MAX, pos));
}
