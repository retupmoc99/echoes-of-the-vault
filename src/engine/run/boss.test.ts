import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../data';
import { BALANCE } from '../../data/balance';
import { newSave, type SaveData } from '../save/save';
import { nextRunPreview, prepareNextLoop, startLoop } from '../idle/loop';
import { scoutInfo } from '../idle/outpost';
import { createCombat, step } from '../combat/combat';
import { bossEncounter, createRun, stepRun } from './run';
import type { RunState } from '../types';

const LOCKS = ['grieving-lock', 'patient-lock', 'choked-lock'];
const run = (seed: string, over = {}) => createRun({ seed, classId: 'relic-breaker', ...over }, CONTENT);

/** Jump to the boss chamber and start its fight. */
function atBoss(r: RunState): RunState {
  const before = r.map.nodes[r.map.bossId];
  const feeder = Object.values(r.map.nodes).find((n) => n.next.includes(before.id))!;
  return stepRun({ ...r, position: feeder.id }, { type: 'chooseNode', nodeId: before.id }, CONTENT).run;
}

describe("floor 1's boss", () => {
  it('is the Grieving Lock unless bosses vary; then any Lock, fixed by the seed', () => {
    for (let i = 0; i < 20; i++) expect(run(`s${i}`).bossEncounterId).toBe('grieving-lock');
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const id = run(`s${i}`, { variedBosses: true }).bossEncounterId!;
      expect(LOCKS).toContain(id);
      expect(run(`s${i}`, { variedBosses: true }).bossEncounterId).toBe(id);
      seen.add(id);
    }
    expect([...seen].sort()).toEqual([...LOCKS].sort());
  });

  it('choosing the boss changes nothing else about the loop', () => {
    const plain = run('same');
    const varied = run('same', { variedBosses: true });
    expect(varied.map).toEqual(plain.map);
    expect(varied.rng).toEqual(plain.rng);
    expect(varied.vaultShiftId).toBe(plain.vaultShiftId);
  });

  it('the fight in the boss chamber is the boss the loop rolled', () => {
    for (const id of LOCKS) {
      const fought = atBoss(run('fight', { bossEncounterId: id }));
      expect(fought.node).toMatchObject({ kind: 'combat', encounterId: id });
      expect(fought.combat!.enemies[0].defId).toBe(id);
    }
  });

  it('a loop begun before bosses varied keeps the Grieving Lock', () => {
    const old = run('old', { variedBosses: true, bossEncounterId: 'choked-lock' });
    delete old.bossEncounterId;
    expect(bossEncounter(old, CONTENT)!.id).toBe('grieving-lock');
    expect(atBoss(old).node).toMatchObject({ encounterId: 'grieving-lock' });
  });

  it('at Awakening stage 5 the Sleeper takes the chamber, whatever was asked for', () => {
    const awake = run('awake', { awakeningStage: 5, variedBosses: true, bossEncounterId: 'patient-lock' });
    expect(awake.bossEncounterId).toBe('the-sleeper');
    expect(atBoss(awake).node).toMatchObject({ encounterId: 'the-sleeper' });
  });

  it('the first loops meet the Grieving Lock; later loops vary, and the Scout names the boss', () => {
    const fresh = prepareNextLoop(newSave(0), CONTENT);
    expect(nextRunPreview(fresh, CONTENT)!.bossEncounterId).toBe('grieving-lock');
    const names = new Set<string>();
    for (let created = 1; created <= 40; created++) {
      let s: SaveData = newSave(created * 7919);
      s = prepareNextLoop({ ...s, meta: { ...s.meta, loops: BALANCE.bosses.variedFromLoop }, outpost: { ...s.outpost, scouting: BALANCE.idle.scoutShiftHours } }, CONTENT);
      const info = scoutInfo(s, CONTENT);
      // The scouted boss is the boss of the loop that starts.
      expect(CONTENT.encounters[startLoop(s, CONTENT).run!.bossEncounterId!].enemies[0]).toBe(info.bossEnemyId);
      names.add(info.bossEnemyId!);
    }
    expect(names.size).toBe(3);
    // Nothing is named until the Shift is read.
    expect(scoutInfo(fresh, CONTENT).bossEnemyId).toBeUndefined();
  });
});

describe('the new Locks', () => {
  it('the Patient Lock opens with a blow two turns out, and intent-reading cards see half of it the turn before it lands', () => {
    let s = createCombat({ seed: 'p', deck: Array(10).fill('ward-sigil'), hp: 70, maxHp: 70, relics: [], encounterId: 'patient-lock' }, CONTENT).state;
    // Its first move queues the Counted Blow; a Tick follows.
    s = step(s, { type: 'endTurn' }, CONTENT).state;
    expect(s.timeline.find((t) => t.sourceId === 'e0')!.turnsLeft).toBe(2);
    s = step(s, { type: 'endTurn' }, CONTENT).state;
    expect(s.timeline.find((t) => t.sourceId === 'e0')!.turnsLeft).toBe(1);
    // Now it shows Brace (no attack), but the blow (21) lands with it. Mimic's Guard reads half of it: 2 + half of 10.
    s.piles.hand = [{ uid: 'm', cardId: 'mimics-guard' }];
    s.resonance = 3;
    const guarded = step(s, { type: 'playCard', uid: 'm', targetId: 'e0' }, CONTENT).state;
    expect(guarded.player.ward).toBe(7);
    // Unblocked, the whole blow lands.
    const hp = s.player.hp;
    s.piles.hand = [];
    s = step(s, { type: 'endTurn' }, CONTENT).state;
    expect(hp - s.player.hp).toBe(21);
  });

  it('the Choked Lock fills your discard pile with Smoke', () => {
    let s = createCombat({ seed: 'c', deck: Array(10).fill('ward-sigil'), hp: 70, maxHp: 70, relics: [], encounterId: 'choked-lock' }, CONTENT).state;
    s = step(s, { type: 'endTurn' }, CONTENT).state;
    const smoke = [...s.piles.discard, ...s.piles.hand, ...s.piles.draw].filter((c) => c.cardId === 'smoke');
    expect(smoke).toHaveLength(2);
  });
});
