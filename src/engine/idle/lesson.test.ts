import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../data';
import { BALANCE } from '../../data/balance';
import { createRun, stepRun } from '../run/run';
import { newSave, type SaveData } from '../save/save';
import type { Echo } from '../idleTypes';
import { GIFT_EVENT, giftDue, teachable, teachableCards } from './lesson';
import { closeLoop, nextRunPreview, prepareNextLoop, startLoop } from './loop';
import { outpostStep } from './outpost';

const card = (id: string) => CONTENT.cards[id];

function echo(over: Partial<Echo> = {}): Echo {
  return {
    id: 'e1',
    name: 'Veyra',
    traitId: 'faded',
    deckSnapshot: ['shard-strike', 'twin-shards', 'long-stride', 'eat-the-sky', 'gnawing-static'],
    origin: { classId: 'relic-breaker', loop: 1, result: 'death', depth: 4, peakCorruption: 0, vaultShiftId: 'drowned-halls' },
    stability: 60,
    maxStability: 60,
    task: null,
    createdAt: 0,
    ...over,
  };
}

/** Play a loop to its end by abandoning or not, and close it. */
function endLoop(save: SaveData, how: 'die' | 'abandon'): SaveData {
  let s = startLoop(save, CONTENT);
  const run = structuredClone(s.run!);
  if (how === 'abandon') s = { ...s, run: stepRun(run, { type: 'abandon' }, CONTENT).run };
  else s = { ...s, run: { ...run, phase: 'ended', result: 'death' } };
  return closeLoop(s, CONTENT, 1000);
}

describe('the parting gift', () => {
  it('opens the loop after a death, and never after an abandoned loop or on a fresh save', () => {
    const fresh = prepareNextLoop(newSave(0), CONTENT);
    expect(giftDue(fresh)).toBe(false);
    expect(nextRunPreview(fresh, CONTENT)!.phase).toBe('map');

    const died = endLoop(fresh, 'die');
    expect(giftDue(died)).toBe(true);
    const run = startLoop(died, CONTENT).run!;
    expect(run.phase).toBe('node');
    expect(run.node).toMatchObject({ kind: 'event', eventId: GIFT_EVENT });

    expect(giftDue(endLoop(fresh, 'abandon'))).toBe(false);
  });

  it('each choice works, and then the map opens as usual', () => {
    const base = createRun({ seed: 'gift', classId: 'relic-breaker', gift: true }, CONTENT);
    const plain = createRun({ seed: 'gift', classId: 'relic-breaker' }, CONTENT);
    // The gift never changes the map.
    expect(base.map).toEqual(plain.map);

    const hp = stepRun(base, { type: 'chooseOption', index: 0 }, CONTENT).run;
    expect(hp.maxHp).toBe(plain.maxHp + 4);
    expect(hp.hp).toBe(hp.maxHp);

    const relic = stepRun(base, { type: 'chooseOption', index: 1 }, CONTENT).run;
    expect(relic.relics).toHaveLength(plain.relics.length + 1);
    // Never a tainted relic: a gift doesn't corrupt.
    expect(CONTENT.relics[relic.relics.at(-1)!].corruption ?? 0).toBe(0);
    expect(relic.corruption).toBe(plain.corruption);
    expect(relic.maxHp).toBe(plain.maxHp - 4);
    expect(relic.hp).toBe(relic.maxHp);

    let cut = stepRun(base, { type: 'chooseOption', index: 2 }, CONTENT).run;
    // Leaving waits for the card to be chosen.
    expect(stepRun(cut, { type: 'leave' }, CONTENT).error).toBeDefined();
    cut = stepRun(cut, { type: 'removeCard', deckIndex: 0 }, CONTENT).run;
    expect(cut.deck).toHaveLength(plain.deck.length - 1);

    const onMap = stepRun(hp, { type: 'leave' }, CONTENT).run;
    expect(onMap.phase).toBe('map');
    expect(onMap.visited).toEqual([]);
  });

  it('is never rolled as a map event', () => {
    for (let i = 0; i < 40; i++) {
      let r = createRun({ seed: `ev${i}`, classId: 'relic-breaker' }, CONTENT);
      const eventNode = Object.values(r.map.nodes).find((n) => n.type === 'event')!;
      r = { ...r, position: null, map: { ...r.map, startIds: [eventNode.id] } };
      const next = stepRun(r, { type: 'chooseNode', nodeId: eventNode.id }, CONTENT).run;
      expect(next.node).not.toMatchObject({ eventId: GIFT_EVENT });
    }
  });
});

describe("an Echo's lesson", () => {
  it('teaches commons and uncommons; across Wardens only cards that need no Warden resource', () => {
    // Its own Warden's cards.
    expect(teachable(card('twin-shards'), 'relic-breaker', CONTENT)).toBe(true);
    // Never starters, rares or curses.
    expect(teachable(card('shard-strike'), 'relic-breaker', CONTENT)).toBe(false);
    expect(teachable(card('eat-the-sky'), 'sin-eater', CONTENT)).toBe(false);
    expect(teachable(card('gnawing-static'), 'sin-eater', CONTENT)).toBe(false);
    // Long Stride needs Miles: fine for a Pilgrim, not for anyone else.
    expect(teachable(card('walking-stick'), 'pilgrim', CONTENT)).toBe(true);
    expect(teachable(card('walking-stick'), 'relic-breaker', CONTENT)).toBe(false);
    // So do Toll and Aspect cards.
    expect(teachable(card('hired-steel'), 'relic-breaker', CONTENT)).toBe(false);
    expect(teachable(card('undertow'), 'relic-breaker', CONTENT)).toBe(false);
    // Fracture, Drowse and Devour are rules of the fight: they cross over.
    expect(teachable(card('twin-shards'), 'pilgrim', CONTENT)).toBe(true);
    expect(teachable(card('heavy-eyelids'), 'pilgrim', CONTENT)).toBe(true);
    expect(teachable(card('gnash'), 'pilgrim', CONTENT)).toBe(true);
    expect(teachableCards(echo(), 'pilgrim', CONTENT)).toEqual(['twin-shards']);
  });

  it('most Wardens have cards another Warden can learn; three are built on their own resource', () => {
    const count = (classId: string) => {
      const other = classId === 'relic-breaker' ? 'hour-thief' : 'relic-breaker';
      return CONTENT.classes[classId].cardPool.filter((id) => teachable(card(id), other, CONTENT)).length;
    };
    for (const id of ['relic-breaker', 'hour-thief', 'somnant', 'sin-eater', 'mirrorborn']) expect(count(id), id).toBeGreaterThanOrEqual(10);
    expect(count('echo-caller')).toBeGreaterThanOrEqual(2);
    // Every Shiftwright, Pilgrim and Tollkeeper card leans on Aspects, Miles or Toll: they teach only their own.
    for (const id of ['shiftwright', 'pilgrim', 'tollkeeper']) expect(count(id), id).toBe(0);
  });

  it('adds the card to the next loop, charges the Echo, and is spent', () => {
    let s: SaveData = { ...prepareNextLoop(newSave(0), CONTENT), echoes: [echo()] };
    const taught = outpostStep(s, { type: 'teach', echoId: 'e1', cardId: 'twin-shards' }, 0, CONTENT);
    expect(taught.error).toBeUndefined();
    s = taught.save;
    expect(s.outpost.lesson).toEqual({ echoId: 'e1', cardId: 'twin-shards' });
    // The preview is still exactly the loop that starts.
    const preview = nextRunPreview(s, CONTENT)!;
    const started = startLoop(s, CONTENT);
    expect(started.run).toEqual(preview);
    // It arrives as a fading memory: the same card with Fade, and no Echo.
    expect(started.run!.deck.at(-1)).toBe('twin-shards~lent');
    expect(card('twin-shards~lent')).toMatchObject({ baseId: 'twin-shards', lent: true, fade: true, effects: card('twin-shards').effects });
    expect(card('flicker').echo).toBe(true);
    expect(card('flicker~lent').echo).toBeUndefined();
    // Rares and starters have no lent form.
    expect(card('eat-the-sky~lent')).toBeUndefined();
    expect(card('shard-strike~lent')).toBeUndefined();
    // An Echo that was lent a card can pass it on, as the card it came from.
    expect(teachableCards(echo({ deckSnapshot: ['twin-shards~lent'] }), 'pilgrim', CONTENT)).toEqual(['twin-shards']);
    expect(started.echoes[0].stability).toBe(60 - BALANCE.lesson.stabilityCost);
    expect(started.outpost.lesson).toBeUndefined();
  });

  it('refuses a card the Echo never had, an unteachable card, and an Echo too faint', () => {
    const s: SaveData = { ...prepareNextLoop(newSave(0), CONTENT), echoes: [echo(), echo({ id: 'e2', stability: BALANCE.lesson.stabilityCost })] };
    const teach = (echoId: string, cardId: string) => outpostStep(s, { type: 'teach', echoId, cardId }, 0, CONTENT).error;
    expect(teach('e1', 'bulwark-slam')).toBeDefined();
    expect(teach('e1', 'eat-the-sky')).toBeDefined();
    expect(teach('e2', 'twin-shards')).toBeDefined();
    expect(teach('gone', 'twin-shards')).toBeDefined();
  });

  it('a lesson whose Echo is gone, or that no longer fits the Warden, is quietly dropped', () => {
    let s: SaveData = { ...prepareNextLoop(newSave(0), CONTENT), echoes: [echo()] };
    s = outpostStep(s, { type: 'teach', echoId: 'e1', cardId: 'twin-shards' }, 0, CONTENT).save;
    const released = outpostStep(s, { type: 'releaseEcho', echoId: 'e1' }, 0, CONTENT).save;
    expect(startLoop(released, CONTENT).run!.deck).not.toContain('twin-shards~lent');
    // Cleared by hand.
    expect(outpostStep(s, { type: 'teach', echoId: 'e1', cardId: null }, 0, CONTENT).save.outpost.lesson).toBeUndefined();
  });
});
