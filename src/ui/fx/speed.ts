/**
 * Game speed (Archive → Settings): Fast halves the feedback timings: the gap
 * between enemy moves, card flight, lunges, floating numbers, shake.
 * Rules and sounds are unchanged. CSS reads the same switch from
 * `<html data-speed="fast">`.
 */
let factor = 1;

export function setFastMode(fast: boolean): void {
  factor = fast ? 0.5 : 1;
  if (typeof document !== 'undefined') document.documentElement.dataset.speed = fast ? 'fast' : 'normal';
}

/** A timing in milliseconds, scaled by the current speed. */
export const ms = (n: number): number => Math.round(n * factor);
