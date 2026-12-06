/**
 * Etchings: card upgrades taken at a Shrine (0.26).
 *
 * An etched card is a generated variant of a real card, with the id
 * `<card>~<etching>` (the same trick as lent cards, see idle/lesson.ts). Decks
 * stay lists of ids, so fights, Echo snapshots and History need no change.
 * The content registry generates every variant when the game loads.
 *
 * A card holds one etching. Etchings that change numbers skip cards with
 * hand-written rules text, since that text couldn't follow the numbers.
 */
import { createRng, rngShuffle } from '../rng';
import type { Amount, CardDef, Content, Effect, RunState } from '../types';

export type EtchingId = 'keen' | 'warded' | 'deep' | 'swift' | 'lasting' | 'echoing';

export interface EtchingDef {
  id: EtchingId;
  name: string;
  /** One line for the Shrine's picker. */
  text: string;
  fits: (card: CardDef) => boolean;
  apply: (card: CardDef) => CardDef;
  /** Offered less often (relative weight; default 1). */
  rare?: boolean;
}

/** Statuses a card puts on foes that Deep can deepen. */
const DEEPENED = new Set(['fracture', 'bleed', 'weakened', 'exposed', 'drowse']);

/** Rewrite every effect in the tree (delayed, conditional, per-curse and paid effects included). */
function mapEffects(effects: Effect[], fn: (e: Effect) => Effect): Effect[] {
  return effects.map((effect) => {
    const out = { ...fn(effect) } as Record<string, unknown>;
    for (const key of ['effects', 'then', 'else', 'each']) {
      const inner = out[key];
      if (Array.isArray(inner)) out[key] = mapEffects(inner as Effect[], fn);
    }
    return out as unknown as Effect;
  });
}

function someEffect(effects: Effect[], test: (e: Effect) => boolean): boolean {
  let found = false;
  mapEffects(effects, (e) => {
    if (test(e)) found = true;
    return e;
  });
  return found;
}

/** A quarter more, at least +2; a multi-hit attack gets +1 a hit instead. */
function more(amount: Amount, perHit = false): Amount {
  if (typeof amount === 'number') return perHit ? amount + 1 : Math.max(amount + 2, Math.round(amount * 1.25));
  const bonus = perHit ? 1 : 2;
  return { ...amount, plus: (amount.plus ?? 0) + bonus, ...('max' in amount && amount.max !== undefined ? { max: amount.max + bonus } : {}) } as Amount;
}

const isDamage = (e: Effect) => e.kind === 'damage';
const isWard = (e: Effect) => e.kind === 'ward';
const isDeepenable = (e: Effect) => e.kind === 'applyStatus' && e.target !== 'self' && DEEPENED.has(e.status);
/** Number-changing etchings need generated text. */
const generated = (card: CardDef) => !card.text;

export const ETCHINGS: EtchingDef[] = [
  {
    id: 'keen',
    name: 'Keen',
    text: 'Its damage is a quarter higher (at least +2; +1 a hit for many hits).',
    fits: (c) => generated(c) && someEffect(c.effects, isDamage),
    apply: (c) => ({ ...c, effects: mapEffects(c.effects, (e) => (e.kind === 'damage' ? { ...e, amount: more(e.amount, (e.hits ?? 1) > 1) } : e)) }),
  },
  {
    id: 'warded',
    name: 'Warded',
    text: 'Its Ward is a quarter higher (at least +2).',
    fits: (c) => generated(c) && someEffect(c.effects, isWard),
    apply: (c) => ({ ...c, effects: mapEffects(c.effects, (e) => (e.kind === 'ward' ? { ...e, amount: more(e.amount) } : e)) }),
  },
  {
    id: 'deep',
    name: 'Deep',
    text: 'It applies 1 more of each status it puts on foes.',
    fits: (c) => generated(c) && someEffect(c.effects, isDeepenable),
    apply: (c) => ({
      ...c,
      effects: mapEffects(c.effects, (e) =>
        e.kind === 'applyStatus' && isDeepenable(e) ? { ...e, amount: typeof e.amount === 'number' ? e.amount + 1 : ({ ...e.amount, plus: (e.amount.plus ?? 0) + 1 } as Amount) } : e,
      ),
    }),
  },
  {
    id: 'swift',
    name: 'Swift',
    text: 'It costs 1 less.',
    fits: (c) => c.cost >= 2,
    apply: (c) => ({ ...c, cost: c.cost - 1 }),
  },
  {
    id: 'lasting',
    name: 'Lasting',
    text: 'It loses Fade: you can play it every time you draw it.',
    fits: (c) => Boolean(c.fade),
    apply: (c) => {
      const { fade: _fade, ...rest } = c;
      return { ...rest, ...(c.text ? { text: c.text.replace(/\s*Fade\.$/, '') } : {}) };
    },
  },
  {
    id: 'echoing',
    name: 'Echoing',
    text: 'It gains Echo: after you play it, a fading copy returns next turn.',
    rare: true,
    fits: (c) => c.cost <= 1 && !c.echo && !c.fade && c.effects.length > 0,
    apply: (c) => ({ ...c, echo: true }),
  },
];

const SEP = '~';

/** Can this card be etched at all? Never curses, junk, lent cards, or a card already etched. */
export function etchable(card: CardDef | undefined): card is CardDef {
  return Boolean(card && !card.baseId && card.type !== 'curse' && card.rarity !== 'curse' && !card.unplayable && card.effects.length > 0);
}

/** Every etched form of a card (for the content registry). */
export function etchedVariants(card: CardDef): CardDef[] {
  if (!etchable(card)) return [];
  return ETCHINGS.filter((e) => e.fits(card)).map((e) => ({ ...e.apply(card), id: card.id + SEP + e.id, name: `${card.name} +`, baseId: card.id, etch: e.id }));
}

/**
 * The etchings a Shrine offers for one card of the deck: up to two, as the
 * ids of the etched cards. Rolled from the loop's seed, the Shrine and the
 * card, so looking again (or reloading) never changes them.
 */
export function etchOffers(r: RunState, deckIndex: number, content: Content): string[] {
  const cardId = r.deck[deckIndex];
  const card = content.cards[cardId];
  if (!etchable(card) || r.node?.kind !== 'shrine') return [];
  const fitting = ETCHINGS.filter((e) => e.fits(card) && content.cards[cardId + SEP + e.id]);
  const rng = createRng(`${r.seed}:${r.node.nodeId}:etch:${cardId}`);
  const order = rngShuffle(rng, fitting);
  // A rare etching only shows up about one time in three.
  const shown = order.filter((e) => !e.rare || rngShuffle(rng, [0, 1, 2])[0] === 0);
  return (shown.length ? shown : order).slice(0, 2).map((e) => cardId + SEP + e.id);
}

/** Etch a card at a Shrine. Returns an error message, or undefined on success. */
export function etchCard(r: RunState, deckIndex: number, etchedId: string, content: Content): string | undefined {
  if (r.node?.kind !== 'shrine') return 'There is no shrine here.';
  if (!r.deck[deckIndex]) return 'No such card.';
  if (!etchOffers(r, deckIndex, content).includes(etchedId)) return 'The shrine does not offer that.';
  r.deck[deckIndex] = etchedId;
  return undefined;
}
