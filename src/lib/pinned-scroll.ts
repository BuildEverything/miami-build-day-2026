type Scrollable = Pick<HTMLElement, 'scrollTop' | 'scrollLeft' | 'addEventListener' | 'removeEventListener'>;

/**
 * Keeps a clipping frame (overflow: hidden) from staying scrolled. Focus and scrollIntoView can still scroll such a frame
 * to bring a field into view (a phone's emoji picker, a focused composer), and nothing would scroll it back: the frame
 * shows dead space below. Its own scroll is put back at once; the bounded regions inside it scroll as before (their
 * scroll events don't bubble). Returns the cleanup.
 */
export function keepUnscrolled(element: Scrollable): () => void {
  const reset = () => {
    if (element.scrollTop !== 0) element.scrollTop = 0;
    if (element.scrollLeft !== 0) element.scrollLeft = 0;
  };
  reset();
  element.addEventListener('scroll', reset, { passive: true });
  return () => element.removeEventListener('scroll', reset);
}
