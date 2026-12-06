import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../data';
import { createCombat, step } from './combat';
import { canUndo } from './undo';
import type { CombatAction, CombatState } from '../types';

function fight(hand: string[], encounterId = 'grieving-lock'): CombatState {
  const s = createCombat({ seed: 'undo', deck: [...hand, ...Array(10).fill('shard-strike')], hp: 70, maxHp: 70, relics: [], encounterId }, CONTENT).state;
  s.piles.hand = hand.map((cardId, i) => ({ uid: `h${i}`, cardId }));
  s.resonance = 10;
  return s;
}
const playCard = (uid: string): CombatAction => ({ type: 'playCard', uid, targetId: 'e0' });
const tryPlay = (s: CombatState, uid: string) => {
  const res = step(s, playCard(uid), CONTENT);
  expect(res.error).toBeUndefined();
  return { after: res.state, undoable: canUndo(s, res.state, playCard(uid)) };
};

describe('undo', () => {
  it('a plain strike or Ward can be taken back', () => {
    const s = fight(['shard-strike', 'ward-sigil']);
    expect(tryPlay(s, 'h0').undoable).toBe(true);
    expect(tryPlay(s, 'h1').undoable).toBe(true);
  });

  it('a card that draws cannot', () => {
    const s = fight(['second-wind']);
    expect(tryPlay(s, 'h0').undoable).toBe(false);
  });

  it('a card that rolls the dice cannot', () => {
    // Last Supper shuffles two random curses into the draw pile.
    const s = fight(['last-supper']);
    expect(tryPlay(s, 'h0').undoable).toBe(false);
  });

  it('ending the turn cannot, and neither can the killing blow', () => {
    const s = fight(['shard-strike']);
    const ended = step(s, { type: 'endTurn' }, CONTENT).state;
    expect(canUndo(s, ended, { type: 'endTurn' })).toBe(false);

    const weak = fight(['shard-strike'], 'lone-sentinel');
    weak.enemies[0].hp = 1;
    const { after, undoable } = tryPlay(weak, 'h0');
    expect(after.phase).toBe('won');
    expect(undoable).toBe(false);
  });

  it('replaying an undone play gives the identical fight', () => {
    const s = fight(['shard-strike', 'ward-sigil', 'shard-strike']);
    const first = tryPlay(s, 'h0');
    expect(first.undoable).toBe(true);
    // Undo (back to `s`), play something else, then the first card after all.
    const other = step(s, playCard('h1'), CONTENT).state;
    const again = step(s, playCard('h0'), CONTENT).state;
    expect(again).toEqual(first.after);
    expect(other).not.toEqual(first.after);
    // And the turn then ends the same way either time.
    expect(step(again, { type: 'endTurn' }, CONTENT).state).toEqual(step(first.after, { type: 'endTurn' }, CONTENT).state);
  });
});
