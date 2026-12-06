import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../data';
import { describeCard } from '../text/describe';
import { createCombat, step } from '../combat/combat';
import { ETCHINGS, etchOffers, etchable, etchedVariants } from './etch';
import { createRun, stepRun } from './run';
import type { RunState } from '../types';

const card = (id: string) => CONTENT.cards[id];
const base = Object.values(CONTENT.cards).filter((c) => !c.baseId);

/** A loop standing in a Shrine. */
function atShrine(seed = 'etch'): RunState {
  const r = createRun({ seed, classId: 'relic-breaker' }, CONTENT);
  const shrine = Object.values(r.map.nodes).find((n) => n.type === 'shrine')!;
  return { ...r, phase: 'node', node: { kind: 'shrine', nodeId: shrine.id } };
}

describe('etchings', () => {
  it('each etching changes what it says, and nothing else', () => {
    expect(card('shard-strike~keen')).toMatchObject({ baseId: 'shard-strike', etch: 'keen', cost: 1, name: 'Shard Strike +' });
    // 6 → 8 (at least +2); a big hit grows by a quarter.
    expect(describeCard(card('shard-strike~keen'))).toBe('Deal 8.');
    expect(describeCard(card('shatter-lens~keen'))).toContain('Deal 15');
    expect(describeCard(card('ward-sigil~warded'))).toBe('Gain 7 Ward.');
    // Many hits: +1 a hit.
    expect(describeCard(card('twin-shards~keen'))).toContain('Deal 5 ×2');
    expect(card('glyph-wall~swift').cost).toBe(card('glyph-wall').cost - 1);
    expect(card('flicker~echoing')).toBeUndefined(); // it already Echoes
    expect(card('shard-strike~echoing').echo).toBe(true);
    // Deep: one more of a status put on a foe, never on yourself.
    expect(describeCard(card('serrate~deep'))).toContain('4 Bleed');
  });

  it('only fits where it makes sense', () => {
    const fits = (id: string) => ETCHINGS.filter((e) => e.fits(card(id))).map((e) => e.id);
    expect(fits('shard-strike')).toEqual(['keen', 'echoing']);
    expect(fits('ward-sigil')).toEqual(['warded', 'echoing']);
    expect(fits('glyph-wall')).toContain('swift');
    expect(fits('shard-strike')).not.toContain('swift');
    // Curses, junk and generated cards can't be etched.
    expect(etchable(card('gnawing-static'))).toBe(false);
    expect(etchable(card('smoke'))).toBe(false);
    expect(etchable(card('twin-shards~lent'))).toBe(false);
    expect(etchable(card('shard-strike~keen'))).toBe(false);
    expect(etchedVariants(card('shard-strike~keen'))).toEqual([]);
  });

  it('a card with hand-written text never gets an etching that changes its numbers', () => {
    for (const c of base.filter((c) => c.text)) {
      for (const v of etchedVariants(c)) expect(['swift', 'lasting', 'echoing'], `${c.id}: ${v.etch}`).toContain(v.etch);
    }
  });

  it('every etched card is registered, differs from its card, and still has rules text', () => {
    let count = 0;
    for (const c of base) {
      for (const v of etchedVariants(c)) {
        count++;
        expect(CONTENT.cards[v.id], v.id).toEqual(v);
        expect(describeCard(v) + v.cost, v.id).not.toBe(describeCard(c) + c.cost);
        expect(describeCard(v).length, v.id).toBeGreaterThan(0);
      }
    }
    expect(count).toBeGreaterThan(300);
    // Every Warden's starting deck can be etched somewhere.
    for (const cls of Object.values(CONTENT.classes)) expect(cls.starterDeck.some((id) => etchedVariants(card(id)).length > 0), cls.id).toBe(true);
  });

  it('a Shrine offers up to two etchings for a card, and the offer never re-rolls', () => {
    const r = atShrine();
    for (let i = 0; i < r.deck.length; i++) {
      const offers = etchOffers(r, i, CONTENT);
      expect(offers.length).toBeGreaterThanOrEqual(1);
      expect(offers.length).toBeLessThanOrEqual(2);
      expect(new Set(offers).size).toBe(offers.length);
      for (const id of offers) expect(card(id).baseId).toBe(r.deck[i]);
      expect(etchOffers(structuredClone(r), i, CONTENT)).toEqual(offers);
    }
    // Not on the map, and not for a card already etched.
    expect(etchOffers({ ...r, phase: 'map', node: null }, 0, CONTENT)).toEqual([]);
    expect(etchOffers({ ...r, deck: ['shard-strike~keen'] }, 0, CONTENT)).toEqual([]);
  });

  it('etching replaces that one card, uses up the Shrine, and refuses anything not offered', () => {
    const r = atShrine();
    const [offer] = etchOffers(r, 0, CONTENT);
    expect(stepRun(r, { type: 'shrineEtch', deckIndex: 0, etchedId: 'eat-the-sky~keen' }, CONTENT).error).toBeDefined();
    const after = stepRun(r, { type: 'shrineEtch', deckIndex: 0, etchedId: offer }, CONTENT).run;
    expect(after.deck[0]).toBe(offer);
    expect(after.deck.slice(1)).toEqual(r.deck.slice(1));
    expect(after.phase).toBe('map');
    expect(after.stats.cardsEtched).toBe(1);
  });

  it('an etched card fights with its new numbers', () => {
    const s = createCombat({ seed: 'e', deck: Array(10).fill('shard-strike~keen'), hp: 70, maxHp: 70, relics: [], encounterId: 'lone-sentinel' }, CONTENT).state;
    const hp = s.enemies[0].hp;
    const after = step(s, { type: 'playCard', uid: s.piles.hand[0].uid, targetId: 'e0' }, CONTENT).state;
    expect(hp - after.enemies[0].hp).toBe(8);
  });
});
