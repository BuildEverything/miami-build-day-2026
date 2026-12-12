export type EnterMode = 'submit' | 'newline' | 'auto';
export type KeyInput = Readonly<{
  key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey?: boolean;
  /** An input-method composition is open (or keyCode 229, as some Android keyboards report it). */
  isComposing: boolean; keyCode?: number; defaultPrevented?: boolean;
}>;

/** Desktop is a fine pointer that can hover: there Enter submits. Touch, or no hover, keeps Return for a new line. */
export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

export function resolveEnterMode(mode: EnterMode, finePointer: boolean): 'submit' | 'newline' {
  return mode === 'auto' ? (finePointer ? 'submit' : 'newline') : mode;
}

const composing = (input: KeyInput) => input.isComposing || input.keyCode === 229;
const chord = (input: KeyInput) => input.ctrlKey || input.metaKey;

/**
 * The draft field: Enter submits only in submit mode, Shift+Enter is always a new line, Ctrl/Cmd+Enter submits in
 * every mode, and nothing submits while a composition is open. Escape is reported, never used to clear text.
 */
export function composerKeyAction(input: KeyInput, mode: 'submit' | 'newline'): 'submit' | 'escape' | 'none' {
  if (input.defaultPrevented || composing(input)) return 'none';
  if (input.key === 'Escape') return 'escape';
  if (input.key !== 'Enter' || input.shiftKey || input.altKey) return 'none';
  if (chord(input)) return 'submit';
  return mode === 'submit' ? 'submit' : 'none';
}
