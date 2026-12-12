// The draggable sidebar split (owner 2026-11-20): pure clamp and collapse math, shared by the shell and its tests.
// Device scope: a precise pointer somewhere (any-pointer: fine, so a tablet with a trackpad qualifies) and a wide window
// (>= 1024px). Dragging a thin edge needs a precise pointer; under 1024px the sidebar's room is too small for resizing to
// pay off, and phones and touch-only devices keep the drawer, whose tap-to-open is the settled convention there.

export const SPLIT_QUERY = '(min-width: 1024px) and (any-pointer: fine)';
/** The narrowest the sidebar stays open; below it the drag collapses it. */
export const SIDEBAR_MIN = 200;
/** The widest the sidebar may be, before the chat's own minimum applies. */
export const SIDEBAR_MAX = 420;
/** The chat column never gets narrower than this because of the sidebar. */
export const CHAT_MIN = 640;
/** Released with the edge left of this x (80px past the minimum), the sidebar hides (the same state as Hide sidebar). */
export const COLLAPSE_THRESHOLD = 120;
export const KEY_STEP = 16;
export const STORAGE_KEY = 'assistant.sidebar-width';

/** The widest the sidebar may be in a window this wide: never past SIDEBAR_MAX, never crunching the chat. */
export function maxWidth(viewport: number): number {
  return Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, viewport - CHAT_MIN));
}

export function clampWidth(width: number, viewport: number): number {
  return Math.round(Math.min(maxWidth(viewport), Math.max(SIDEBAR_MIN, width)));
}

/** Where a drag to this pointer width lands: collapsed past the threshold, otherwise the clamped width. */
export function dragResult(width: number, viewport: number): { collapsed: true } | { collapsed: false; width: number } {
  if (width < COLLAPSE_THRESHOLD) return { collapsed: true };
  return { collapsed: false, width: clampWidth(width, viewport) };
}

/** A stored width read back: a finite number, clamped, or null when absent or junk. */
export function parseStored(raw: string | null | undefined, viewport: number): number | null {
  if (raw == null || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? clampWidth(value, viewport) : null;
}
