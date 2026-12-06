import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../data';
import { outpostStep } from '../idle/outpost';
import { newSave, resetSave } from './save';

describe('starting over', () => {
  it('wipes all progress, test unlocks included, but keeps device preferences', () => {
    let old = newSave(1_000);
    old = outpostStep(old, { type: 'testUnlockWardens' }, 2_000, CONTENT).save;
    old = {
      ...old,
      meta: { ...old.meta, loops: 12, victories: 4 },
      outpost: { ...old.outpost, shards: 900 },
      deeds: { ...old.deeds, deepEscapes: 2 },
      world: { ...old.world, awakening: { ...old.world.awakening, stage: 3, progress: 50 } },
      settings: { ...old.settings, sound: 0.2, music: 0, haptics: false, fast: true, hints: false, hintsSeen: ['a', 'b'] },
    };
    expect(old.outpost.unlocks.length).toBeGreaterThan(0);
    expect(old.settings.testMode).toBe(true);

    const fresh = resetSave(old, 5_000);
    const blank = newSave(5_000);
    expect({ ...fresh, settings: undefined }).toEqual({ ...blank, settings: undefined });
    expect(fresh.outpost.unlocks).toEqual([]);
    expect(fresh.settings).toEqual({ ...blank.settings, sound: 0.2, music: 0, haptics: false, fast: true });
    expect(fresh.settings.testMode).toBeUndefined();
    expect(fresh.settings.hints).toBe(true);
  });
});
