/**
 * The Outpost between loops: assign Echoes, spend Shards, prepare the descent.
 *
 * outpostStep(save, action, now) always counts idle time up to `now` first,
 * so changing an Echo's task never loses or double-counts progress.
 */
import { BALANCE } from '../../data/balance';
import type { Content, EchoTaskKind, IdleReport, MapNode } from '../types';
import type { SaveData } from '../save/save';
import { AWAKE, addAwakening, giveValue, lullCost } from './awakening';
import { advanceIdle, researchComplete } from './idle';
import { startDaily } from './daily';
import { requirementMet } from './deeds';
import { teachBlock, teachable } from './lesson';
import { bossEncounter } from '../run/run';
import { closeLoop, nextRunPreview, prepareNextLoop, ringShiftBell, startLoop } from './loop';

export type OutpostAction =
  | { type: 'assign'; echoId: string; task: EchoTaskKind | null }
  | { type: 'buy'; unlockId: string }
  | { type: 'keepPending'; replaceId?: string }
  | { type: 'releasePending' }
  | { type: 'releaseEcho'; echoId: string }
  /** An Echo's lesson: lend one card of its last deck to the next loop (null clears it). */
  | { type: 'teach'; echoId: string; cardId: string | null }
  | { type: 'selectClass'; classId: string }
  | { type: 'selectKit'; kitId: string }
  | { type: 'ringBell' }
  | { type: 'startLoop' }
  | { type: 'startDaily' }
  | { type: 'closeLoop' }
  /** Spend Shards to quiet the Sleeper (Awakening progress down). */
  | { type: 'lull' }
  /** Release an Echo into the Sleeper's dream (progress down by its stability). */
  | { type: 'giveEcho'; echoId: string }
  /** Test mode (hidden in Settings): build every Warden's and kit's Work for free. Never removes anything. */
  | { type: 'testUnlockWardens' };

export interface OutpostResult {
  save: SaveData;
  report: IdleReport;
  error?: string;
}

export function outpostStep(save: SaveData, action: OutpostAction, now: number, content: Content): OutpostResult {
  const ticked = advanceIdle(save, now, content);
  const result = apply(ticked.save, action, now, content);
  // On a refused action, still keep the idle progress that was counted.
  if (typeof result === 'string') return { save: ticked.save, report: ticked.report, error: result };
  return { save: result, report: ticked.report };
}

/** The Works test mode builds: every Warden's unlock and every kit's. */
export function testUnlockIds(content: Content): string[] {
  const ids = Object.values(content.classes).flatMap((c) => [c.unlock, ...c.kits.map((k) => k.unlock)]);
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

function apply(s: SaveData, action: OutpostAction, now: number, content: Content): SaveData | string {
  switch (action.type) {
    case 'assign': {
      const echo = s.echoes.find((e) => e.id === action.echoId);
      if (!echo) return 'That Echo is gone.';
      if (action.task === 'research' && researchComplete(s, content)) return 'There is nothing left to research.';
      const task = action.task ? { kind: action.task, startedAt: now } : null;
      return { ...s, echoes: s.echoes.map((e) => (e.id === echo.id ? { ...e, task } : e)) };
    }
    case 'testUnlockWardens': {
      const ids = testUnlockIds(content).filter((id) => !s.outpost.unlocks.includes(id));
      if (!ids.length) return 'Every Warden and kit is already unlocked.';
      return { ...s, outpost: { ...s.outpost, unlocks: [...s.outpost.unlocks, ...ids] }, settings: { ...s.settings, testMode: true } };
    }
    case 'buy': {
      const unlock = content.idle.unlocks.find((u) => u.id === action.unlockId);
      if (!unlock) return 'No such work.';
      if (s.outpost.unlocks.includes(unlock.id)) return 'Already built.';
      if (!requirementMet(s, unlock.requires, content)) return 'Not yet available.';
      if (Math.floor(s.outpost.shards) < unlock.cost) return 'Not enough Shards.';
      return { ...s, outpost: { ...s.outpost, shards: s.outpost.shards - unlock.cost, unlocks: [...s.outpost.unlocks, unlock.id] } };
    }
    case 'keepPending': {
      const pending = s.pendingEcho;
      if (!pending) return 'No Echo is waiting.';
      if (s.echoes.length < BALANCE.echoes.slots) return { ...s, echoes: [...s.echoes, pending], pendingEcho: null };
      if (!action.replaceId || !s.echoes.some((e) => e.id === action.replaceId)) return 'Choose an Echo to release.';
      return { ...s, echoes: s.echoes.map((e) => (e.id === action.replaceId ? pending : e)), pendingEcho: null };
    }
    case 'releasePending':
      return s.pendingEcho ? { ...s, pendingEcho: null } : 'No Echo is waiting.';
    case 'lull': {
      const a = s.world.awakening;
      if (a.stage >= AWAKE) return 'It is awake. It will not be lulled now.';
      if (a.progress <= 0) return 'The Sleeper is already still.';
      const cost = lullCost(a);
      if (Math.floor(s.outpost.shards) < cost) return 'Not enough Shards.';
      const lulled = addAwakening({ ...s, outpost: { ...s.outpost, shards: s.outpost.shards - cost } }, -BALANCE.awakening.lull.amount, content);
      // Each Lull at the same stage costs more; a new stage resets the price.
      const w = lulled.world.awakening;
      return w.stage === a.stage ? { ...lulled, world: { ...lulled.world, awakening: { ...w, lullsThisStage: a.lullsThisStage + 1 } } } : lulled;
    }
    case 'giveEcho': {
      const echo = s.echoes.find((e) => e.id === action.echoId);
      if (!echo) return 'That Echo is gone.';
      if (s.world.awakening.stage >= AWAKE) return 'It is awake. No gift will put it back to sleep.';
      if (s.world.awakening.progress <= 0) return 'The Sleeper is already still.';
      return addAwakening({ ...s, echoes: s.echoes.filter((e) => e.id !== echo.id) }, -giveValue(echo), content);
    }
    case 'releaseEcho':
      if (!s.echoes.some((e) => e.id === action.echoId)) return 'That Echo is gone.';
      return { ...s, echoes: s.echoes.filter((e) => e.id !== action.echoId) };
    case 'teach': {
      const { lesson: _old, ...rest } = s.outpost;
      if (action.cardId === null) return { ...s, outpost: rest };
      const echo = s.echoes.find((e) => e.id === action.echoId);
      if (!echo) return 'That Echo is gone.';
      const block = teachBlock(echo);
      if (block) return block;
      if (!echo.deckSnapshot.some((id) => (content.cards[id]?.baseId ?? id) === action.cardId)) return 'It never carried that card.';
      if (!teachable(content.cards[action.cardId], s.outpost.classId, content)) return 'That lesson cannot be passed on.';
      return { ...s, outpost: { ...rest, lesson: { echoId: echo.id, cardId: action.cardId } } };
    }
    case 'selectClass': {
      const cls = content.classes[action.classId];
      if (!cls) return 'No such Warden.';
      if (cls.unlock && !s.outpost.unlocks.includes(cls.unlock)) return 'That Warden is not yet yours.';
      // Each class has its own kits; switching picks its default kit.
      return { ...s, outpost: { ...s.outpost, classId: cls.id, kitId: cls.kits[0].id } };
    }
    case 'selectKit': {
      const kit = content.classes[s.outpost.classId].kits.find((k) => k.id === action.kitId);
      if (!kit) return 'No such kit.';
      if (kit.unlock && !s.outpost.unlocks.includes(kit.unlock)) return 'That kit is not yet yours.';
      return { ...s, outpost: { ...s.outpost, kitId: kit.id } };
    }
    case 'ringBell':
      return ringShiftBell(prepareNextLoop(s, content), content);
    case 'startLoop':
      if (s.run) return 'A loop is already running.';
      return startLoop(s, content);
    case 'startDaily':
      return startDaily(s, now, content);
    case 'closeLoop':
      if (s.run?.phase !== 'ended') return 'The loop has not ended.';
      return closeLoop(s, content, now);
  }
}

export interface ScoutInfo {
  scouting: number;
  shiftKnown: boolean;
  /** Revealed rows of the next map (empty until enough scouting). */
  rows: MapNode[][];
  /** The boss at the bottom of the next loop's first floor, once the Shift is known and bosses vary. */
  bossEnemyId?: string;
}

/** What Scouts have learned about the next loop. */
export function scoutInfo(save: SaveData, content: Content): ScoutInfo {
  const I = BALANCE.idle;
  const scouting = save.outpost.scouting;
  const shiftKnown = scouting >= I.scoutShiftHours;
  let rows: MapNode[][] = [];
  const preview = shiftKnown ? nextRunPreview(prepareNextLoop(save, content), content) : null;
  // Reading the Shift also shows which Lock waits below (from the loop bosses start to vary).
  const boss = preview && save.meta.loops >= BALANCE.bosses.variedFromLoop ? bossEncounter(preview, content) : undefined;
  if (scouting >= I.scoutMapHours) {
    if (preview) {
      for (const node of Object.values(preview.map.nodes)) {
        if (node.row < I.scoutMapRows) (rows[node.row] ??= []).push(node);
      }
      rows = rows.map((r) => r.sort((a, b) => a.col - b.col));
    }
  }
  return { scouting, shiftKnown, rows, ...(boss ? { bossEnemyId: boss.enemies[0] } : {}) };
}
