import { parseStored, STORAGE_KEY } from '../lib/sidebar-split.ts';

/** Optional device preference. Conversation content never enters this store. */
export function readSidebarWidth(storage: Pick<Storage, 'getItem'>, viewport: number): number | null {
  try { return parseStored(storage.getItem(STORAGE_KEY), viewport); } catch { return null; }
}

export function writeSidebarWidth(storage: Pick<Storage, 'setItem'>, width: number): void {
  try { storage.setItem(STORAGE_KEY, String(width)); } catch { /* Storage can be disabled. */ }
}

