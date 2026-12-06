/**
 * An Echo's lesson: one Outpost Echo lends one card from the deck it died
 * with to the next loop, at a price in Stability.
 *
 * A card can be taught to its own Warden freely. Across Wardens it must work
 * without a resource only its Warden carries: Miles, Toll, Aspects or allies.
 */
import { BALANCE } from '../../data/balance';
import type { CardDef, Content } from '../types';
import type { Echo } from '../idleTypes';
import type { SaveData } from '../save/save';

/** The start-of-loop event after a death. */
export const GIFT_EVENT = 'parting-gift';

/**
 * What ties a card to one Warden: a resource only that Warden carries into a
 * fight. Everything else (Drowse, Devour, mirrored intents, Overload, the time
 * mechanics) is a rule of the fight itself and works for anyone.
 */
const OWN_KINDS = new Set([
  // Pilgrim (Miles), Tollkeeper (Toll), Shiftwright (Aspects)
  'gainMiles', 'milesAtLeast', 'gainToll', 'pay', 'tollAtLeast', 'attune', 'aspectBoost', 'inAspect', 'allAspects',
  // Echo-Caller (allies)
  'call', 'allies', 'allyAct', 'playAllyTop', 'releaseAlly', 'guard', 'empowerAllies', 'allyFellThisFight', 'newestAlly',
]);
const OWN_AMOUNTS = new Set(['miles', 'toll', 'tollPaid', 'lastPaid', 'allies', 'alliesFallen', 'allyTopCost']);

/** True when nothing in the effect tree needs a Warden's own resource. */
function shared(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(shared);
  if (typeof value !== 'object' || value === null) return true;
  const o = value as Record<string, unknown>;
  if (typeof o.kind === 'string' && OWN_KINDS.has(o.kind)) return false;
  if (typeof o.per === 'string' && OWN_AMOUNTS.has(o.per)) return false;
  return Object.values(o).every(shared);
}

const LENT = '~lent';

/**
 * The card as an Echo lends it: a fading memory. It has Fade (once per fight)
 * and never Echoes. Without that, one good card at the start of a loop was
 * worth 9 to 27 points of win rate (bot, 0.24), and every loop would open the
 * same way. The content registry generates one for every teachable card.
 */
export function lentVariant(card: CardDef): CardDef {
  const { echo: _echo, ...rest } = card;
  return {
    ...rest,
    id: card.id + LENT,
    name: `${card.name} ✎`,
    fade: true,
    ...(card.text ? { text: [card.text.replace(/s*Fade.$/, ''), 'Fade.'].join(' ') } : {}),
    baseId: card.id,
    lent: true,
  };
}

/** Rarities an Echo can teach. */
export function lendable(card: CardDef): boolean {
  return !card.baseId && card.type !== 'curse' && !card.unplayable && (card.rarity === 'common' || card.rarity === 'uncommon');
}

/** The id the loop's deck gets for a lesson: the lent variant, where the content has one. */
export function lentId(cardId: string, content: Content): string {
  return content.cards[cardId + LENT] ? cardId + LENT : cardId;
}

/** Can this card be lent to a loop played as `forClassId`? */
export function teachable(card: CardDef | undefined, forClassId: string, content: Content): boolean {
  if (!card || !lendable(card)) return false;
  const own = content.classes[forClassId];
  if (own?.cardPool.includes(card.id)) return true;
  return shared(card.effects);
}

/** The cards of an Echo's last deck that it could teach, each listed once. */
export function teachableCards(echo: Echo, forClassId: string, content: Content): string[] {
  // A card it was itself lent can be passed on, as the card it came from.
  const ids = echo.deckSnapshot.map((id) => content.cards[id]?.baseId ?? id);
  return [...new Set(ids)].filter((id) => teachable(content.cards[id], forClassId, content));
}

/** Why this Echo can't teach right now, or undefined if it can. */
export function teachBlock(echo: Echo): string | undefined {
  return echo.stability <= BALANCE.lesson.stabilityCost ? 'This Echo is too faint to teach.' : undefined;
}

/** The lesson the next loop will really get: null if its Echo is gone, too faint, or the card no longer fits. */
export function activeLesson(save: SaveData, content: Content): { echo: Echo; cardId: string } | null {
  const lesson = save.outpost.lesson;
  if (!lesson) return null;
  const echo = save.echoes.find((e) => e.id === lesson.echoId);
  if (!echo || teachBlock(echo)) return null;
  if (!echo.deckSnapshot.some((id) => (content.cards[id]?.baseId ?? id) === lesson.cardId)) return null;
  if (!teachable(content.cards[lesson.cardId], save.outpost.classId, content)) return null;
  return { echo, cardId: lesson.cardId };
}

/**
 * Does the next loop open with a parting gift? Only when the last real loop
 * (Dailies aside) ended in a death that wasn't abandoned.
 */
export function giftDue(save: SaveData): boolean {
  const last = save.meta.history.find((h) => !h.daily);
  return Boolean(last && last.result === 'death' && !last.stats.abandoned);
}
