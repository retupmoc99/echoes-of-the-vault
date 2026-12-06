/**
 * Balance report: plays many loops with the bot and prints win rates.
 *
 *   npm run sim                 (300 loops per class)
 *   SIM_RUNS=1000 npm run sim
 *   SIM_STAGE=3 npm run sim     (play at an Awakening stage)
 *   SIM_KITS=1 npm run sim      (every starting kit, not just each class's first)
 *   SIM_OMENS=1 npm run sim     (each class's first kit under every Daily Omen)
 *   SIM_DESCEND=1 npm run sim   (the Deeper Vault: the bot always Descends after the boss)
 *   SIM_RESEARCH=0              (no research cards, like a new player; default: all of them)
 *   SIM_CLASS=pilgrim           (only this Warden)
 *   SIM_BOSS=patient-lock       (force floor 1's boss; default: the Grieving Lock)
 *   SIM_ETCH=0                  (the bot never etches cards at Shrines)
 *   SIM_ETCH_HP=0.6             (the bot etches before resting when at or above this share of HP; default 0.8)
 *   SIM_GIFT=1|2|3              (every loop opens on the parting gift; the bot takes option 1, 2 or 3)
 *   SIM_LESSON=twin-shards      (every loop starts with this card in its lent form, as an Echo's lesson)
 *   SIM_PICK=rarest|none        (card drafting: the old rarest-first bot, or no reward cards)
 *
 * Runs under Vitest (it already compiles TypeScript), but it is not a test:
 * it never fails, and `npm test` skips it (only *.test.ts files run there).
 * Loops use the full card pool (all research done), like a mid-game player.
 */
import { it } from 'vitest';
import { CONTENT } from '../data';
import { createRun, lentId, stepRun, type ChorusMember, type RunState } from '../engine';
import { BALANCE } from '../data/balance';
import { nextBotAction, setBotDescends, setBotEtchHp, setBotEtches, setBotGift, setBotPicks, type PickMode } from './bot';

// (The app's tsconfig has no Node types, so reach process through globalThis.)
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUNS = Number(env.SIM_RUNS ?? 300);
/** Awakening stage to play at (SIM_STAGE=3 npm run sim). */
const STAGE = Number(env.SIM_STAGE ?? 0);
/** Play every kit (SIM_KITS=1 npm run sim); otherwise each class's first kit. */
const ALL_KITS = Boolean(env.SIM_KITS);
/** Play under every Daily Descent Omen (SIM_OMENS=1 npm run sim). */
const ALL_OMENS = Boolean(env.SIM_OMENS);
/** Always take the Descend door (SIM_DESCEND=1 npm run sim). */
const DESCEND = Boolean(env.SIM_DESCEND);
setBotDescends(DESCEND);
setBotPicks((env.SIM_PICK as PickMode | undefined) ?? 'draft');
if (env.SIM_GIFT) setBotGift(Number(env.SIM_GIFT) - 1);
if (env.SIM_ETCH === '0') setBotEtches(false);
if (env.SIM_ETCH_HP) setBotEtchHp(Number(env.SIM_ETCH_HP));

const SIM_CHORUS: ChorusMember[] = Object.values(CONTENT.classes).map((c, i) => ({
  echoId: `sim-echo-${i}`,
  name: `Sim Echo ${i}`,
  traitId: 'faded',
  deck: c.starterDeck,
  maxHp: Math.min(BALANCE.allies.maxHp, BALANCE.allies.baseHp + 4 * BALANCE.allies.hpPerDepth),
  stability: 100,
  calls: 0,
  falls: 0,
}));

interface Outcome {
  won: boolean;
  shift: string;
  /** Row where the loop ended (the boss row = map.rows). */
  depth: number;
  diedAt: string;
  turns: number;
  fights: number;
  corruption: number;
  deck: string[];
  /** Floor the loop ended on. */
  floor: number;
  /** HP fraction on entering the floor-1 boss fight (undefined if never reached). */
  bossHp?: number;
  /** Turns the floor-1 boss fight lasted. */
  bossTurns?: number;
  /** Boss HP fraction left when the loop ended in its fight. */
  bossLeft?: number;
  /** The same, for floor 2's boss. */
  boss2Hp?: number;
  boss2Turns?: number;
  boss2Left?: number;
  /** HP fraction on reaching floor 2 (after the stairs heal). */
  f2Hp?: number;
}

function playLoop(classId: string, kitId: string, seed: string, omenId?: string): Outcome {
  const cls = CONTENT.classes[classId];
  // The Echo-Caller needs Echoes to Call: three mid-depth ones, carrying each Warden's starting deck.
  const chorus = classId === 'echo-caller' ? SIM_CHORUS : undefined;
  let r: RunState = createRun({ seed, classId, kitId, unlockedCards: env.SIM_RESEARCH === '0' ? [] : cls.lockedCards, awakeningStage: STAGE, chorus, omenId, options: { stairs: DESCEND }, gift: Boolean(env.SIM_GIFT), bossEncounterId: env.SIM_BOSS, variedBosses: env.SIM_BOSS === 'any', extraCards: env.SIM_LESSON ? [lentId(env.SIM_LESSON, CONTENT)] : [] }, CONTENT);
  let bossHp: number | undefined;
  let bossTurns: number | undefined;
  let bossLeft: number | undefined;
  let boss2Hp: number | undefined;
  let boss2Turns: number | undefined;
  let boss2Left: number | undefined;
  let f2Hp: number | undefined;
  for (let i = 0; i < 20000 && r.phase !== 'ended'; i++) {
    const res = stepRun(r, nextBotAction(r, CONTENT), CONTENT);
    if (res.error) throw new Error(`${seed}: bot made an illegal move: ${res.error}`);
    r = res.run;
    const c = r.combat;
    if (r.floor > 1 && f2Hp === undefined) f2Hp = r.hp / r.maxHp;
    const atBoss2 = r.floor > 1 && r.node?.kind === 'combat' && c?.enemies.some((e) => CONTENT.enemies[e.defId]?.tier === 'boss');
    if (atBoss2 && c) {
      if (boss2Hp === undefined) boss2Hp = r.hp / r.maxHp;
      boss2Turns = c.turn;
      const boss = c.enemies.find((e) => CONTENT.enemies[e.defId]?.tier === 'boss')!;
      boss2Left = Math.max(0, boss.hp) / boss.maxHp;
    }
    const atBoss = r.floor === 1 && r.node?.kind === 'combat' && c?.enemies.some((e) => CONTENT.enemies[e.defId]?.tier === 'boss');
    if (atBoss && c) {
      if (bossHp === undefined) bossHp = r.hp / r.maxHp;
      bossTurns = c.turn;
      const boss = c.enemies.find((e) => CONTENT.enemies[e.defId]?.tier === 'boss')!;
      bossLeft = Math.max(0, boss.hp) / boss.maxHp;
    }
  }
  if (r.phase !== 'ended') throw new Error(`${seed}: loop never ended`);
  const last = r.visited.at(-1);
  const lastNode = last ? r.map.nodes[last] : undefined;
  return {
    won: r.result === 'victory',
    shift: r.vaultShiftId,
    depth: lastNode?.row ?? 0,
    diedAt: r.result === 'victory' ? '-' : (lastNode?.type ?? '?'),
    turns: r.stats.turns,
    fights: r.stats.fightsWon + (r.result === 'victory' ? 0 : 1),
    corruption: r.stats.peakCorruption,
    deck: r.deck,
    floor: r.floor,
    bossHp,
    bossTurns,
    bossLeft,
    boss2Hp,
    boss2Turns,
    boss2Left,
    f2Hp,
  };
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(0)}%` : '-');

function report(classId: string, kitId: string, outcomes: Outcome[], omenId?: string): string {
  const n = outcomes.length;
  const wins = outcomes.filter((o) => o.won).length;
  const reachedBoss = outcomes.filter((o) => o.won || o.diedAt === 'boss').length;
  const lines = [
    `\n=== ${CONTENT.classes[classId].name} (${CONTENT.classes[classId].kits.find((k) => k.id === kitId)?.name})${omenId ? ` · Omen: ${CONTENT.omens?.[omenId]?.name}` : ''}: ${n} loops, Awakening stage ${STAGE} ===`,
    `Won ${pct(wins, n)} | reached the boss ${pct(reachedBoss, n)} | beat it when reached ${pct(wins, reachedBoss)}`,
    ...(DESCEND
      ? [`Floor 2: reached ${pct(outcomes.filter((o) => o.floor > 1).length, n)} | escaped it ${pct(outcomes.filter((o) => o.floor > 1 && o.won).length, outcomes.filter((o) => o.floor > 1).length)} of those`]
      : []),
    ...(DESCEND
      ? [(() => {
          const f2 = outcomes.filter((o) => o.floor > 1);
          const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
          const dead: Record<string, number> = {};
          for (const o of f2) if (!o.won) dead[o.diedAt] = (dead[o.diedAt] ?? 0) + 1;
          const at = f2.filter((o) => o.boss2Hp !== undefined);
          const lost = at.filter((o) => !o.won && o.diedAt === 'boss');
          return `Floor 2: HP on arrival ${(avg(f2.map((o) => o.f2Hp ?? 0)) * 100).toFixed(0)}% | deaths ${Object.entries(dead).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, f2.length)}`).join(', ')} | boss: HP going in ${(avg(at.map((o) => o.boss2Hp!)) * 100).toFixed(0)}%, ${avg(at.map((o) => o.boss2Turns!)).toFixed(1)} turns, ${(avg(lost.map((o) => o.boss2Left!)) * 100).toFixed(0)}% left when lost`;
        })()]
      : []),
    (() => {
      const at = outcomes.filter((o) => o.bossHp !== undefined);
      const lost = at.filter((o) => !o.won && o.diedAt === 'boss');
      const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
      return `Boss: HP going in ${(avg(at.map((o) => o.bossHp!)) * 100).toFixed(0)}% | fight lasts ${avg(at.map((o) => o.bossTurns!)).toFixed(1)} turns | when lost, it had ${(avg(lost.map((o) => o.bossLeft!)) * 100).toFixed(0)}% HP left`;
    })(),
    `Turns per fight ${(outcomes.reduce((s, o) => s + o.turns, 0) / Math.max(1, outcomes.reduce((s, o) => s + o.fights, 0))).toFixed(1)} | avg peak Corruption ${(outcomes.reduce((s, o) => s + o.corruption, 0) / n).toFixed(1)} | final deck ${(outcomes.reduce((s, o) => s + o.deck.length, 0) / n).toFixed(1)} cards | etched ${(outcomes.reduce((s, o) => s + o.deck.filter((id) => CONTENT.cards[id]?.etch).length, 0) / n).toFixed(2)} per loop`,
  ];
  const deaths: Record<string, number> = {};
  for (const o of outcomes) if (!o.won) deaths[o.diedAt] = (deaths[o.diedAt] ?? 0) + 1;
  lines.push('Deaths by node: ' + Object.entries(deaths).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, n)}`).join(', '));
  const byRow: number[] = [];
  for (const o of outcomes) if (!o.won) byRow[o.depth] = (byRow[o.depth] ?? 0) + 1;
  lines.push('Deaths by row:  ' + [...byRow.keys()].map((i) => `${i}:${byRow[i] ?? 0}`).join(' '));
  const shifts: Record<string, Outcome[]> = {};
  for (const o of outcomes) (shifts[o.shift] ??= []).push(o);
  lines.push('By Vault Shift: ' + Object.entries(shifts).map(([s, os]) => `${CONTENT.vaultShifts[s].name} ${pct(os.filter((o) => o.won).length, os.length)} (${os.length})`).join(', '));
  // Cards most and least linked to winning (non-starter cards in the final deck, 40+ loops).
  const cardStats: Record<string, { n: number; w: number }> = {};
  for (const o of outcomes) {
    for (const id of new Set(o.deck)) {
      const def = CONTENT.cards[id];
      if (def.rarity === 'starter' || def.type === 'curse') continue;
      const c = (cardStats[id] ??= { n: 0, w: 0 });
      c.n++;
      if (o.won) c.w++;
    }
  }
  const ranked = Object.entries(cardStats)
    .filter(([, c]) => c.n >= 40)
    .sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n);
  const fmt = ([id, c]: [string, { n: number; w: number }]) => `${CONTENT.cards[id].name} ${pct(c.w, c.n)}`;
  lines.push('Win rate with card, top:    ' + ranked.slice(0, 5).map(fmt).join(', '));
  lines.push('Win rate with card, bottom: ' + ranked.slice(-5).map(fmt).join(', '));
  return lines.join('\n');
}

it('balance report', () => {
  const out: string[] = [];
  if (ALL_OMENS) {
    for (const omenId of Object.keys(CONTENT.omens ?? {})) {
      for (const [classId, cls] of Object.entries(CONTENT.classes).filter(([id]) => !env.SIM_CLASS || id === env.SIM_CLASS)) {
        const outcomes = Array.from({ length: RUNS }, (_, i) => playLoop(classId, cls.kits[0].id, `sim-${classId}-${i}`, omenId));
        out.push(report(classId, cls.kits[0].id, outcomes, omenId));
      }
    }
    console.log(out.join('\n'));
    return;
  }
  for (const [classId, cls] of Object.entries(CONTENT.classes).filter(([id]) => !env.SIM_CLASS || id === env.SIM_CLASS)) {
    for (const kit of ALL_KITS ? cls.kits : cls.kits.slice(0, 1)) {
      // Same seeds for every kit of a class, so kits are compared on the same maps.
      const outcomes = Array.from({ length: RUNS }, (_, i) => playLoop(classId, kit.id, `sim-${classId}-${i}`));
      out.push(report(classId, kit.id, outcomes));
    }
  }
  console.log(out.join('\n'));
}, 600_000);
