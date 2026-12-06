/**
 * A simple, deterministic bot for balance testing. It plays sensibly but not
 * brilliantly (a careful new player, roughly), so a human should do better.
 *
 * - Combat: blocks when enemies will hit harder than its Ward, otherwise
 *   plays its most expensive card; aims at the weakest enemy.
 * - Map: takes Shrines when hurt, Elites only when healthy.
 * - Rewards: drafts by value, archetype and deck needs, and skips weak
 *   offers (see draft.ts); never the tainted one (except the Sin-Eater).
 * - Shrines: rest when below 80% HP, otherwise cut a curse or a starter card.
 * - Events: the first option it can afford. Caches: the first clean relic.
 */
import type { CardDef, CombatAction, Content, RunAction, RunState } from '../engine';
import { cardValue, draftPick } from './draft';
import { GIFT_EVENT, etchOffers, canSearchShrine, cardCost, livingEnemies, needsTarget, optionAvailable, previewIntent, reachableNodes } from '../engine';

const RARITY_RANK: Record<string, number> = { curse: -1, starter: 0, common: 1, uncommon: 2, rare: 3 };

/** How the bot picks reward cards: draft (default), the old rarest-first, or none at all. */
export type PickMode = 'draft' | 'rarest' | 'none';
let pickMode: PickMode = 'draft';
/** Whether the bot uses the Shrine's Etch rite (SIM_ETCH=0 turns it off, to measure what Etchings are worth). */
let botEtches = true;
let etchAboveHp = 0.8;
export function setBotEtchHp(ratio: number): void {
  etchAboveHp = ratio;
}
export function setBotEtches(on: boolean): void {
  botEtches = on;
}

/** The etching worth most, by the drafter's value per Resonance. */
function bestEtch(r: RunState, content: Content): { deckIndex: number; etchedId: string; gain: number } | undefined {
  let best: { deckIndex: number; etchedId: string; gain: number } | undefined;
  r.deck.forEach((id, deckIndex) => {
    for (const etchedId of etchOffers(r, deckIndex, content)) {
      const gain = cardValue(content.cards[etchedId]) - cardValue(content.cards[id]);
      if (!best || gain > best.gain) best = { deckIndex, etchedId, gain };
    }
  });
  return best;
}

/** Which parting gift the bot takes (SIM_GIFT=1..3): max HP, a relic, or a removal. */
let giftChoice = 0;
export function setBotGift(index: number): void {
  giftChoice = index;
}

export function setBotPicks(mode: PickMode): void {
  pickMode = mode;
}

/** Whether the bot takes the Descend door. Set by the balance report. */
let botDescends = false;
export function setBotDescends(on: boolean): void {
  botDescends = on;
}

export function nextBotAction(r: RunState, content: Content): RunAction {
  if (r.phase === 'map') return { type: 'chooseNode', nodeId: chooseNode(r) };
  // The sim decides at the stairs (SIM_DESCEND=1 always descends).
  if (r.phase === 'stairs') return { type: botDescends ? 'descend' : 'escape' };
  const node = r.node!;
  const hpRatio = r.hp / r.maxHp;

  switch (node.kind) {
    case 'shrine': {
      if (r.options.shrinePurge && r.corruption >= 3) return { type: 'shrinePurge' };
      // Rest when hurt. With a good etching on offer the bot rests a little later (SIM_ETCH_HP sets how hurt).
      const etchFirst = botEtches && hpRatio >= etchAboveHp ? bestEtch(r, content) : undefined;
      if (etchFirst && etchFirst.gain >= 1.5) return { type: 'shrineEtch', deckIndex: etchFirst.deckIndex, etchedId: etchFirst.etchedId };
      if (hpRatio < 0.8) return { type: 'shrineRest' };
      const curse = r.deck.findIndex((id) => content.cards[id].type === 'curse');
      if (curse >= 0) return { type: 'shrineRemove', deckIndex: curse };
      // Etch the card that gains most, if the gain is real; else thin the deck.
      const etch = botEtches ? bestEtch(r, content) : undefined;
      if (etch && etch.gain >= 1.5) return { type: 'shrineEtch', deckIndex: etch.deckIndex, etchedId: etch.etchedId };
      const starter = r.deck.findIndex((id) => content.cards[id].rarity === 'starter' && content.cards[id].type === 'strike');
      if (starter >= 0 && r.deck.length > 8) return { type: 'shrineRemove', deckIndex: starter };
      if ((r.toll ?? 0) >= 4 && r.deck.length > 8 && starter >= 0) return { type: 'shrineTithe', deckIndex: starter };
      if (canSearchShrine(r)) return { type: 'shrineSearch' };
      return { type: 'shrineRest' };
    }
    case 'cache': {
      const clean = node.relicIds.findIndex((id) => !content.relics[id].corruption);
      return clean >= 0 ? { type: 'takeRelic', index: clean } : { type: 'leave' };
    }
    case 'reward': {
      if (node.relicId && !node.relicTaken) return { type: 'takeRelic' };
      if (node.cardTaken || !node.cards.length) return { type: 'leave' };
      if (pickMode === 'none') return { type: 'leave' };
      if (pickMode === 'draft') {
        // The Sin-Eater weighs the tainted offer too: it costs it a curse, which is food.
        const tainted = content.classes[r.classId]?.taintedGivesCurse ? (node.tainted ?? undefined) : undefined;
        const pick = draftPick(r, node.cards, content, tainted);
        return pick === -1 ? { type: 'leave' } : { type: 'pickCard', choice: pick };
      }
      if (r.classId === 'sin-eater' && node.tainted) return { type: 'pickCard', choice: 'tainted' };
      let best = 0;
      node.cards.forEach((id, i) => {
        if (RARITY_RANK[content.cards[id].rarity] > RARITY_RANK[content.cards[node.cards[best]].rarity]) best = i;
      });
      return { type: 'pickCard', choice: best };
    }
    case 'event': {
      if (node.toRemove) return { type: 'removeCard', deckIndex: worstCard(r, content) };
      if (node.resolved) return { type: 'leave' };
      const options = content.events[node.eventId].options;
      if (node.eventId === GIFT_EVENT) return { type: 'chooseOption', index: giftChoice };
      return { type: 'chooseOption', index: Math.max(0, options.findIndex((o) => optionAvailable(r, o))) };
    }
    case 'combat':
      // A finished fight waits for "leave" (or the loop ends on defeat).
      if (r.combat!.phase !== 'player') return { type: 'leave' };
      return { type: 'combat', action: combatAction(r, content) };
  }
}

/** The card the bot gives up first: a curse, then a starter strike, then a starter, then the first card. */
function worstCard(r: RunState, content: Content): number {
  const find = (test: (id: string) => boolean) => r.deck.findIndex(test);
  const curse = find((id) => content.cards[id].type === 'curse');
  if (curse >= 0) return curse;
  const strike = find((id) => content.cards[id].rarity === 'starter' && content.cards[id].type === 'strike');
  if (strike >= 0) return strike;
  return Math.max(0, find((id) => content.cards[id].rarity === 'starter'));
}

function chooseNode(r: RunState): string {
  const hpRatio = r.hp / r.maxHp;
  const score = (type: string): number => {
    if (type === 'shrine') return hpRatio < 0.55 ? 10 : 2;
    if (type === 'elite') return hpRatio > 0.7 ? 6 : -5;
    if (type === 'fight') return 5;
    if (type === 'cache') return 5;
    return 4; // event, boss
  };
  const options = reachableNodes(r.map, r.position);
  return options.reduce((a, b) => (score(r.map.nodes[b].type) > score(r.map.nodes[a].type) ? b : a));
}

function combatAction(r: RunState, content: Content): CombatAction {
  const c = r.combat!;
  // A runaway Paradox loop (Chorus of Moments with two Loop the Moments never runs dry): stop feeding it.
  if ((c.player.statuses.paradox ?? 0) >= 12) return { type: 'endTurn' };
  const enemies = livingEnemies(c);
  const intents = enemies.reduce((sum, e) => {
    const p = previewIntent(c, e, content);
    return sum + (p.damage ?? 0) * (p.hits ?? 1);
  }, 0);
  // Enemy dreams due when they next act land this enemy turn too (raw damage, roughly).
  const dreams = c.timeline
    .filter((t) => t.sourceId && t.turnsLeft === 1)
    .flatMap((t) => t.effects)
    .reduce((sum, e) => sum + (e.kind === 'damage' && typeof e.amount === 'number' ? e.amount * (e.hits ?? 1) : 0), 0);
  const incoming = intents + dreams;
  const playable = c.piles.hand
    .map((card) => ({ card, def: content.cards[card.cardId] as CardDef }))
    .filter(({ card, def }) => !def.unplayable && def.type !== 'curse' && cardCost(card, def, c.modifiers) <= c.resonance)
    .sort((a, b) => b.def.cost - a.def.cost);
  if (!playable.length) return { type: 'endTurn' };

  const wards = playable.filter(({ def }) => def.type === 'ward');
  const others = playable.filter(({ def }) => def.type !== 'ward');
  const needBlock = incoming > c.player.ward;
  const pick = (needBlock && wards[0]) || others[0] || wards[0];

  // Somnant: waking blows go to a sleeper; Drowse goes to the awake foe hitting hardest.
  const weakest = (list: typeof enemies) => list.reduce((x, y) => (y.hp < x.hp ? y : x));
  const asleep = enemies.filter((e) => e.asleep);
  const hits = (e: (typeof enemies)[number]) => {
    const p = previewIntent(c, e, content);
    return (p.damage ?? 0) * (p.hits ?? 1);
  };
  const awake = enemies.filter((e) => !e.asleep);
  let target = weakest(enemies);
  if (pick.def.archetype === 'dream' && asleep.length) target = weakest(asleep);
  else if (pick.def.archetype === 'slumber' && awake.length) target = awake.reduce((x, y) => (hits(y) > hits(x) ? y : x));
  // Mirrorborn: mirror (or rob) the foe about to hit hardest.
  else if ((pick.def.archetype === 'reflection' || pick.def.archetype === 'theft') && awake.length) target = awake.reduce((x, y) => (hits(y) > hits(x) ? y : x));
  return needsTarget(pick.def.effects)
    ? { type: 'playCard', uid: pick.card.uid, targetId: target.id }
    : { type: 'playCard', uid: pick.card.uid };
}
