/**
 * Undo: when can a card play be taken back?
 *
 * Only when playing it revealed nothing new. A play that drew a card, touched
 * the draw pile, rolled the dice, made an ally turn over a card, or ended the
 * fight can't be undone: going back would let you peek, or re-roll.
 * Everything else (a strike, a Ward, a status, a delayed blow) is fair to
 * take back, because replaying it gives exactly the same result.
 */
import type { CombatAction, CombatState } from '../types';

const sameIds = (a: { uid: string }[], b: { uid: string }[]) => a.length === b.length && a.every((c, i) => c.uid === b[i].uid);

export function canUndo(before: CombatState, after: CombatState, action: CombatAction): boolean {
  if (action.type !== 'playCard') return false;
  if (before.phase !== 'player' || after.phase !== 'player') return false;
  // Any random roll moves the generator.
  if (before.rng.s !== after.rng.s) return false;
  // Drawn from, shuffled, or shuffled into: the order is no longer a secret kept.
  if (!sameIds(before.piles.draw, after.piles.draw)) return false;
  // An ally that played (or lost) cards from its own deck showed what came next.
  for (const ally of after.allies) {
    const was = before.allies.find((a) => a.id === ally.id);
    if (was && (was.draw.length !== ally.draw.length || was.draw.some((id, i) => id !== ally.draw[i]))) return false;
  }
  return true;
}
